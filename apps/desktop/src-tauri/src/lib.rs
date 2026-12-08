mod backup;
mod attachments;
mod workspace_commands;
mod schedule;
mod encrypted;
mod background_task;
mod portability;
mod recovery;
mod legacy_repair;
mod editor;
mod daily;
mod databases;
mod links;
mod todos;
mod locks;
mod search;
mod chat;
mod file_tracker;
mod tags;
mod home;
mod gateway;
mod gateway_http;
mod recovery_commands;
mod timetable;
mod hub;
mod runner;
mod habits;
mod appsettings;
mod auto;
mod youtube;
mod embeds;
mod sync;
mod autosync;
mod deck;
mod deck_notion;
#[cfg(test)]
mod recovery_tests;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::Serialize;
use std::{fs, path::PathBuf, sync::{Mutex, atomic::{AtomicBool, AtomicU64, Ordering}}};
use tauri::{Manager, State};
use uuid::Uuid;

const MIGRATION: &str = include_str!("../../../../db/notes/001_initial.sql");

struct Db(Mutex<Connection>, AtomicU64, AtomicBool);
impl Db {
    fn writable(&self) -> Result<(), String> {
        if self.2.load(Ordering::SeqCst) { Err("Review the interrupted restore in Backups & restore before editing".into()) } else { Ok(()) }
    }
    fn check_epoch(&self, epoch: u64) -> Result<(), String> {
        self.writable()?;
        if self.1.load(Ordering::SeqCst) != epoch { Err("Database was restored; reopen this note before saving".into()) } else { Ok(()) }
    }
}
struct InstanceLock(#[allow(dead_code)] fs::File);
struct BackupDirectory(PathBuf);

#[derive(Clone, Debug, Serialize)]
struct Page {
    id: String,
    title: String,
    parent_id: Option<String>,
    sort_key: String,
    icon: String,
    is_favorite: bool,
}

/// The profile folder. `NOU_PROFILE_DIR` points the whole app at a disposable profile for testing;
/// normal use (variable unset) is unchanged and resolves to the real app-data folder.
pub(crate) fn data_dir<R: tauri::Runtime>(resolver: &tauri::path::PathResolver<R>) -> tauri::Result<PathBuf> {
    match std::env::var_os("NOU_PROFILE_DIR") {
        Some(dir) if !dir.is_empty() => Ok(PathBuf::from(dir)),
        _ => resolver.app_data_dir(),
    }
}

fn get_connection(app: &tauri::AppHandle) -> Result<Connection, String> {
    let folder: PathBuf = data_dir(app.path())
        .map_err(|e| format!("Could not find app data path: {e}"))?;
    fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let conn = Connection::open(folder.join("notes.sqlite3")).map_err(|e| e.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON").map_err(|e| e.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL").map_err(|e| e.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).map_err(|e| e.to_string())?;
    let has_migration: bool = conn
        .query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations')", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if !has_migration {
        conn.execute_batch(MIGRATION).map_err(|e| format!("Notes migration failed: {e}"))?;
    } else {
        let version: i64 = conn.query_row("SELECT COALESCE(MAX(version),0) FROM schema_migrations", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        if version != 1 && version != 2 && version != 3 && version != 4 && version != 5 && version != 6 && version != 7 && version != 8 && version != 9 && version != 10 && version != 11 && version != 12 && version != 13 && version != 14 && version != 15 && version != 16 && version != 17 && version != 18 && version != 19 && version != 20 && version != 21 { return Err(format!("Unsupported Notes database version: {version}")); }
        // Databases made before 11 Nov 2026 have an older db_properties table; rebuild it (after taking a copy) so the schema check accepts the database.
        legacy_repair::run(&conn, &folder)?;
    }
    conn.execute("INSERT OR IGNORE INTO workspaces (id,title) VALUES ('personal','Personal')", [])
        .map_err(|e| e.to_string())?;
    if conn.query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get::<_,i64>(0)).map_err(|e| e.to_string())? < editor::LATEST_SCHEMA {
        recovery::create(&conn, &folder.join("schema-rollback"))?;
        editor::upgrade(&conn)?;
    }
    timetable::ensure_system_page(&conn)?;
    conn.pragma_update(None, "synchronous", "FULL").map_err(|e| e.to_string())?;
    Ok(conn)
}

fn row_page(row: &rusqlite::Row<'_>) -> rusqlite::Result<Page> {
    Ok(Page { id: row.get(0)?, title: row.get(1)?, parent_id: row.get(2)?, sort_key: row.get(3)?, icon: row.get(4)?, is_favorite: row.get::<_, i64>(5)? != 0 })
}

#[tauri::command]
fn list_pages(db: State<'_, Db>) -> Result<Vec<Page>, String> {
    let conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    let mut stmt = conn.prepare("SELECT id,title,parent_id,sort_key,icon,is_favorite FROM pages WHERE workspace_id='personal' AND deleted_at IS NULL AND system_key IS NULL AND id NOT IN (SELECT page_id FROM db_rows) AND id NOT IN (SELECT page_id FROM databases) ORDER BY sort_key COLLATE BINARY,id").map_err(|e| e.to_string())?;
    let pages = stmt.query_map([], row_page).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?;
    Ok(pages)
}

fn key_for_position(tx: &Transaction<'_>, parent_id: Option<&str>, desired: usize, exclude: Option<&str>) -> Result<String, String> {
    let mut stmt = tx.prepare(
        "SELECT id FROM pages WHERE workspace_id='personal' AND parent_id IS ?1 AND deleted_at IS NULL AND (?2 IS NULL OR id <> ?2) ORDER BY sort_key COLLATE BINARY,id"
    ).map_err(|e| e.to_string())?;
    let ids: Vec<String> = stmt.query_map(params![parent_id,exclude], |r| r.get(0)).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<_>>().map_err(|e| e.to_string())?;
    // Rebalance siblings atomically using fixed-width sortable integer keys. O(n) per insertion/move;
    // a future fractional-indexing migration can optimize large sibling lists.
    for (i, id) in ids.iter().enumerate() {
        let key = format!("{:016x}", (i as u64 + 1) * 1024);
        tx.execute("UPDATE pages SET sort_key=?1 WHERE id=?2", params![key,id])
            .map_err(|e| e.to_string())?;
    }
    let position = desired.min(ids.len());
    Ok(format!("{:016x}", (position as u64 + 1) * 1024 + 1))
}

fn rebalance(tx: &Transaction<'_>, parent_id: Option<&str>) -> Result<(), String> {
    let mut stmt = tx.prepare("SELECT id FROM pages WHERE workspace_id='personal' AND parent_id IS ?1 AND deleted_at IS NULL ORDER BY sort_key COLLATE BINARY,id").map_err(|e| e.to_string())?;
    let ids: Vec<String> = stmt.query_map([parent_id], |r| r.get(0)).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<_>>().map_err(|e| e.to_string())?;
    // Two-step renumber avoids UNIQUE collisions by temporarily assigning an id-based prefix.
    for id in &ids {
        tx.execute("UPDATE pages SET sort_key=? WHERE id=?", params![format!("~{id}"),id])
            .map_err(|e| e.to_string())?;
    }
    for (i, id) in ids.iter().enumerate() {
        tx.execute("UPDATE pages SET sort_key=? WHERE id=?", params![format!("{:016x}", (i as u64 + 1) * 1024),id])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Insert a page (with its rich-text state, search row and location) inside the caller's transaction.
pub(crate) fn insert_page(tx: &Transaction<'_>, parent_id: Option<String>, title: &str, initial_update: &[u8]) -> Result<Page, String> {
    if let Some(ref parent) = parent_id {
        timetable::refuse_system(tx, parent).map_err(|_| "Nothing can be placed inside the Life Timetable".to_string())?;
        let valid: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM pages WHERE id=?1 AND workspace_id='personal' AND deleted_at IS NULL)",
            [parent], |r| r.get(0)).map_err(|e| e.to_string())?;
        if !valid { return Err("Parent page is missing or in trash".into()); }
    }
    let key = key_for_position(tx,parent_id.as_deref(),usize::MAX,None)?;
    let id = Uuid::new_v4().to_string();
    let title = if title.trim().is_empty() { "Untitled".to_string() } else { title.trim().to_string() };
    tx.execute("INSERT INTO pages(id,workspace_id,parent_id,title,sort_key) VALUES (?1,'personal',?2,?3,?4)",
        params![id,parent_id,title,key]).map_err(|e| e.to_string())?;
    tx.execute("INSERT INTO note_locations(page_id) VALUES (?1)", [&id]).map_err(|e| e.to_string())?;
    tx.execute("INSERT INTO page_search(page_id,title,body) VALUES (?1,?2,'')",
        params![id,title]).map_err(|e| e.to_string())?;
    editor::initialize_rich(tx, &id, initial_update)?;
    rebalance(tx,parent_id.as_deref())?;
    let actual_key: String = tx.query_row(
        "SELECT sort_key FROM pages WHERE id=?1", [&id], |r| r.get(0)
    ).map_err(|e| e.to_string())?;
    Ok(Page { id,title,parent_id,sort_key:actual_key,icon:"document".into(),is_favorite:false })
}

#[tauri::command]
fn create_page(db: State<'_, Db>, parent_id: Option<String>, title: String, initial_update: Vec<u8>) -> Result<Page, String> {
    let mut conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.writable()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let page = insert_page(&tx, parent_id, &title, &initial_update)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(page)
}

#[tauri::command]
fn rename_page(db: State<'_, Db>, page_id: String, title: String) -> Result<(), String> {
    let title = title.trim();
    if title.is_empty() { return Err("Page title cannot be empty".into()); }
    let mut conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.writable()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    timetable::refuse_system(&tx, &page_id)?;
    let affected = tx.execute(
        "UPDATE pages SET title=?1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1 WHERE id=?2 AND workspace_id='personal' AND deleted_at IS NULL",
        params![title,page_id]).map_err(|e| e.to_string())?;
    if affected != 1 { return Err("Page not found".into()); }
    tx.execute("UPDATE page_search SET title=?1 WHERE page_id=?2",
        params![title,page_id]).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Clone, Debug, Serialize)]
struct SearchHit { id: String, title: String, parent_id: Option<String> }

#[tauri::command]
fn search_notes(db: State<'_, Db>, query: String) -> Result<Vec<SearchHit>, String> {
    let search = query.trim();
    if search.is_empty() { return Ok(Vec::new()); }
    if search.len() > 200 { return Err("Search query is too long".into()); }
    // Quote FTS5 input so user punctuation/operators cannot alter query grammar.
    let exact = format!(r#""{}""#, search.replace('"', r#""""#));
    let conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    let mut statement = conn.prepare(
        "SELECT p.id,p.title,p.parent_id FROM page_search s
         JOIN pages p ON p.id=s.page_id
         WHERE page_search MATCH ?1 AND p.workspace_id='personal'
           AND p.deleted_at IS NULL
         ORDER BY bm25(page_search),p.title COLLATE NOCASE LIMIT 100"
    ).map_err(|e| e.to_string())?;
    let hits = statement.query_map([exact], |row| Ok(SearchHit {
        id: row.get(0)?, title: row.get(1)?, parent_id: row.get(2)?
    })).map_err(|e| e.to_string())?
      .collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?;
    Ok(hits)
}

#[tauri::command]
fn trash_page(db: State<'_, Db>, page_id: String) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.writable()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    timetable::refuse_system(&tx, &page_id)?;
    let parent: Option<String> = tx.query_row(
        "SELECT parent_id FROM pages WHERE id=?1 AND deleted_at IS NULL",
        [&page_id], |r| r.get(0)).optional().map_err(|e| e.to_string())?
        .ok_or("Page not found")?;
    // Keep all descendants consistently in trash; recursive query assumes acyclic tree.
    tx.execute(
        "WITH RECURSIVE subtree(id) AS (SELECT id FROM pages WHERE id=?1 UNION ALL SELECT p.id FROM pages p JOIN subtree s ON p.parent_id=s.id)
         UPDATE pages SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),revision=revision+1 WHERE id IN (SELECT id FROM subtree) AND deleted_at IS NULL",
        [&page_id]).map_err(|e| e.to_string())?;
    rebalance(&tx,parent.as_deref())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn list_trashed_pages(db: State<'_, Db>) -> Result<Vec<Page>, String> {
    let conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    let mut stmt = conn.prepare(
        "SELECT p.id,p.title,p.parent_id,p.sort_key,p.icon,p.is_favorite FROM pages p
         WHERE p.workspace_id='personal' AND p.deleted_at IS NOT NULL
           AND (p.parent_id IS NULL OR NOT EXISTS (
             SELECT 1 FROM pages parent
             WHERE parent.id=p.parent_id AND parent.deleted_at IS NOT NULL
           ))
         ORDER BY p.deleted_at DESC,p.title COLLATE NOCASE,p.id"
    ).map_err(|e| e.to_string())?;
    let pages = stmt.query_map([], row_page).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())?;
    Ok(pages)
}

#[tauri::command]
fn restore_page(db: State<'_, Db>, page_id: String) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.writable()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let (parent_id, deleted_at): (Option<String>, String) = tx.query_row(
        "SELECT parent_id,deleted_at FROM pages
         WHERE id=?1 AND workspace_id='personal' AND deleted_at IS NOT NULL",
        [&page_id],
        |r| Ok((r.get(0)?,r.get(1)?)),
    ).optional().map_err(|e| e.to_string())?
        .ok_or("This page is not in trash")?;
    if let Some(ref parent) = parent_id {
        let active: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM pages WHERE id=?1 AND workspace_id='personal' AND deleted_at IS NULL)",
            [parent], |r| r.get(0),
        ).map_err(|e| e.to_string())?;
        if !active { return Err("Restore the parent page first".into()); }
    }

    // Restore only descendants deleted in the same trash operation.
    // Descendants independently trashed earlier retain their deleted_at and stay in trash.
    let mut stmt = tx.prepare(
        "WITH RECURSIVE restored(id,parent_id) AS (
            SELECT id,parent_id FROM pages WHERE id=?1 AND deleted_at=?2
            UNION ALL
            SELECT child.id,child.parent_id FROM pages child
            JOIN restored p ON child.parent_id=p.id
            WHERE child.deleted_at=?2 AND child.workspace_id='personal'
         )
         SELECT id,parent_id FROM restored"
    ).map_err(|e| e.to_string())?;
    let restored: Vec<(String,Option<String>)> = stmt.query_map(
        params![page_id,deleted_at],
        |r| Ok((r.get(0)?,r.get(1)?)),
    ).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<_>>().map_err(|e| e.to_string())?;
    drop(stmt);
    if restored.is_empty() { return Err("Nothing eligible to restore".into()); }

    // Assign collision-free temporary keys BEFORE clearing deleted_at;
    // active sibling sort keys may have been reused while pages were in trash.
    for (id,_) in &restored {
        tx.execute(
            "UPDATE pages SET sort_key=?1,deleted_at=NULL,revision=revision+1
             WHERE id=?2 AND deleted_at=?3",
            params![format!("~restore-{id}"),id,deleted_at],
        ).map_err(|e| e.to_string())?;
    }
    let mut parents: Vec<Option<String>> = restored.iter()
        .map(|(_,parent)| parent.clone()).collect();
    parents.sort();
    parents.dedup();
    for parent in parents {
        rebalance(&tx,parent.as_deref())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn move_page(db: State<'_, Db>, page_id: String, direction: String) -> Result<(), String> {
    if direction != "up" && direction != "down" { return Err("Invalid direction".into()); }
    let mut conn = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.writable()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    timetable::refuse_system(&tx, &page_id)?;
    let parent: Option<String> = tx.query_row(
        "SELECT parent_id FROM pages WHERE id=?1 AND deleted_at IS NULL",
        [&page_id], |r| r.get(0)).optional().map_err(|e| e.to_string())?
        .ok_or("Page not found")?;
    let mut stmt = tx.prepare(
        "SELECT id FROM pages WHERE workspace_id='personal' AND parent_id IS ?1 AND deleted_at IS NULL ORDER BY sort_key COLLATE BINARY,id"
    ).map_err(|e| e.to_string())?;
    let mut ids: Vec<String> = stmt.query_map([parent.as_deref()], |r| r.get(0)).map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<_>>().map_err(|e| e.to_string())?;
    drop(stmt);
    let index = ids.iter().position(|p| p == &page_id).ok_or("Page missing among siblings")?;
    let target = if direction == "up" { index.checked_sub(1) } else if index+1 < ids.len() { Some(index+1) } else { None };
    if let Some(other) = target {
        ids.swap(index,other);
        for id in &ids {
            tx.execute("UPDATE pages SET sort_key=? WHERE id=?",params![format!("~{id}"),id])
                .map_err(|e| e.to_string())?;
        }
        for (i,id) in ids.iter().enumerate() {
            tx.execute("UPDATE pages SET sort_key=?,revision=revision+1 WHERE id=?",params![format!("{:016x}",(i as u64+1)*1024),id])
                .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}


#[tauri::command]
fn load_note(db: State<'_, Db>, locks: State<'_, locks::Locks>, page_id: String) -> Result<editor::Note, String> {
    let c = db.0.lock().map_err(|_| "Database lock poisoned")?;
    let epoch = db.1.load(Ordering::SeqCst);
    if locks::is_locked(&c, &page_id)? { let key = locks.key_for(&c, &page_id)?; return locks::load(&c, &page_id, epoch, &key); }
    editor::load(&c, &page_id, epoch)
}

#[tauri::command]
fn save_note(app:tauri::AppHandle, locks: State<'_, locks::Locks>, attachment_ids:Option<Vec<String>>, db: State<'_, Db>, page_id: String, update: Vec<u8>, plain_text: String, format: String, epoch: u64) -> Result<i64, String> {
    let mut c = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.check_epoch(epoch)?;
    let ids=attachment_ids.unwrap_or_default();
    attachments::require(&crate::data_dir(app.path()).map_err(|e|e.to_string())?,&ids)?;
    // A locked note is saved encrypted and its text never reaches the search index.
    if locks::is_locked(&c, &page_id)? { let key = locks.key_for(&c, &page_id)?; return locks::append(&mut c, &page_id, &update, &format, Some(&ids), &key); }
    editor::append_with_files(&mut c, &page_id, &update, &plain_text, &format, None,Some(&ids))
}

#[tauri::command]
fn migrate_note(db: State<'_, Db>, app: tauri::AppHandle, page_id: String, update: Vec<u8>, plain_text: String, original: String, expected_seq: i64, epoch: u64) -> Result<i64, String> {
    let mut c = db.0.lock().map_err(|_| "Database lock poisoned")?;
    db.check_epoch(epoch)?;
    let folder = crate::data_dir(app.path()).map_err(|e| e.to_string())?;
    recovery::create(&c, &folder.join("editor-rollback"))?;
    editor::append(&mut c, &page_id, &update, &plain_text, "blocknote-v1", Some((expected_seq, &original)))
}

#[tauri::command]
fn create_notes_snapshot(
    db: State<'_, Db>,
    backup_directory: State<'_, BackupDirectory>,
) -> Result<backup::Snapshot, String> {
    let connection = db.0.lock().map_err(|_| "Database lock poisoned")?;
    backup::create_snapshot(&connection, &backup_directory.0)
}

#[tauri::command]
fn verify_notes_snapshot(
    backup_directory: State<'_, BackupDirectory>,
    filename: String,
) -> Result<backup::Snapshot, String> {
    backup::verify_snapshot(&backup_directory.0, &filename)
}

#[tauri::command]
fn stage_notes_restore(
    backup_directory: State<'_, BackupDirectory>,
    filename: String,
) -> Result<backup::Snapshot, String> {
    let app_data = backup_directory.0.parent()
        .ok_or("Backup directory has no parent")?;
    let staging_directory = app_data.join("restore-staging");
    backup::stage_restore(&backup_directory.0, &filename, &staging_directory)
}

pub fn run() {
    if std::env::args().any(|arg| arg == "--backup-if-due") {
        let result = run_headless_backup();
        if let Err(error) = &result { eprintln!("{error}"); }
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
    if std::env::args().any(|arg| arg == "--auto-sync") {
        let result = autosync::run_headless();
        if let Err(error) = &result { eprintln!("{error}"); }
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            use fs2::FileExt;
            let folder = crate::data_dir(app.path())?;
            fs::create_dir_all(&folder)?;
            let lock = fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(folder.join("nou.lock"))?;
            lock.try_lock_exclusive().map_err(|_| std::io::Error::other("NOU is already running. Close the other instance first."))?;
            app.manage(InstanceLock(lock));
            let interrupted = !recovery::unresolved(&folder).map_err(std::io::Error::other)?.is_empty();
            attachments::open(&folder).map_err(std::io::Error::other)?;
            let mut conn = get_connection(app.handle()).map_err(std::io::Error::other)?;
            // Take another device's newer copy now, before anything reads the database (only if nothing changed here).
            if !interrupted { autosync::on_start(&mut conn, &folder); }
            let interrupted = !recovery::unresolved(&folder).map_err(std::io::Error::other)?.is_empty();
            let backups = crate::data_dir(app.handle().path())
                .map_err(std::io::Error::other)?
                .join("snapshots");
            app.manage(BackupDirectory(backups));
            app.manage(Db(Mutex::new(conn), AtomicU64::new(0), AtomicBool::new(interrupted)));
            app.manage(recovery_commands::RecoveryState::default());
            app.manage(locks::Locks::default());
            app.manage(gateway_http::ApiServer::default());
            gateway_http::start_if_enabled(app.handle());
            app.manage(runner::RunnerState::default());
            app.manage(youtube::YouTubeState::default());
            // The bot runner only runs while its own switch AND the Local API are on (see runner.rs); the Local API was started just above.
            runner::start_if_enabled(app.handle());
            autosync::start_clock(app.handle());
            // Heartbeat for the Life Timetable reminders. A hidden or minimised webview slows its own JavaScript timers, so this
            // native thread wakes the page every 10 seconds; the page then decides from the wall-clock time (see src/timetable/reminders.ts).
            let beat = app.handle().clone();
            std::thread::spawn(move || { use tauri::Emitter; loop { std::thread::sleep(std::time::Duration::from_secs(10)); let _ = beat.emit("timetable-tick", ()); } });
            let handle = app.handle().clone();
            std::thread::spawn(move || loop {
                if let Some(db) = handle.try_state::<Db>() {
                    if let Ok(connection) = db.0.lock() {
                        if let Err(error) = schedule::tick(&connection, &folder, recovery::now()) { eprintln!("Automatic backup: {error}"); }
                    };
                }
                std::thread::sleep(std::time::Duration::from_secs(60));
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_pages,create_page,rename_page,trash_page,move_page,load_note,save_note,migrate_note,search_notes,create_notes_snapshot,verify_notes_snapshot,stage_notes_restore,list_trashed_pages,restore_page,
            recovery_commands::backup_status,recovery_commands::set_backup_destination,
            recovery_commands::create_backup,recovery_commands::list_backups,
            recovery_commands::prepare_restore,recovery_commands::execute_restore,
            recovery_commands::prepare_legacy_restore,
            recovery_commands::preview_retention,recovery_commands::apply_retention,
            recovery_commands::create_encrypted_backup,recovery_commands::prepare_encrypted_restore,recovery_commands::review_restore,recovery_commands::reset_backup_schedule,recovery_commands::backup_schedule_status,recovery_commands::configure_backup_schedule,
            hub::hub_summary,hub::hub_seed_demo,hub::queue_items,chat::chat_rooms,chat::chat_room_create,chat::chat_decide_approval,timetable::timetable_get,timetable::timetable_export,timetable::timetable_save_range,timetable::timetable_restore_cells,timetable::timetable_reset_variant,timetable::timetable_set_swap,timetable::timetable_add_activity,timetable::timetable_update_activity,timetable::timetable_delete_activity,workspace_commands::notes_write_blocked,workspace_commands::relocate_page,workspace_commands::set_page_icon,workspace_commands::set_page_favorite,workspace_commands::upload_attachment,workspace_commands::upload_attachment_bytes,workspace_commands::read_attachment,workspace_commands::export_attachment,workspace_commands::open_bookmark,
            databases::create_database,databases::get_database,databases::add_property,databases::rename_property,databases::delete_property,databases::change_property_type,databases::duplicate_property,databases::update_select_option,databases::delete_select_option,databases::list_databases,links::set_page_links,links::list_backlinks,links::list_link_edges,file_tracker::list_files,search::search_lines,chat::chat_list,chat::chat_post,chat::chat_clear,locks::list_locked_pages,locks::lock_state,locks::lock_set,locks::lock_unlock,locks::lock_relock,locks::lock_change_password,locks::lock_remove,todos::linked_todo_create,todos::linked_todo_get,todos::linked_todo_set,todos::linked_todo_list,todos::linked_todo_pages,todos::linked_todo_reorder,todos::set_page_todo_links,tags::set_page_tags,tags::get_page_tags,tags::list_tags,tags::find_pages_by_tag,home::list_recent_pages,home::list_resurfaced_pages,gateway::gateway_create_token,gateway::gateway_list_tokens,gateway::gateway_revoke_token,gateway::gateway_list_proposals,gateway::gateway_decide,gateway::gateway_mark_applied,gateway::gateway_audit,gateway::gateway_set_result,youtube::yt_check,youtube::yt_start,youtube::yt_cancel,auto::auto_overview,auto::auto_set_switches,auto::auto_rule_save,auto::auto_rule_delete,auto::auto_pending,auto::auto_claim,auto::auto_applied,auto::auto_undo_plan,auto::auto_undone,auto::auto_recent,auto::auto_unseen,auto::auto_seen,gateway_http::gateway_api_status,gateway_http::gateway_api_set_enabled,databases::list_rows,databases::add_relation,databases::add_rollup,databases::add_select_option,databases::add_view,databases::update_view,databases::delete_view,databases::add_row,databases::set_value,
            runner::runner_status,runner::runner_set_enabled,deck::deck_open_link,deck_notion::deck_notion_status,deck_notion::deck_notion_connect,deck_notion::deck_notion_disconnect,deck_notion::deck_notion_fetch,deck_notion::deck_cache_save,deck_notion::deck_cache_load,daily::daily_get_cmd,daily::daily_summaries_cmd,daily::daily_journal_save_cmd,daily::daily_todo_set_cmd,daily::daily_import_cmd,habits::habits_list_cmd,habits::habit_add_cmd,habits::habit_update_cmd,habits::habits_reorder_cmd,habits::habit_link_activity_cmd,appsettings::app_settings_save_cmd,appsettings::app_settings_get_cmd,habits::habit_delete_cmd,habits::habit_log_list_cmd,habits::habit_log_set_cmd,habits::habit_import_cmd,habits::checkin_list_cmd,habits::checkin_event_show_cmd,habits::checkin_events_pending_cmd,habits::checkin_event_answer_cmd,habits::checkin_events_sweep_cmd,sync::sync_suggest_folder,sync::sync_status,sync::sync_set_folder,sync::sync_push,sync::sync_prepare_pull,sync::sync_mark_pulled,autosync::autosync_status,autosync::autosync_enable,autosync::autosync_disable,autosync::autosync_apply,autosync::autosync_settings_applied,background_task::background_backup_task,portability::write_note_export,portability::read_note_import,portability::import_note])
        .build(tauri::generate_context!())
        .expect("error building NOU")
        .run(|app, event| {
            // Stop the bot runner (and any bot it started) when NOU quits. Its stdin pipe is the backup if NOU crashes instead.
            if let tauri::RunEvent::Exit = event { runner::shutdown(app); youtube::shutdown(app); autosync::on_exit(app); }
        });
}

/// Task Scheduler uses the same profile lock as the GUI. Never create a fresh database here.
fn run_headless_backup() -> Result<(), String> {
    #[cfg(not(target_os = "windows"))]
    { Err("The headless scheduled runner is supported on Windows only".into()) }
    #[cfg(target_os = "windows")]
    {
        use fs2::FileExt;
        let data = PathBuf::from(std::env::var_os("APPDATA").ok_or("APPDATA unavailable")?).join("app.projectnou.desktop");
        if !data.join("notes.sqlite3").is_file() { return Err("Open NOU and configure backups first".into()); }
        let lock = fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(data.join("nou.lock")).map_err(|e| e.to_string())?;
        if lock.try_lock_exclusive().is_err() { return Ok(()); } // GUI worker handles the same schedule.
        let c = Connection::open_with_flags(data.join("notes.sqlite3"), rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|e| e.to_string())?;
        c.busy_timeout(std::time::Duration::from_secs(5)).map_err(|e| e.to_string())?;
        c.pragma_update(None, "synchronous", "FULL").map_err(|e| e.to_string())?;
        let state = schedule::tick(&c, &data, recovery::now())?;
        state.error.map_or(Ok(()), Err)
    }
}
