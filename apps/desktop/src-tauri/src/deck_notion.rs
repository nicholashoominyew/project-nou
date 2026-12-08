//! Morning Deck and Notion, read-only. The token is kept with Windows DPAPI in its own file in the profile, never in SQLite, the sync folder,
//! a backup or a log. Notion is called from here, not from the page.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::{Path, PathBuf}, time::Duration};
use tauri::{AppHandle, Manager};

const API: &str = "https://api.notion.com/v1";
const VERSION: &str = "2026-03-11";
const KEY: &str = "morning-deck-notion.key";
const CONFIG: &str = "morning-deck.json";
const CACHE: &str = "morning-deck-cache.json";
const CACHE_MAX: usize = 1_000_000;
const MAX_REQUESTS: usize = 60;
const MAX_DEPTH: usize = 3;

/// `kind` tells the page what it can do: "offline" and "busy" may show the saved deck; the others need the settings looked at.
#[derive(Debug, Serialize, PartialEq)]
pub struct Fail { kind: &'static str, message: String }
fn fail(kind: &'static str, message: impl Into<String>) -> Fail { Fail { kind, message: message.into() } }

#[derive(Serialize, Deserialize, Clone)]
struct Config { data_source_id: String, date_property: String, name: String }

#[derive(Serialize)]
pub struct Status { connected: bool, name: String }

/// One request: `body` makes it a POST. Tests give their own.
type Call<'a> = dyn FnMut(&str, Option<&Value>) -> Result<Value, Fail> + 'a;

/// The id in a pasted Notion link (or a bare id), without the view that follows `?`.
fn parse_id(text: &str) -> Option<String> {
    let path = text.trim().split(['?', '#']).next()?.trim_end_matches('/');
    let last: String = path.rsplit('/').next()?.chars().filter(|c| *c != '-').collect();
    if last.len() < 32 || !last.is_char_boundary(last.len() - 32) { return None; }
    let id = &last[last.len() - 32..];
    id.chars().all(|c| c.is_ascii_hexdigit()).then(|| id.to_ascii_lowercase())
}

fn http(token: &str, path: &str, body: Option<&Value>) -> Result<Value, Fail> {
    // No redirects and https only: the token goes to Notion and nowhere else.
    let client = reqwest::blocking::Client::builder()
        .https_only(true).redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(20))
        .build().map_err(|_| fail("other", "Could not start a secure connection"))?;
    for attempt in 0..3 {
        let url = format!("{API}{path}");
        let request = match body { Some(b) => client.post(url).json(b), None => client.get(url) };
        let response = request.bearer_auth(token).header("Notion-Version", VERSION).send()
            .map_err(|_| fail("offline", "Could not reach Notion"))?;
        let status = response.status().as_u16();
        if status == 429 && attempt < 2 {
            let wait = response.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok()).unwrap_or(1);
            std::thread::sleep(Duration::from_secs(wait.min(10)));
            continue;
        }
        return match status {
            200 => response.json().map_err(|_| fail("busy", "Notion sent a reply that could not be read")),
            401 => Err(fail("auth", "Notion refused the token. Paste it again in the deck's Notion settings.")),
            403 | 404 => Err(fail("access", "Notion cannot show that database to this token. In Notion, share the database with your integration and check it can read content.")),
            429 | 500..=599 => Err(fail("busy", "Notion is busy. Try again in a minute.")),
            _ => Err(fail("other", format!("Notion answered with error {status}"))),
        };
    }
    Err(fail("busy", "Notion is busy. Try again in a minute."))
}

/// A database reply that names no data source: look among those the token can see for one belonging to it, never another database's.
/// Says what Notion sent (field names only) when there is none.
fn search_source(call: &mut Call, id: &str, database: &Value) -> Result<String, Fail> {
    let query = json!({ "filter": { "property": "object", "value": "data_source" }, "page_size": 100 });
    let found = call("/search", Some(&query))?["results"].as_array().cloned().unwrap_or_default();
    let ours: Vec<&Value> = found.iter().filter(|s| s["parent"]["database_id"].as_str().and_then(parse_id).as_deref() == Some(id)).collect();
    let chosen = ours.iter().find(|s| s["title"][0]["plain_text"] == "Daily").or_else(|| ours.first());
    chosen.and_then(|s| s["id"].as_str()).map(str::to_string).ok_or_else(|| {
        let fields = database.as_object().map(|o| o.keys().map(String::as_str).collect::<Vec<_>>().join(", ")).unwrap_or_default();
        fail("access", format!("Notion showed this token the database but not its data source (it sent: {fields}; data sources the token can see: {}). In the database's settings choose Manage data sources, then Copy data source ID, and paste that here instead of the link.", found.len()))
    })
}

/// From a database (or data source) id to the data source to query and its date column.
fn find_source(call: &mut Call, id: &str) -> Result<Config, Fail> {
    let source_id = match call(&format!("/databases/{id}"), None) {
        Ok(database) => {
            let sources = database["data_sources"].as_array().cloned().unwrap_or_default();
            let chosen = sources.iter().find(|s| s["name"] == "Daily").or_else(|| sources.first());
            match chosen.and_then(|s| s["id"].as_str()) {
                Some(found) => found.to_string(),
                None => search_source(call, id, &database)?,
            }
        }
        Err(e) if e.kind == "access" || e.kind == "other" => id.to_string(),
        Err(e) => return Err(e),
    };
    let source = call(&format!("/data_sources/{source_id}"), None)?;
    let properties = source["properties"].as_object().cloned().unwrap_or_default();
    let dates: Vec<&String> = properties.iter().filter(|(_, p)| p["type"] == "date").map(|(name, _)| name).collect();
    let date_property = dates.iter().find(|n| n.as_str() == "Date").or_else(|| dates.first())
        .ok_or_else(|| fail("other", "That database has no date column"))?.to_string();
    let name = source["title"][0]["plain_text"].as_str().unwrap_or("your database").to_string();
    Ok(Config { data_source_id: source_id, date_property, name })
}

fn children(call: &mut Call, id: &str, depth: usize, used: &mut usize) -> Result<Vec<Value>, Fail> {
    let mut all = Vec::new();
    let mut cursor = String::new();
    loop {
        *used += 1;
        if *used > MAX_REQUESTS { return Err(fail("other", "Today's page is too long to read")); }
        let more = if cursor.is_empty() { String::new() } else { format!("&start_cursor={cursor}") };
        let page = call(&format!("/blocks/{id}/children?page_size=100{more}"), None)?;
        for mut block in page["results"].as_array().cloned().unwrap_or_default() {
            let kind = block["type"].as_str().unwrap_or_default().to_string();
            if block["has_children"] == true && depth < MAX_DEPTH && kind != "child_page" && kind != "child_database" {
                if let Some(child) = block["id"].as_str().and_then(parse_id) {
                    block["children"] = Value::Array(children(call, &child, depth + 1, used)?);
                }
            }
            all.push(block);
        }
        match page["next_cursor"].as_str().and_then(parse_id) {
            Some(next) if page["has_more"] == true => cursor = next,
            _ => return Ok(all),
        }
    }
}

fn valid_date(date: &str) -> bool {
    date.len() == 10 && date.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
}

/// The day's page and its blocks, or `{"page": null}` when there is none. Only that date is asked for.
fn fetch_day(call: &mut Call, config: &Config, date: &str) -> Result<Value, Fail> {
    if !valid_date(date) { return Err(fail("other", "Not a date")); }
    let query = json!({ "filter": { "property": config.date_property, "date": { "equals": date } }, "page_size": 10 });
    let found = call(&format!("/data_sources/{}/query", config.data_source_id), Some(&query))?;
    let page = found["results"].as_array().into_iter().flatten()
        .filter(|p| p["in_trash"] != true)
        .max_by_key(|p| p["last_edited_time"].as_str().unwrap_or_default().to_string());
    let Some(page) = page else { return Ok(json!({ "page": null })) };
    let id = page["id"].as_str().and_then(parse_id).ok_or_else(|| fail("busy", "Notion sent a page without an id"))?;
    let blocks = children(call, &id, 0, &mut 0)?;
    Ok(json!({ "page": { "url": page["url"].as_str().unwrap_or_default() }, "blocks": blocks }))
}

// ---- files in the profile ----
fn load_config(data: &Path) -> Option<Config> { crate::schedule::read_json(&data.join(CONFIG)).ok() }
fn load_token(data: &Path) -> Result<String, Fail> {
    let sealed = fs::read(data.join(KEY)).map_err(|_| fail("auth", "The Notion token is not saved. Paste it in the deck's Notion settings."))?;
    let plain = crate::autosync::secret::unprotect(&sealed).map_err(|_| fail("auth", "Windows could not read the saved Notion token. Paste it again."))?;
    String::from_utf8(plain).map_err(|_| fail("auth", "The saved Notion token is damaged. Paste it again."))
}
fn forget(data: &Path) -> Result<(), Fail> {
    for name in [KEY, CONFIG, CACHE] {
        match fs::remove_file(data.join(name)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(fail("other", format!("Could not remove {name}"))),
            _ => {}
        }
    }
    Ok(())
}

/// Checks the token and database with Notion first; nothing is stored unless both work. An empty token keeps the saved one.
fn connect(data: &Path, token: &str, database: &str, call: &mut dyn FnMut(&str, &str, Option<&Value>) -> Result<Value, Fail>) -> Result<Status, Fail> {
    let id = parse_id(database).ok_or_else(|| fail("other", "Paste the link to your daily database"))?;
    let token = token.trim();
    let token = if token.is_empty() { load_token(data)? } else { token.to_string() };
    if !token.bytes().all(|b| b.is_ascii_graphic()) { return Err(fail("auth", "That does not look like a Notion token")); }
    let config = find_source(&mut |path, body| call(&token, path, body), &id)?;
    let sealed = crate::autosync::secret::protect(token.as_bytes()).map_err(|_| fail("other", "Windows could not protect the token"))?;
    fs::write(data.join(KEY), sealed).map_err(|_| fail("other", "Could not save the token"))?;
    crate::schedule::atomic_json(&data.join(CONFIG), &config).map_err(|e| fail("other", e))?;
    let _ = fs::remove_file(data.join(CACHE)); // it may belong to another database
    Ok(Status { connected: true, name: config.name })
}

// ---- commands ----
fn folder(app: &AppHandle) -> Result<PathBuf, Fail> { crate::data_dir(app.path()).map_err(|e| fail("other", e.to_string())) }

async fn off_thread<T: Send + 'static>(work: impl FnOnce() -> Result<T, Fail> + Send + 'static) -> Result<T, Fail> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(|_| fail("other", "The Notion request stopped"))?
}

#[tauri::command]
pub fn deck_notion_status(app: AppHandle) -> Result<Status, Fail> {
    let data = folder(&app)?;
    Ok(match load_config(&data) {
        Some(c) if data.join(KEY).exists() => Status { connected: true, name: c.name },
        _ => Status { connected: false, name: String::new() },
    })
}

#[tauri::command]
pub async fn deck_notion_connect(app: AppHandle, token: String, database: String) -> Result<Status, Fail> {
    let data = folder(&app)?;
    off_thread(move || connect(&data, &token, &database, &mut http)).await
}

#[tauri::command]
pub fn deck_notion_disconnect(app: AppHandle) -> Result<(), Fail> { forget(&folder(&app)?) }

#[tauri::command]
pub async fn deck_notion_fetch(app: AppHandle, date: String) -> Result<Value, Fail> {
    let data = folder(&app)?;
    off_thread(move || {
        let config = load_config(&data).ok_or_else(|| fail("auth", "Notion is not connected"))?;
        let token = load_token(&data)?;
        fetch_day(&mut |path, body| http(&token, path, body), &config, &date)
    }).await
}

/// The last good deck, so it opens offline. Only what the slides show is kept.
#[tauri::command]
pub fn deck_cache_save(app: AppHandle, deck: Value) -> Result<(), Fail> {
    if deck.to_string().len() > CACHE_MAX { return Err(fail("other", "The deck is too large to save")); }
    crate::schedule::atomic_json(&folder(&app)?.join(CACHE), &deck).map_err(|e| fail("other", e))
}

#[tauri::command]
pub fn deck_cache_load(app: AppHandle) -> Result<Option<Value>, Fail> {
    Ok(crate::schedule::read_json(&folder(&app)?.join(CACHE)).ok())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "0123456789abcdef0123456789abcdef";
    const SOURCE: &str = "fedcba9876543210fedcba9876543210";

    fn dir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("nou-deck-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn fake(path: &str, _body: Option<&Value>) -> Result<Value, Fail> {
        Ok(if path.starts_with("/databases/") { json!({ "data_sources": [{ "id": SOURCE, "name": "Daily" }] }) }
        else { json!({ "title": [{ "plain_text": "Daily" }], "properties": { "Made": { "type": "date" }, "Date": { "type": "date" }, "Name": { "type": "title" } } }) })
    }

    /// Notion's partial reply names no data source, so the token's own list of data sources is searched.
    fn partial(owner: &'static str) -> impl FnMut(&str, Option<&Value>) -> Result<Value, Fail> {
        move |path, body| match path {
            "/search" => Ok(json!({ "results": [{ "id": SOURCE, "title": [{ "plain_text": "Daily" }], "parent": { "type": "database_id", "database_id": owner } }] })),
            p if p.starts_with("/databases/") => Ok(json!({ "object": "database", "id": ID })),
            p => fake(p, body),
        }
    }

    #[test]
    fn finds_the_data_source_by_searching_when_the_database_names_none() {
        assert_eq!(find_source(&mut partial(ID), ID).ok().unwrap().data_source_id, SOURCE);
        // One that belongs to another database is never taken.
        let error = find_source(&mut partial("ffffffffffffffffffffffffffffffff"), ID).err().unwrap();
        assert_eq!(error.kind, "access");
        assert!(error.message.contains("it sent: id, object; data sources the token can see: 1"), "{}", error.message);
    }

    #[test]
    fn reads_the_id_from_a_link_but_not_the_view() {
        let view = "ffffffffffffffffffffffffffffffff";
        for text in [ID.to_string(), "01234567-89ab-cdef-0123-456789abcdef".into(), format!("https://app.notion.com/p/{ID}?v={view}"), format!("https://www.notion.so/me/My-daily-{ID}/"), format!("collection://{ID}")] {
            assert_eq!(parse_id(&text).as_deref(), Some(ID), "{text}");
        }
        for bad in ["", "https://example.com/", "not an id", "語語語語語語語語語語語語"] { assert_eq!(parse_id(bad), None, "{bad}"); }
    }

    #[test]
    fn finds_the_data_source_and_its_date_column() {
        let config = find_source(&mut fake, ID).unwrap();
        assert_eq!((config.data_source_id.as_str(), config.date_property.as_str(), config.name.as_str()), (SOURCE, "Date", "Daily"));
    }

    #[test]
    fn asks_for_one_date_and_collects_nested_and_further_blocks() {
        let config = Config { data_source_id: SOURCE.into(), date_property: "Date".into(), name: "Daily".into() };
        let mut asked = Vec::new();
        let got = fetch_day(&mut |path, body| {
            asked.push(path.to_string());
            Ok(if let Some(body) = body {
                assert_eq!(body["filter"], json!({ "property": "Date", "date": { "equals": "2026-01-05" } }));
                json!({ "results": [{ "id": ID, "url": "https://www.notion.so/example", "in_trash": false }] })
            } else if path.contains("start_cursor") {
                json!({ "results": [{ "id": "b3", "type": "paragraph", "has_children": false }], "has_more": false })
            } else if path.starts_with(&format!("/blocks/{ID}/")) {
                json!({ "results": [{ "id": SOURCE, "type": "toggle", "has_children": true }], "has_more": true, "next_cursor": ID })
            } else {
                json!({ "results": [{ "id": "b2", "type": "paragraph", "has_children": false }], "has_more": false })
            })
        }, &config, "2026-01-05").unwrap();
        assert_eq!(got["page"]["url"], "https://www.notion.so/example");
        assert_eq!(got["blocks"].as_array().unwrap().len(), 2);
        assert_eq!(got["blocks"][0]["children"][0]["id"], "b2");
        assert_eq!(asked.len(), 4);
    }

    #[test]
    fn says_there_is_no_page_and_never_asks_for_another_date() {
        let config = Config { data_source_id: SOURCE.into(), date_property: "Date".into(), name: "Daily".into() };
        let mut count = 0;
        let got = fetch_day(&mut |_, _| { count += 1; Ok(json!({ "results": [] })) }, &config, "2026-01-05").unwrap();
        assert_eq!((got, count), (json!({ "page": null }), 1));
        assert!(fetch_day(&mut fake, &config, "today").is_err());
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn stores_the_token_sealed_only_after_notion_accepts_it_and_forgets_everything() {
        let data = dir();
        let token = "invented-token-for-tests";
        let refused = connect(&data, token, ID, &mut |_, _, _| Err(fail("auth", "no")));
        assert!(refused.is_err() && !data.join(KEY).exists() && !data.join(CONFIG).exists());

        connect(&data, token, ID, &mut |_, path, body| fake(path, body)).unwrap();
        let sealed = fs::read(data.join(KEY)).unwrap();
        assert!(!sealed.windows(token.len()).any(|w| w == token.as_bytes()));
        assert!(!fs::read_to_string(data.join(CONFIG)).unwrap().contains(token));
        assert_eq!(load_token(&data).unwrap(), token);
        // Saving again without retyping the token keeps it.
        connect(&data, "", ID, &mut |t, path, body| { assert_eq!(t, token); fake(path, body) }).unwrap();

        fs::write(data.join(CACHE), "{}").unwrap();
        forget(&data).unwrap();
        assert!([KEY, CONFIG, CACHE].iter().all(|n| !data.join(n).exists()));
        fs::remove_dir_all(data).unwrap();
    }
}
