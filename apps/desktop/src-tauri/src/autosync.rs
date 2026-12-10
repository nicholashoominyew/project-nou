//! Automatic two-way sync on top of the folder sync (see sync.rs). It still takes turns and never merges:
//! - Send: when NOU closes and at two set times, only if something changed here and no other device's copy is waiting.
//! - Receive: when NOU opens (or on a click while it is open), only if nothing changed here. A safety copy is saved first.
//! - Both changed: nothing happens until the owner chooses in Backup & sync.
//!
//! It is off until the owner turns it on. The sync password is then kept on this device only, protected for this Windows
//! account (DPAPI); it never goes into the database or the sync folder.
use crate::{editor, encrypted, recovery, schedule, sync, Db};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::Ordering,
};
use tauri::{AppHandle, Manager, State};

const CONFIG: &str = "auto-sync.json";
const KEY: &str = "auto-sync.key";
const MORNING: &str = "05:30";
const EVENING: &str = "21:00";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Last { pub at: u64, pub ok: bool, pub text: String }
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Config {
    pub enabled: bool,
    pub morning: String,
    pub evening: String,
    pub last: Option<Last>,
    /// Another device's copy was just applied, so the window still has to take over its settings.
    pub settings_pending: bool,
}
impl Default for Config { fn default() -> Self { Self { enabled: false, morning: MORNING.into(), evening: EVENING.into(), last: None, settings_pending: false } } }

pub fn load(data: &Path) -> Config { schedule::read_json(&data.join(CONFIG)).unwrap_or_default() }
fn store(data: &Path, config: &Config) -> Result<(), String> { schedule::atomic_json(&data.join(CONFIG), config) }

// ---- the saved password ----
#[cfg(target_os = "windows")]
pub(crate) mod secret {
    use std::ffi::c_void;
    #[repr(C)]
    struct Blob { len: u32, data: *mut u8 }
    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(input: *const Blob, description: *const u16, entropy: *const Blob, reserved: *const c_void, prompt: *const c_void, flags: u32, output: *mut Blob) -> i32;
        fn CryptUnprotectData(input: *const Blob, description: *mut *mut u16, entropy: *const Blob, reserved: *const c_void, prompt: *const c_void, flags: u32, output: *mut Blob) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" { fn LocalFree(memory: *mut c_void) -> *mut c_void; }
    const UI_FORBIDDEN: u32 = 1;

    fn run(input: &[u8], protect: bool) -> Result<Vec<u8>, String> {
        let source = Blob { len: input.len() as u32, data: input.as_ptr() as *mut u8 };
        let mut out = Blob { len: 0, data: std::ptr::null_mut() };
        // SAFETY: `source` points at `input` for the whole call and Windows only reads it; `out` is allocated by Windows and freed below.
        let ok = unsafe {
            if protect { CryptProtectData(&source, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), UI_FORBIDDEN, &mut out) }
            else { CryptUnprotectData(&source, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), UI_FORBIDDEN, &mut out) }
        };
        if ok == 0 || out.data.is_null() { return Err("Windows could not protect or read the saved secret".into()); }
        let bytes = unsafe { std::slice::from_raw_parts(out.data, out.len as usize).to_vec() };
        unsafe { LocalFree(out.data as *mut c_void) };
        Ok(bytes)
    }
    pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> { run(plain, true) }
    pub fn unprotect(sealed: &[u8]) -> Result<Vec<u8>, String> { run(sealed, false) }
}
#[cfg(not(target_os = "windows"))]
pub(crate) mod secret {
    pub fn protect(_: &[u8]) -> Result<Vec<u8>, String> { Err("Automatic sync is supported on Windows only".into()) }
    pub fn unprotect(_: &[u8]) -> Result<Vec<u8>, String> { Err("Automatic sync is supported on Windows only".into()) }
}
fn save_password(data: &Path, password: &str) -> Result<(), String> { fs::write(data.join(KEY), secret::protect(password.as_bytes())?).map_err(|e| format!("Could not save the sync password: {e}")) }
fn password(data: &Path) -> Result<String, String> {
    let sealed = fs::read(data.join(KEY)).map_err(|_| "The saved sync password is missing. Turn automatic sync off and on again.".to_string())?;
    String::from_utf8(secret::unprotect(&sealed)?).map_err(|_| "The saved sync password is damaged. Turn automatic sync off and on again.".into())
}

// ---- send and receive ----
#[derive(Debug, PartialEq)]
pub enum Outcome { Off, Nothing, Sent(String), Applied(String), Conflict }

/// Save a copy into the folder if something changed here and no other device's copy is waiting.
pub fn send(c: &Connection, data: &Path, now: u64) -> Result<Outcome, String> {
    if !load(data).enabled { return Ok(Outcome::Off); }
    if !recovery::unresolved(data)?.is_empty() { return Err("A restore needs review first".into()); }
    if !sync::changed(c, &sync::load(data))? { return Ok(Outcome::Nothing); }
    let status = sync::status(c, data)?;
    if !status.folder_ok { return Err("The sync folder cannot be found".into()); }
    if status.newer.is_some() { return Ok(Outcome::Conflict); }
    Ok(Outcome::Sent(sync::push(c, data, password(data)?, false, false, now)?.name))
}
/// Replace this device's notes with another device's newer copy, only when nothing changed here since the last sync.
pub fn receive(c: &mut Connection, data: &Path, now: u64) -> Result<Outcome, String> {
    if !load(data).enabled { return Ok(Outcome::Off); }
    if !recovery::unresolved(data)?.is_empty() { return Err("A restore needs review first".into()); }
    let Some(newer) = sync::status(c, data)?.newer else { return Ok(Outcome::Nothing) };
    if sync::changed(c, &sync::load(data))? { return Ok(Outcome::Conflict); }
    let backup = sync::stage_remote(c, data, &newer.name, password(data)?, now)?;
    recovery::restore(c, &backup, data)?;
    editor::upgrade(c)?;
    sync::mark_pulled(c, data, &newer.name, now)?;
    let mut config = load(data);
    config.settings_pending = true;
    store(data, &config)?;
    Ok(Outcome::Applied(newer.name))
}
/// Keep the latest thing worth telling the owner. "Nothing to do" is not recorded, so it never hides an earlier problem or success.
pub fn record(data: &Path, result: &Result<Outcome, String>, now: u64) {
    let (ok, text) = match result {
        Ok(Outcome::Sent(_)) => (true, "Sent this device's notes to the folder".to_string()),
        Ok(Outcome::Applied(_)) => (true, "Updated this device from the folder".to_string()),
        Ok(Outcome::Conflict) => (false, "Both devices changed. Choose which to keep in Backup & sync.".to_string()),
        Ok(Outcome::Off | Outcome::Nothing) => return,
        Err(e) => (false, e.clone()),
    };
    let mut config = load(data);
    config.last = Some(Last { at: now, ok, text });
    if let Err(e) = store(data, &config) { eprintln!("Automatic sync: {e}"); }
}

/// After the owner syncs by hand, an earlier "both changed" or error message is out of date.
pub fn clear_last(data: &Path) {
    let mut config = load(data);
    if config.last.take().is_some() { if let Err(e) = store(data, &config) { eprintln!("Automatic sync: {e}"); } }
}

// ---- times ----
pub fn valid_time(t: &str) -> bool {
    let b = t.as_bytes();
    b.len() == 5 && b[2] == b':' && [0, 1, 3, 4].iter().all(|&i| b[i].is_ascii_digit()) && &t[..2] < "24" && &t[3..] < "60"
}
/// The most recent scheduled moment at or before `now` ("YYYY-MM-DD HH:MM"), looking at today and yesterday.
pub fn latest_slot(now: &str, yesterday: &str, times: [&str; 2]) -> Option<String> {
    let today = now.get(..10)?;
    [today, yesterday].iter().flat_map(|day| times.iter().map(move |t| format!("{day} {t}"))).filter(|slot| slot.as_str() <= now).max()
}
fn current_slot(c: &Connection, config: &Config) -> Option<String> {
    let (now, yesterday): (String, String) = c.query_row("SELECT strftime('%Y-%m-%d %H:%M','now','localtime'), date('now','localtime','-1 day')", [], |r| Ok((r.get(0)?, r.get(1)?))).ok()?;
    latest_slot(&now, &yesterday, [&config.morning, &config.evening])
}

// ---- the running app ----
fn folder(app: &AppHandle) -> Result<PathBuf, String> { crate::data_dir(app.path()).map_err(|e| e.to_string()) }
fn send_now(app: &AppHandle) {
    let (Ok(data), Some(db)) = (folder(app), app.try_state::<Db>()) else { return };
    if db.writable().is_err() { return; }
    let Ok(c) = db.0.lock() else { return };
    let now = recovery::now();
    record(&data, &send(&c, &data, now), now);
}
/// Send at each set time that passes while NOU is running (a sleeping PC sends when it wakes).
pub fn start_clock(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut done: Option<(String, String, Option<String>)> = None;
        loop {
            if let (Ok(data), Some(db)) = (folder(&handle), handle.try_state::<Db>()) {
                let config = load(&data);
                if config.enabled {
                    let slot = db.0.lock().ok().and_then(|c| current_slot(&c, &config));
                    let seen = (config.morning.clone(), config.evening.clone(), slot);
                    // The first look (and a change of times) only notes where the clock is; it does not send.
                    if done.as_ref().is_some_and(|d| d.0 == seen.0 && d.1 == seen.1 && d.2 != seen.2) { send_now(&handle); }
                    done = Some(seen);
                } else { done = None; }
            }
            std::thread::sleep(std::time::Duration::from_secs(30));
        }
    });
}
/// Called as NOU closes, after the bots have been stopped.
pub fn on_exit(app: &AppHandle) { send_now(app); }
/// Called while NOU starts, before anything else uses the database.
pub fn on_start(c: &mut Connection, data: &Path) {
    let now = recovery::now();
    record(data, &receive(c, data, now), now);
}
/// `--auto-sync`, run by Windows Task Scheduler while NOU is closed. It only sends; receiving waits until NOU is opened.
pub fn run_headless() -> Result<(), String> {
    use fs2::FileExt;
    let data = match std::env::var_os("NOU_PROFILE_DIR") {
        Some(dir) if !dir.is_empty() => PathBuf::from(dir),
        _ => PathBuf::from(std::env::var_os("APPDATA").ok_or("APPDATA unavailable")?).join("app.projectnou.desktop"),
    };
    if !data.join("notes.sqlite3").is_file() || !load(&data).enabled { return Ok(()); }
    let lock = fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(data.join("nou.lock")).map_err(|e| e.to_string())?;
    if lock.try_lock_exclusive().is_err() { return Ok(()); } // NOU is open: its own clock does this.
    let c = Connection::open_with_flags(data.join("notes.sqlite3"), rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|e| e.to_string())?;
    c.busy_timeout(std::time::Duration::from_secs(5)).map_err(|e| e.to_string())?;
    let now = recovery::now();
    let result = send(&c, &data, now);
    record(&data, &result, now);
    result.map(|_| ())
}

// ---- the Windows scheduled task ----
fn task_script(exe: &str, times: Option<[&str; 2]>) -> String {
    let action = match times {
        Some([a, b]) => format!(r#"$action = New-ScheduledTaskAction -Execute '{exe}' -Argument '--auto-sync'
$triggers = @((New-ScheduledTaskTrigger -Daily -At '{a}'), (New-ScheduledTaskTrigger -Daily -At '{b}'))
$principal = New-ScheduledTaskPrincipal -UserId $sid -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -WakeToRun -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $name -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Description 'NOU: send changed notes to the sync folder.' -Force | Out-Null"#, exe = exe.replace('\'', "''")),
        None => "if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $name -Confirm:$false }".into(),
    };
    format!("$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'\n$sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value\n$name = 'ProjectNOU-Sync-' + $sid\n{action}\n")
}
fn schedule_task(times: Option<[&str; 2]>) -> Result<(), String> {
    // A test profile must never touch the real Windows task.
    if std::env::var_os("NOU_PROFILE_DIR").is_some_and(|d| !d.is_empty()) { return Ok(()); }
    #[cfg(not(target_os = "windows"))]
    { let _ = (times, task_script as fn(&str, Option<[&str; 2]>) -> String); Err("Supported on Windows only".into()) }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let script = task_script(exe.to_str().ok_or("Unsupported executable path")?, times);
        let output = std::process::Command::new("powershell.exe").args(["-NoProfile", "-NonInteractive", "-Command", &script]).creation_flags(0x08000000).output().map_err(|e| e.to_string())?;
        if output.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&output.stderr).trim().to_string()) }
    }
}

// ---- commands ----
#[derive(Serialize, Debug)]
pub struct Status {
    pub enabled: bool,
    pub morning: String,
    pub evening: String,
    /// "off", "idle", "update" (another device's copy can be taken) or "conflict" (both changed).
    pub state: &'static str,
    pub newer_at: Option<u64>,
    pub last: Option<Last>,
    pub settings_pending: bool,
    /// Set only right after turning on or off, when the Windows task could not be changed.
    pub warning: Option<String>,
}
pub fn status(c: &Connection, data: &Path) -> Result<Status, String> {
    let config = load(data);
    let newer = if config.enabled { sync::status(c, data)?.newer } else { None };
    let state = match (&newer, config.enabled) {
        (_, false) => "off",
        (None, true) => "idle",
        (Some(_), true) => if sync::changed(c, &sync::load(data))? { "conflict" } else { "update" },
    };
    Ok(Status { enabled: config.enabled, morning: config.morning, evening: config.evening, state, newer_at: newer.map(|f| f.at), last: config.last, settings_pending: config.settings_pending, warning: None })
}
/// Check the password against the folder, save it for this Windows account and turn automatic sync on.
pub fn enable(c: &Connection, data: &Path, secret: &str, morning: &str, evening: &str) -> Result<(), String> {
    if !valid_time(morning) || !valid_time(evening) { return Err("Use times such as 05:30".into()); }
    if secret.chars().count() < 12 { return Err("Use at least 12 characters".into()); }
    let state = sync::status(c, data)?;
    let Some(dir) = state.folder.filter(|_| state.folder_ok) else { return Err("Choose the sync folder first".into()) };
    // A wrong password would otherwise start a second, unreadable chain of copies in the same folder.
    let settings = sync::load(data);
    if let Some(latest) = sync::list_files(Path::new(&dir), &settings.device_id)?.into_iter().filter(|f| !f.prev).last() {
        let staged = encrypted::stage(&Path::new(&dir).join(&latest.name), data, secret.to_string()).map_err(|e| format!("That password does not open the latest copy in the folder: {e}"))?;
        if let Some(parent) = Path::new(&staged.path).parent() { let _ = fs::remove_dir_all(parent); }
    }
    save_password(data, secret)?;
    let mut config = load(data);
    config.enabled = true; config.morning = morning.into(); config.evening = evening.into(); config.last = None;
    store(data, &config)
}
pub fn disable(data: &Path) -> Result<(), String> {
    let mut config = load(data);
    config.enabled = false; config.last = None;
    store(data, &config)?;
    match fs::remove_file(data.join(KEY)) { Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Could not remove the saved password: {e}")), _ => Ok(()) }
}

#[tauri::command]
pub fn autosync_status(app: AppHandle, db: State<'_, Db>) -> Result<Status, String> {
    let c = db.0.lock().map_err(|_| "Database lock poisoned")?;
    status(&c, &folder(&app)?)
}
#[tauri::command]
pub async fn autosync_enable(app: AppHandle, password: String, morning: String, evening: String) -> Result<Status, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = folder(&app)?;
        let db = app.state::<Db>();
        db.writable()?;
        { let c = db.0.lock().map_err(|_| "Database lock poisoned")?; enable(&c, &data, &password, &morning, &evening)?; }
        let warning = schedule_task(Some([&morning, &evening])).err().map(|e| format!("NOU can only send while it is open, because the Windows task could not be created: {e}"));
        send_now(&app); // the first copy goes out straight away
        let c = db.0.lock().map_err(|_| "Database lock poisoned")?;
        Ok(Status { warning, ..status(&c, &data)? })
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn autosync_disable(app: AppHandle) -> Result<Status, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = folder(&app)?;
        disable(&data)?;
        let warning = schedule_task(None).err().map(|e| format!("The Windows task could not be removed (it now does nothing): {e}"));
        let db = app.state::<Db>();
        let c = db.0.lock().map_err(|_| "Database lock poisoned")?;
        Ok(Status { warning, ..status(&c, &data)? })
    }).await.map_err(|e| e.to_string())?
}
/// "Update now" while NOU is open. The bots are stopped around the replacement, like a restart.
#[tauri::command]
pub async fn autosync_apply(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = folder(&app)?;
        let db = app.state::<Db>();
        db.writable()?;
        crate::runner::shutdown(&app);
        let result = (|| {
            let mut c = db.0.lock().map_err(|_| "Database lock poisoned".to_string())?;
            db.2.store(true, Ordering::SeqCst);
            db.1.fetch_add(1, Ordering::SeqCst); // reject saves queued before the replacement
            let now = recovery::now();
            let result = receive(&mut c, &data, now);
            db.2.store(!recovery::unresolved(&data)?.is_empty(), Ordering::SeqCst);
            record(&data, &result, now);
            match result? {
                Outcome::Applied(_) => Ok(()),
                Outcome::Conflict => Err("This device changed too. Choose which to keep in Backup & sync.".into()),
                _ => Err("There is no newer copy to use".into()),
            }
        })();
        crate::runner::start_if_enabled(&app);
        result
    }).await.map_err(|e| e.to_string())?
}
/// The top bar's Sync button, when there is nothing to take from the other device: send this device's notes now if they changed.
/// Returns "sent", "nothing", "conflict" (the other device's copy is waiting, so nothing was sent) or "off".
#[tauri::command]
pub async fn autosync_send(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let data = folder(&app)?;
        let db = app.state::<Db>();
        db.writable()?;
        let c = db.0.lock().map_err(|_| "Database lock poisoned")?;
        let now = recovery::now();
        let result = send(&c, &data, now);
        record(&data, &result, now);
        Ok(match result? { Outcome::Sent(_) => "sent", Outcome::Conflict => "conflict", Outcome::Off => "off", Outcome::Nothing | Outcome::Applied(_) => "nothing" }.to_string())
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn autosync_settings_applied(app: AppHandle) -> Result<(), String> {
    let data = folder(&app)?;
    let mut config = load(&data);
    config.settings_pending = false;
    store(&data, &config)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicU32;
    const PASS: &str = "a long shared password";

    fn tmp(label: &str) -> PathBuf {
        static N: AtomicU32 = AtomicU32::new(0);
        let d = std::env::temp_dir().join(format!("nou-autosync-test-{}-{}-{label}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
        let _ = fs::remove_dir_all(&d); fs::create_dir_all(&d).unwrap(); d
    }
    struct Device { data: PathBuf, db: Connection }
    /// A device with a real database file, as restoring needs one.
    fn device(label: &str, title: &str, shared: &Path) -> Device {
        let data = tmp(label);
        let db = Connection::open(data.join("notes.sqlite3")).unwrap();
        db.pragma_update(None, "foreign_keys", "ON").unwrap();
        db.execute_batch(include_str!("../../../../db/notes/001_initial.sql")).unwrap();
        db.execute("INSERT INTO workspaces(id,title) VALUES('personal','Personal')", []).unwrap();
        editor::upgrade(&db).unwrap();
        crate::attachments::open(&data).unwrap();
        add(&db, title);
        sync::set_folder(&data, shared).unwrap();
        Device { data, db }
    }
    fn add(c: &Connection, title: &str) { c.execute("INSERT INTO pages(id,workspace_id,title,sort_key) VALUES(?1,'personal',?2,?1)", rusqlite::params![title, title]).unwrap(); }
    fn has(c: &Connection, title: &str) -> bool { c.query_row("SELECT COUNT(*) FROM pages WHERE title=?1", [title], |r| r.get::<_, i64>(0)).unwrap() == 1 }
    fn switch_on(d: &Device) { enable(&d.db, &d.data, PASS, "05:30", "21:00").unwrap(); }

    #[test]
    fn nothing_happens_until_it_is_switched_on() {
        let shared = tmp("off-shared"); let mut a = device("off", "A", &shared);
        assert_eq!(send(&a.db, &a.data, 1_800_000_000), Ok(Outcome::Off));
        assert_eq!(receive(&mut a.db, &a.data, 1_800_000_000), Ok(Outcome::Off));
        assert_eq!(fs::read_dir(&shared).unwrap().count(), 0);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn the_password_is_stored_protected_and_removed_when_switched_off() {
        let shared = tmp("key-shared"); let a = device("key", "A", &shared);
        switch_on(&a);
        let sealed = fs::read(a.data.join(KEY)).unwrap();
        assert!(!sealed.windows(PASS.len()).any(|w| w == PASS.as_bytes()), "not stored as plain text");
        assert_eq!(password(&a.data).unwrap(), PASS);
        assert!(!fs::read_to_string(a.data.join(CONFIG)).unwrap().contains(PASS));
        disable(&a.data).unwrap();
        assert!(!a.data.join(KEY).exists() && !load(&a.data).enabled);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn two_devices_pass_changes_back_and_forth_and_stop_when_both_changed() {
        let shared = tmp("pair-shared");
        let mut a = device("pair-A", "From A", &shared); let mut b = device("pair-B", "From B", &shared);
        switch_on(&a);
        assert!(matches!(send(&a.db, &a.data, 1_800_000_000), Ok(Outcome::Sent(_))));
        assert_eq!(send(&a.db, &a.data, 1_800_000_010), Ok(Outcome::Nothing), "unchanged notes are not sent again");
        // B has never synced, so its notes count as changed: it must not be replaced.
        assert!(enable(&b.db, &b.data, "a different password", "05:30", "21:00").is_err(), "a password that cannot open the folder is refused");
        switch_on(&b);
        assert_eq!(receive(&mut b.db, &b.data, 1_800_000_020), Ok(Outcome::Conflict));
        assert_eq!(send(&b.db, &b.data, 1_800_000_030), Ok(Outcome::Conflict));
        assert!(has(&b.db, "From B") && !has(&b.db, "From A"));
        // The owner chooses A's copy once (here: B records it as taken, as the restore screen does), then it runs by itself.
        let first = sync::status(&b.db, &b.data).unwrap().newer.unwrap().name;
        let staged = sync::stage_remote(&b.db, &b.data, &first, PASS.into(), 1_800_000_040).unwrap();
        recovery::restore(&mut b.db, &staged, &b.data).unwrap();
        sync::mark_pulled(&b.db, &b.data, &first, 1_800_000_050).unwrap();
        assert!(has(&b.db, "From A") && !has(&b.db, "From B"));
        assert_eq!(send(&b.db, &b.data, 1_800_000_060), Ok(Outcome::Nothing), "a restored copy is not a change");
        // B edits and sends; A, unchanged, takes it.
        add(&b.db, "Edited on B");
        assert!(matches!(send(&b.db, &b.data, 1_800_000_100), Ok(Outcome::Sent(_))));
        assert_eq!(status(&a.db, &a.data).unwrap().state, "update");
        assert!(matches!(receive(&mut a.db, &a.data, 1_800_000_110), Ok(Outcome::Applied(_))));
        assert!(has(&a.db, "Edited on B") && load(&a.data).settings_pending);
        assert_eq!(status(&a.db, &a.data).unwrap().state, "idle");
        assert_eq!(send(&a.db, &a.data, 1_800_000_120), Ok(Outcome::Nothing));
        assert!(sync::list_files(&shared, &sync::load(&a.data).device_id).unwrap().iter().any(|f| f.mine && f.prev), "a safety copy was saved before replacing");
        // Both edit: neither side is touched.
        add(&a.db, "Later on A"); add(&b.db, "Later on B");
        assert!(matches!(send(&a.db, &a.data, 1_800_000_200), Ok(Outcome::Sent(_))));
        assert_eq!(receive(&mut b.db, &b.data, 1_800_000_210), Ok(Outcome::Conflict));
        assert_eq!(send(&b.db, &b.data, 1_800_000_220), Ok(Outcome::Conflict));
        assert!(has(&b.db, "Later on B") && !has(&b.db, "Later on A"));
    }

    #[test]
    fn background_bookkeeping_is_not_a_change_but_the_owners_data_is() {
        let shared = tmp("mark-shared"); let a = device("mark", "A", &shared);
        let before = sync::fingerprint(&a.db).unwrap();
        a.db.execute("INSERT INTO app_settings(key,value) VALUES('nou-theme','dark') ON CONFLICT(key) DO UPDATE SET value='dark'", []).unwrap();
        assert_eq!(sync::fingerprint(&a.db).unwrap(), before, "window settings travel with the next real change");
        add(&a.db, "More");
        let after = sync::fingerprint(&a.db).unwrap();
        assert_ne!(after, before);
        a.db.execute("DELETE FROM pages WHERE title='More'", []).unwrap();
        assert_eq!(sync::fingerprint(&a.db).unwrap(), before);
    }

    #[test]
    fn times_are_checked_and_the_latest_passed_one_is_found() {
        for ok in ["00:00", "05:30", "23:59"] { assert!(valid_time(ok), "{ok}"); }
        for bad in ["", "5:30", "24:00", "12:60", "ab:cd", "05:30'; rm", "05-30"] { assert!(!valid_time(bad), "{bad}"); }
        let slot = |now: &str| latest_slot(now, "2026-12-06", ["05:30", "21:00"]).unwrap();
        assert_eq!(slot("2026-12-07 05:29"), "2026-12-06 21:00");
        assert_eq!(slot("2026-12-07 05:30"), "2026-12-07 05:30");
        assert_eq!(slot("2026-12-07 23:00"), "2026-12-07 21:00");
    }

    #[test]
    fn the_windows_task_runs_daily_wakes_the_pc_and_quotes_the_path() {
        let s = task_script(r"C:\It's\nou-desktop.exe", Some(["05:30", "21:00"]));
        assert!(s.contains("--auto-sync") && s.contains("-WakeToRun") && s.contains("-At '05:30'") && s.contains(r"C:\It''s\nou-desktop.exe"));
        assert!(task_script("x", None).contains("Unregister-ScheduledTask"));
    }
}
