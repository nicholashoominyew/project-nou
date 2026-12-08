//! Morning Deck: opening the few links a tapped option may open. Only Claude's new-chat address and Notion pages are allowed.

const APP: &str = "claude://claude.ai/new?q=";
const WEB: &str = "https://claude.ai/new?q=";
const NOTION: [&str; 2] = ["https://app.notion.com/", "https://www.notion.so/"];
const MAX: usize = 14_000;

/// The text after `?q=` is percent-encoded by the page, so a good link is plain printable ASCII with no spaces or quotes.
fn allowed(url: &str) -> bool {
    url.len() <= MAX
        && url.bytes().all(|b| b.is_ascii_graphic() && !matches!(b, b'"' | b'\'' | b'<' | b'>' | b'\\' | b'^' | b'`' | b'|'))
        && [APP, WEB].iter().chain(NOTION.iter()).any(|start| url.starts_with(start))
}

#[cfg(target_os = "windows")]
mod shell {
    use std::ffi::c_void;
    #[link(name = "shell32")]
    extern "system" { fn ShellExecuteW(window: *const c_void, verb: *const u16, file: *const u16, parameters: *const u16, directory: *const u16, show: i32) -> isize; }
    #[link(name = "shlwapi")]
    extern "system" { fn AssocQueryStringW(flags: u32, what: i32, association: *const u16, extra: *const u16, out: *mut u16, length: *mut u32) -> i32; }
    const IS_PROTOCOL: u32 = 0x1000;
    const FRIENDLY_APP_NAME: i32 = 4;
    const SHOW_NORMAL: i32 = 1;
    fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() }

    /// Whether Windows has a program for `scheme:` links.
    pub fn handles(scheme: &str) -> bool {
        let name = wide(scheme);
        let mut length = 0u32;
        // SAFETY: `name` is null-terminated and outlives the call; with no output buffer Windows only writes the length.
        let result = unsafe { AssocQueryStringW(IS_PROTOCOL, FRIENDLY_APP_NAME, name.as_ptr(), std::ptr::null(), std::ptr::null_mut(), &mut length) };
        result >= 0 && length > 1
    }
    pub fn open(url: &str) -> Result<(), String> {
        let (verb, file) = (wide("open"), wide(url));
        // SAFETY: both strings are null-terminated and outlive the call; the other pointers may be null.
        let result = unsafe { ShellExecuteW(std::ptr::null(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SHOW_NORMAL) };
        if result > 32 { Ok(()) } else { Err("Windows could not open the link".into()) }
    }
}
#[cfg(not(target_os = "windows"))]
mod shell {
    pub fn handles(_: &str) -> bool { false }
    pub fn open(_: &str) -> Result<(), String> { Err("Opening links is supported on Windows only".into()) }
}

/// The address to open: Claude's app link becomes the web address when no program answers `claude:`.
fn target(url: &str, has_app: bool) -> (String, &'static str) {
    match url.strip_prefix(APP) {
        Some(text) if !has_app => (format!("{WEB}{text}"), "web"),
        Some(_) => (url.to_string(), "app"),
        None => (url.to_string(), "web"),
    }
}

#[tauri::command]
pub fn deck_open_link(url: String) -> Result<String, String> {
    if !allowed(&url) { return Err("That link is not one the Morning Deck opens".into()); }
    let (address, how) = target(&url, shell::handles("claude"));
    shell::open(&address)?;
    Ok(how.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_claude_and_notion_links_are_allowed() {
        assert!(allowed("claude://claude.ai/new?q=Context%3A%20x"));
        assert!(allowed("https://claude.ai/new?q=x"));
        assert!(allowed("https://www.notion.so/abc"));
        for bad in ["file:///C:/Windows/System32/calc.exe", "https://example.com/", "https://claude.ai.example.com/new?q=x", "claude://claude.ai/new?q=a b", "claude://claude.ai/new?q=\"x", "calc.exe"] {
            assert!(!allowed(bad), "{bad}");
        }
        assert!(!allowed(&format!("{APP}{}", "a".repeat(MAX))));
    }

    #[test]
    fn falls_back_to_the_web_without_the_app() {
        assert_eq!(target("claude://claude.ai/new?q=x", false), ("https://claude.ai/new?q=x".to_string(), "web"));
        assert_eq!(target("claude://claude.ai/new?q=x", true).1, "app");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_knows_which_schemes_have_a_program() {
        assert!(shell::handles("https"));
        assert!(!shell::handles("nou-no-such-scheme"));
    }
}
