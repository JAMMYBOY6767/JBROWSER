use serde::{Deserialize, Serialize};
use std::{fs, collections::HashMap, cell::RefCell, sync::{atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering}, Arc, Mutex, RwLock}, time::Instant};
use adblock::{Engine, lists::{FilterSet, ParseOptions}, request::Request};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use tauri::{webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, PermissionResponse, WebviewBuilder}, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, Window};
use url::Url;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;
#[cfg(windows)]
use webview2_com::{take_pwstr, AcceleratorKeyPressedEventHandler, BytesReceivedChangedEventHandler, DownloadStartingEventHandler, FaviconChangedEventHandler, GetFaviconCompletedHandler, PermissionRequestedEventHandler, SetPermissionStateCompletedHandler, StateChangedEventHandler, WebResourceRequestedEventHandler, Microsoft::Web::WebView2::Win32::{ICoreWebView2DownloadOperation, ICoreWebView2_4, ICoreWebView2_13, ICoreWebView2_15, ICoreWebView2Profile4, COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, COREWEBVIEW2_DOWNLOAD_STATE, COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED, COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN, COREWEBVIEW2_WEB_RESOURCE_CONTEXT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH, COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_KIND_CAMERA, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION, COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS, COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS, COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS, COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES, COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS, COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DENY, COREWEBVIEW2_PERMISSION_STATE_DEFAULT}};
#[cfg(windows)]
use windows::core::{w, Interface, PCWSTR, PWSTR};
#[cfg(windows)]
use webview2_com::{ProfileAddBrowserExtensionCompletedHandler, Microsoft::Web::WebView2::Win32::ICoreWebView2Profile7};
#[cfg(windows)]
use windows::Win32::{System::Com::{CoCreateInstance, CoTaskMemFree, CLSCTX_INPROC_SERVER}, UI::Shell::{FileOpenDialog, IFileOpenDialog, FOS_PICKFOLDERS, SIGDN_FILESYSPATH}};

#[cfg(windows)]
#[link(name = "user32")]
unsafe extern "system" { fn GetKeyState(nvirtkey: i32) -> i16; }

const CHROME_HEIGHT: f64 = 72.0;
const COMPACT_CHROME_HEIGHT: f64 = 34.0;
const HOME: &str = "jbrowser://home";
// 0: closed, 1: compact browser menu, 2: page-covering trusted panel.
static PANEL_MODE: AtomicU8 = AtomicU8::new(0);
static FULLSCREEN: AtomicBool = AtomicBool::new(false);
static NEXT_DOWNLOAD_ID: AtomicU64 = AtomicU64::new(1);
#[cfg(windows)]
thread_local! { static DOWNLOAD_OPERATIONS: RefCell<HashMap<u64, ICoreWebView2DownloadOperation>> = RefCell::new(HashMap::new()); }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tab { id: u64, url: String, title: String, pinned: bool, private: bool, loading: bool, #[serde(default = "default_zoom")] zoom: f64, #[serde(default)] favicon: String }

fn default_zoom() -> f64 { 1.0 }

#[derive(Clone, Serialize, Deserialize)]
struct ClosedTab { url: String, title: String, pinned: bool }

#[derive(Clone, Serialize, Deserialize)]
struct Bookmark { url: String, title: String }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreferenceBundle { format_version: u32, theme: String, bookmarks: Vec<Bookmark>, #[serde(default)] preferences: BrowserPreferences }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct BrowserPreferences {
    layout: String,
    glass: String,
    accent: String,
    density: String,
    show_address: bool,
    sidebar_width: u32,
    animation: bool,
    search_engine: String,
    blocking_enabled: bool,
    blocking_exceptions: Vec<String>,
    material: String,
    background_color: String,
    toolbar_color: String,
    active_tab_color: String,
    inactive_tab_color: String,
    text_color: String,
    glass_tint: String,
    transparency: u8,
    blur: u8,
    reflection: u8,
    border_opacity: u8,
    shadow_intensity: u8,
    corner_radius: u8,
    toolbar_height: u8,
    tab_height: u8,
    tab_width: u16,
    font_family: String,
    font_size: u8,
    icon_size: u8,
    animation_speed: u16,
    address_width: u16,
    address_height: u8,
    toolbar_buttons: Vec<String>,
    toolbar_hidden: Vec<String>,
    toolbar_zones: HashMap<String, String>,
    custom_css: String,
    shortcuts: HashMap<String, String>,
}

fn default_shortcuts() -> HashMap<String, String> {
    [("new-tab","ctrl+t"),("close-tab","ctrl+w"),("restore-tab","ctrl+shift+t"),("private-tab","ctrl+shift+n"),("next-tab","ctrl+tab"),("previous-tab","ctrl+shift+tab"),("address","ctrl+l"),("palette","ctrl+k"),("find","ctrl+f"),("downloads","ctrl+j"),("history","ctrl+h"),("bookmark","ctrl+d"),("reload","ctrl+r"),("bookmarks","ctrl+b"),("fullscreen","f11"),("back","alt+left"),("forward","alt+right"),("zoom-in","ctrl+equal"),("zoom-out","ctrl+minus"),("zoom-reset","ctrl+0"),("settings","ctrl+comma")].into_iter().map(|(action,key)| (action.into(), key.into())).collect()
}

fn valid_shortcut(key: &str) -> bool {
    let parts: Vec<&str> = key.split('+').collect();
    let modifiers = &parts[..parts.len().saturating_sub(1)];
    let target = parts.last().copied().unwrap_or("");
    let valid_target = target.len() == 1 && target.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()) || ["tab","left","right","equal","minus","comma","f11"].contains(&target);
    let canonical = format!("{}{}{}{}", if modifiers.contains(&"ctrl") { "ctrl+" } else { "" }, if modifiers.contains(&"shift") { "shift+" } else { "" }, if modifiers.contains(&"alt") { "alt+" } else { "" }, target);
    valid_target && (parts.len() > 1 || target == "f11") && modifiers.iter().all(|m| ["ctrl", "shift", "alt"].contains(m)) && (modifiers.contains(&"ctrl") || modifiers.contains(&"alt") || target == "f11") && key == canonical
}

impl Default for BrowserPreferences {
    fn default() -> Self {
        Self { layout: "horizontal".into(), glass: "medium".into(), accent: "#637db0".into(), density: "compact".into(), show_address: true, sidebar_width: 224, animation: true, search_engine: "duckduckgo".into(), blocking_enabled: true, blocking_exceptions: vec![],
            material: "liquid".into(), background_color: String::new(), toolbar_color: String::new(), active_tab_color: String::new(), inactive_tab_color: String::new(), text_color: String::new(), glass_tint: "#b9cbe4".into(), transparency: 18, blur: 18, reflection: 35, border_opacity: 40, shadow_intensity: 35, corner_radius: 7, toolbar_height: 38, tab_height: 27, tab_width: 190, font_family: "Segoe UI Variable".into(), font_size: 13, icon_size: 16, animation_speed: 100, address_width: 660, address_height: 27,
            toolbar_buttons: vec!["back", "forward", "reload", "star", "downloads", "home", "menu"].into_iter().map(str::to_owned).collect(), toolbar_hidden: vec![], toolbar_zones: [("back", "start"), ("forward", "start"), ("reload", "start"), ("star", "end"), ("downloads", "end"), ("home", "end"), ("menu", "end")].into_iter().map(|(k,v)| (k.to_owned(), v.to_owned())).collect(), custom_css: String::new(), shortcuts: default_shortcuts() }
    }
}

fn validate_preferences(p: &BrowserPreferences) -> Result<(), String> {
    if !["horizontal", "vertical"].contains(&p.layout.as_str()) || !["off", "low", "medium", "high"].contains(&p.glass.as_str()) || !["compact", "comfortable"].contains(&p.density.as_str()) || !["duckduckgo", "google", "brave", "startpage"].contains(&p.search_engine.as_str()) || !(180..=320).contains(&p.sidebar_width) || p.accent.len() != 7 || !p.accent.starts_with('#') || !p.accent[1..].chars().all(|c| c.is_ascii_hexdigit()) || p.blocking_exceptions.len() > 500 || p.blocking_exceptions.iter().any(|s| s.len() > 253 || Url::parse(s).is_err()) {
        return Err("Invalid browser preferences".into());
    }
    let colors = [&p.background_color, &p.toolbar_color, &p.active_tab_color, &p.inactive_tab_color, &p.text_color, &p.glass_tint];
    let valid_color = |value: &str| value.is_empty() || (value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit()));
    let toolbar_ids = ["back", "forward", "reload", "star", "downloads", "home", "menu"];
    let defaults = default_shortcuts();
    let mut shortcut_values: Vec<&str> = p.shortcuts.values().map(String::as_str).collect();
    shortcut_values.sort_unstable();
    if !["liquid", "frosted", "native", "minimal"].contains(&p.material.as_str()) || colors.iter().any(|color| !valid_color(color)) || p.transparency > 75 || p.blur > 36 || p.reflection > 100 || p.border_opacity > 100 || p.shadow_intensity > 100 || p.corner_radius > 20 || !(30..=54).contains(&p.toolbar_height) || !(24..=40).contains(&p.tab_height) || !(90..=260).contains(&p.tab_width) || !["Segoe UI Variable", "Segoe UI", "Arial", "Calibri", "Verdana", "Georgia"].contains(&p.font_family.as_str()) || !(11..=17).contains(&p.font_size) || !(14..=22).contains(&p.icon_size) || !(50..=200).contains(&p.animation_speed) || !(320..=900).contains(&p.address_width) || !(24..=40).contains(&p.address_height) || p.toolbar_buttons.len() != toolbar_ids.len() || toolbar_ids.iter().any(|id| !p.toolbar_buttons.contains(&id.to_string())) || p.toolbar_hidden.iter().any(|id| !toolbar_ids.contains(&id.as_str())) || p.toolbar_zones.iter().any(|(id, zone)| !toolbar_ids.contains(&id.as_str()) || !["start", "end"].contains(&zone.as_str())) || p.custom_css.len() > 16_000 || p.custom_css.to_ascii_lowercase().contains("@import") || p.custom_css.to_ascii_lowercase().contains("url(") || p.shortcuts.len() != defaults.len() || p.shortcuts.iter().any(|(action, key)| !defaults.contains_key(action) || !valid_shortcut(key)) || shortcut_values.windows(2).any(|pair| pair[0] == pair[1]) {
        return Err("Invalid appearance preferences".into());
    }
    Ok(())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BrowserData { tabs: Vec<Tab>, active: Option<u64>, next_id: u64, bookmarks: Vec<Bookmark>, history: Vec<Bookmark>, #[serde(default)] recently_closed: Vec<ClosedTab>, theme: String, #[serde(default)] preferences: BrowserPreferences, #[serde(default)] blocked_requests: u64, #[serde(default)] permissions: HashMap<String, HashMap<String, String>> }

impl Default for BrowserData {
    fn default() -> Self { Self { tabs: vec![], active: None, next_id: 1, bookmarks: vec![], history: vec![], recently_closed: vec![], theme: "system".into(), preferences: BrowserPreferences::default(), blocked_requests: 0, permissions: HashMap::new() } }
}

struct State(Arc<Mutex<BrowserData>>);
struct FilterState(Arc<RwLock<Arc<Engine>>>);
struct PrivatePermissions(Arc<Mutex<HashMap<String, HashMap<String, String>>>>);
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadItem { id: u64, tab_id: u64, url: String, path: String, filename: String, received_bytes: i64, total_bytes: i64, speed_bps: u64, status: String }
struct DownloadState(Arc<Mutex<Vec<DownloadItem>>>);

fn emit_downloads(app: &tauri::AppHandle) {
    if let Ok(items) = app.state::<DownloadState>().0.lock() { let _ = app.emit_to("chrome", "downloads-state", items.clone()); }
}

#[cfg(windows)]
fn permission_name(kind: COREWEBVIEW2_PERMISSION_KIND) -> Option<&'static str> {
    if kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE { Some("microphone") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA { Some("camera") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION { Some("location") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS { Some("notifications") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ { Some("clipboard") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS { Some("fonts") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS { Some("sensors") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES { Some("midi") }
    else if kind == COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS { Some("automatic-downloads") }
    else { None }
}

#[cfg(windows)]
fn permission_kind(name: &str) -> Option<COREWEBVIEW2_PERMISSION_KIND> {
    [COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_KIND_CAMERA, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION, COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS, COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS, COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS, COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES, COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS]
        .into_iter().find(|kind| permission_name(*kind) == Some(name))
}

fn compile_filters(easylist: String, easyprivacy: String) -> Engine {
    let mut set = FilterSet::new(false);
    set.add_filter_list(easylist, ParseOptions::default());
    set.add_filter_list(easyprivacy, ParseOptions::default());
    Engine::new_with_filter_set(set)
}

fn load_filters() -> Engine {
    compile_filters(include_str!("../../filters/easylist.txt").to_owned(), include_str!("../../filters/easyprivacy.txt").to_owned())
}

fn valid_filter_text(text: &str, title: &str) -> bool {
    (100_000..=10_000_000).contains(&text.len()) && text.starts_with("[Adblock Plus ") && text.lines().take(20).any(|line| line.trim_end_matches('\r') == format!("! Title: {title}"))
}

fn cached_filters(app: &tauri::AppHandle) -> Option<(String, String)> {
    let dir = data_path(app).ok()?.parent()?.join("filters");
    let list = fs::read_to_string(dir.join("easylist.txt")).ok()?;
    let privacy = fs::read_to_string(dir.join("easyprivacy.txt")).ok()?;
    (valid_filter_text(&list, "EasyList") && valid_filter_text(&privacy, "EasyPrivacy")).then_some((list, privacy))
}

fn data_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("browser.json"))
}

fn persist(app: &tauri::AppHandle, data: &BrowserData) {
    if let Ok(path) = data_path(app) {
        let mut saved = data.clone();
        saved.tabs.retain(|t| !t.private);
        if !saved.tabs.iter().any(|t| Some(t.id) == saved.active) { saved.active = saved.tabs.first().map(|t| t.id); }
        if let Ok(bytes) = serde_json::to_vec_pretty(&saved) {
            let tmp = path.with_extension("tmp");
            if fs::write(&tmp, bytes).is_ok() { let _ = fs::rename(tmp, path); }
        }
    }
}

fn publish(app: &tauri::AppHandle) {
    let state = app.state::<State>();
    if let Ok(data) = state.0.lock() {
        persist(app, &data);
        let _ = app.emit_to("chrome", "browser-state", data.clone());
    };
}

fn allowed_external(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
        && !matches!(url.host_str(), Some("tauri.localhost" | "localhost" | "127.0.0.1" | "::1" | "[::1]"))
}

fn allowed_file(url: &Url) -> bool {
    url.scheme() == "file" && url.to_file_path().ok().is_some_and(|p| {
        p.is_file() && p.extension().is_some_and(|e| e.eq_ignore_ascii_case("html") || e.eq_ignore_ascii_case("htm"))
    })
}

fn allowed_page(url: &Url) -> bool { allowed_external(url) || allowed_file(url) }

fn launch_argument(value: &str) -> Option<String> {
    let parsed = Url::parse(value).ok().filter(allowed_page);
    if let Some(url) = parsed { return Some(url.to_string()); }
    let path = std::path::Path::new(value).canonicalize().ok()?;
    let url = Url::from_file_path(path).ok()?;
    allowed_file(&url).then(|| url.to_string())
}

fn parse_input(input: &str) -> Result<String, String> {
    parse_input_with_engine(input, "duckduckgo")
}

fn parse_input_with_engine(input: &str, engine: &str) -> Result<String, String> {
    let value = input.trim();
    if value.is_empty() { return Ok(HOME.into()); }
    if value == HOME { return Ok(HOME.into()); }
    if let Some(url) = launch_argument(value) { return Ok(url); }
    let candidate = if value.contains(' ') || !value.contains('.') {
        let query = url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>();
        match engine {
            "google" => format!("https://www.google.com/search?q={query}"),
            "brave" => format!("https://search.brave.com/search?q={query}"),
            "startpage" => format!("https://www.startpage.com/sp/search?query={query}"),
            _ => format!("https://duckduckgo.com/?q={query}"),
        }
    }
        else if value.contains("://") { value.to_owned() } else { format!("https://{value}") };
    let url = Url::parse(&candidate).map_err(|_| "Enter a valid address or search".to_string())?;
    if allowed_page(&url) { Ok(url.to_string()) } else { Err("Only web addresses and local HTML files can be opened".into()) }
}

fn view_label(id: u64) -> String { format!("tab-{id}") }

fn chrome_only(view: &tauri::Webview) -> Result<(), String> {
    if view.label() == "chrome" { Ok(()) } else { Err("Browser controls are unavailable in this page".into()) }
}

#[cfg(windows)]
fn install_shortcuts(view: &tauri::Webview, app: &tauri::AppHandle) -> Result<(), String> {
    let app = app.clone();
    view.with_webview(move |platform| {
        let controller = platform.controller();
        let app = app.clone();
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()); };
            let mut kind = COREWEBVIEW2_KEY_EVENT_KIND::default();
            let mut key = 0u32;
            unsafe { args.KeyEventKind(&mut kind)?; args.VirtualKey(&mut key)?; }
            if kind != COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && kind != COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN { return Ok(()); }
            let ctrl = unsafe { GetKeyState(0x11) < 0 };
            let shift = unsafe { GetKeyState(0x10) < 0 };
            let alt = unsafe { GetKeyState(0x12) < 0 };
            let name = if (0x41..=0x5a).contains(&key) { char::from_u32(key).map(|c| c.to_ascii_lowercase().to_string()) }
                else if (0x30..=0x39).contains(&key) { char::from_u32(key).map(|c| c.to_string()) }
                else { match key { 0x09 => Some("tab".into()), 0x25 => Some("left".into()), 0x27 => Some("right".into()), 0xbb | 0x6b => Some("equal".into()), 0xbd | 0x6d => Some("minus".into()), 0xbc => Some("comma".into()), 0x7a => Some("f11".into()), _ => None } };
            let action = if !ctrl && !alt && key == 0x1b && FULLSCREEN.load(Ordering::Relaxed) { Some("exit-fullscreen".to_owned()) }
                else if let Some(name) = name {
                    let chord = format!("{}{}{}{}", if ctrl { "ctrl+" } else { "" }, if shift { "shift+" } else { "" }, if alt { "alt+" } else { "" }, name);
                    app.state::<State>().0.lock().ok().and_then(|data| data.preferences.shortcuts.iter().find(|(_, key)| key.as_str() == chord).map(|(action, _)| action.clone()))
                } else { None };
            if let Some(action) = action {
                unsafe { args.SetHandled(true)?; }
                let app = app.clone();
                std::thread::spawn(move || {
                    if matches!(action.as_str(), "address" | "palette" | "find" | "downloads" | "history" | "bookmarks" | "settings") {
                        if let Some(chrome) = app.get_webview("chrome") { let _ = chrome.set_focus(); }
                    }
                    let _ = app.emit_to("chrome", "browser-shortcut", action);
                });
            }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { controller.add_AcceleratorKeyPressed(&handler, &mut token) } {
            eprintln!("Could not register browser shortcuts: {error}");
        }
    }).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn install_favicon(view: &tauri::Webview, app: &tauri::AppHandle, id: u64) -> Result<(), String> {
    let app = app.clone();
    view.with_webview(move |platform| {
        let core = match unsafe { platform.controller().CoreWebView2() } {
            Ok(core) => core,
            Err(error) => { eprintln!("Could not access WebView2 favicons: {error}"); return; }
        };
        let webview: ICoreWebView2_15 = match core.cast() {
            Ok(webview) => webview,
            Err(error) => { eprintln!("WebView2 favicon API unavailable: {error}"); return; }
        };
        let event_app = app.clone();
        let handler = FaviconChangedEventHandler::create(Box::new(move |core, _| {
            let Some(core) = core else { return Ok(()); };
            let webview: ICoreWebView2_15 = core.cast()?;
            let source = event_app.state::<State>().0.lock().ok()
                .and_then(|data| data.tabs.iter().find(|tab| tab.id == id).map(|tab| tab.url.clone()))
                .unwrap_or_default();
            let completion_app = event_app.clone();
            let completion = GetFaviconCompletedHandler::create(Box::new(move |result, stream| {
                if result.is_err() { return Ok(()); }
                let Some(stream) = stream else { return Ok(()); };
                let mut bytes = Vec::new();
                loop {
                    let mut chunk = [0u8; 4096];
                    let mut read = 0u32;
                    unsafe { stream.Read(chunk.as_mut_ptr().cast(), chunk.len() as u32, Some(&mut read)).ok()?; }
                    if read == 0 { break; }
                    if bytes.len() + read as usize > 65_536 { return Ok(()); }
                    bytes.extend_from_slice(&chunk[..read as usize]);
                }
                if !bytes.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) { return Ok(()); }
                let updated = if let Ok(mut data) = completion_app.state::<State>().0.lock() {
                    if let Some(tab) = data.tabs.iter_mut().find(|tab| tab.id == id && tab.url == source) {
                        tab.favicon = format!("data:image/png;base64,{}", BASE64.encode(&bytes));
                        true
                    } else { false }
                } else { false };
                if updated { publish(&completion_app); }
                Ok(())
            }));
            unsafe { webview.GetFavicon(COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, &completion)?; }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { webview.add_FaviconChanged(&handler, &mut token) } {
            eprintln!("Could not register WebView2 favicons: {error}");
        }
    }).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn install_network_filter(view: &tauri::Webview, app: &tauri::AppHandle, id: u64) -> Result<(), String> {
    let app = app.clone();
    let filters = app.state::<FilterState>().0.clone();
    view.with_webview(move |platform| {
        let controller = platform.controller();
        let environment = platform.environment();
        let webview = match unsafe { controller.CoreWebView2() } {
            Ok(webview) => webview,
            Err(error) => { eprintln!("Could not access WebView2 for blocking: {error}"); return; }
        };
        let app = app.clone();
        let handler = WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()); };
            let request = unsafe { args.Request()? };
            let mut raw_uri = PWSTR::null();
            let mut raw_method = PWSTR::null();
            let mut context = COREWEBVIEW2_WEB_RESOURCE_CONTEXT::default();
            unsafe { request.Uri(&mut raw_uri)?; request.Method(&mut raw_method)?; args.ResourceContext(&mut context)?; }
            let uri = take_pwstr(raw_uri);
            let method = take_pwstr(raw_method);
            if !uri.starts_with("https://") && !uri.starts_with("http://") { return Ok(()); }
            let (source, enabled, private) = {
                let state = app.state::<State>();
                let data = match state.0.lock() { Ok(data) => data, Err(_) => return Ok(()) };
                let tab = data.tabs.iter().find(|tab| tab.id == id);
                let source = tab.map(|tab| tab.url.clone()).unwrap_or_default();
                let origin = Url::parse(&source).ok().map(|url| url.origin().ascii_serialization()).unwrap_or_default();
                (source, data.preferences.blocking_enabled && !data.preferences.blocking_exceptions.contains(&origin), tab.is_some_and(|tab| tab.private))
            };
            if !enabled { return Ok(()); }
            let request_type = if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT { "document" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT { "script" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE { "image" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET { "stylesheet" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT { "font" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA { "media" }
                else if context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST || context == COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH { "xmlhttprequest" }
                else { "other" };
            let Ok(request) = Request::new(&uri, &source, request_type, &method) else { return Ok(()); };
            let blocked = filters.read().ok().is_some_and(|engine| engine.check_network_request(&request).should_block());
            if blocked {
                let response = unsafe { environment.CreateWebResourceResponse(None::<&windows::Win32::System::Com::IStream>, 204, w!("No Content"), w!("Cache-Control: no-store"))? };
                unsafe { args.SetResponse(&response)?; }
                if !private { if let Ok(mut data) = app.state::<State>().0.lock() { data.blocked_requests += 1; } }
                let _ = app.emit_to("chrome", "privacy-blocked", uri);
            }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { webview.AddWebResourceRequestedFilter(w!("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL).and_then(|_| webview.add_WebResourceRequested(&handler, &mut token)) } {
            eprintln!("Could not register request blocking: {error}");
        }
    }).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn install_permissions(view: &tauri::Webview, app: &tauri::AppHandle, private: bool) -> Result<(), String> {
    let app = app.clone();
    view.with_webview(move |platform| {
        let webview = match unsafe { platform.controller().CoreWebView2() } {
            Ok(webview) => webview,
            Err(error) => { eprintln!("Could not access WebView2 permissions: {error}"); return; }
        };
        let handler = PermissionRequestedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()); };
            let mut raw_uri = PWSTR::null();
            let mut kind = COREWEBVIEW2_PERMISSION_KIND::default();
            unsafe { args.Uri(&mut raw_uri)?; args.PermissionKind(&mut kind)?; }
            let uri = take_pwstr(raw_uri);
            let origin = Url::parse(&uri).ok().filter(allowed_external).map(|url| url.origin().ascii_serialization());
            let name = permission_name(kind);
            let setting = if let (Some(origin), Some(name)) = (origin, name) {
                if private {
                    app.state::<PrivatePermissions>().0.lock().ok().and_then(|map| map.get(&origin).and_then(|entry| entry.get(name).cloned()))
                } else {
                    app.state::<State>().0.lock().ok().and_then(|data| data.permissions.get(&origin).and_then(|entry| entry.get(name).cloned()))
                }
            } else { None };
            let state = match setting.as_deref() {
                Some("allow") => COREWEBVIEW2_PERMISSION_STATE_ALLOW,
                Some("ask") => COREWEBVIEW2_PERMISSION_STATE_DEFAULT,
                _ => COREWEBVIEW2_PERMISSION_STATE_DENY,
            };
            unsafe { args.SetState(state)?; }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { webview.add_PermissionRequested(&handler, &mut token) } {
            eprintln!("Could not register site permissions: {error}");
        }
    }).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn install_downloads(view: &tauri::Webview, app: &tauri::AppHandle, tab_id: u64) -> Result<(), String> {
    let app = app.clone();
    view.with_webview(move |platform| {
        let core = match unsafe { platform.controller().CoreWebView2() } { Ok(core) => core, Err(error) => { eprintln!("Could not access WebView2 downloads: {error}"); return; } };
        let webview: ICoreWebView2_4 = match core.cast() { Ok(view) => view, Err(error) => { eprintln!("WebView2 download API unavailable: {error}"); return; } };
        let app = app.clone();
        let handler = DownloadStartingEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()); };
            let operation = unsafe { args.DownloadOperation()? };
            let mut raw_uri = PWSTR::null();
            let mut raw_path = PWSTR::null();
            let mut total = -1;
            unsafe { operation.Uri(&mut raw_uri)?; args.ResultFilePath(&mut raw_path)?; let _ = operation.TotalBytesToReceive(&mut total); }
            let url = take_pwstr(raw_uri);
            let path = take_pwstr(raw_path);
            let filename = std::path::Path::new(&path).file_name().map(|v| v.to_string_lossy().into_owned()).unwrap_or_else(|| "Download".into());
            let id = NEXT_DOWNLOAD_ID.fetch_add(1, Ordering::Relaxed);
            DOWNLOAD_OPERATIONS.with(|ops| { ops.borrow_mut().insert(id, operation.clone()); });
            if let Ok(mut items) = app.state::<DownloadState>().0.lock() {
                items.insert(0, DownloadItem { id, tab_id, url, path, filename, received_bytes: 0, total_bytes: total, speed_bps: 0, status: "active".into() });
                items.truncate(100);
            }
            emit_downloads(&app);
            let progress_app = app.clone();
            let sample = Arc::new(Mutex::new((Instant::now(), 0i64)));
            let progress = BytesReceivedChangedEventHandler::create(Box::new(move |operation, _| {
                let Some(operation) = operation else { return Ok(()); };
                let mut received = 0;
                let mut total = -1;
                unsafe { operation.BytesReceived(&mut received)?; let _ = operation.TotalBytesToReceive(&mut total); }
                let mut emit = false;
                if let Ok(mut previous) = sample.lock() {
                    let elapsed = previous.0.elapsed();
                    if elapsed.as_millis() >= 200 {
                        let speed = ((received - previous.1).max(0) as f64 / elapsed.as_secs_f64()) as u64;
                        if let Ok(mut items) = progress_app.state::<DownloadState>().0.lock() {
                            if let Some(item) = items.iter_mut().find(|item| item.id == id) { item.received_bytes = received; item.total_bytes = total; item.speed_bps = speed; emit = true; }
                        }
                        *previous = (Instant::now(), received);
                    }
                }
                if emit { emit_downloads(&progress_app); }
                Ok(())
            }));
            let mut progress_token = 0;
            unsafe { operation.add_BytesReceivedChanged(&progress, &mut progress_token)?; }
            let finish_app = app.clone();
            let finished = StateChangedEventHandler::create(Box::new(move |operation, _| {
                let Some(operation) = operation else { return Ok(()); };
                let mut status = COREWEBVIEW2_DOWNLOAD_STATE::default();
                let mut received = 0;
                unsafe { operation.State(&mut status)?; let _ = operation.BytesReceived(&mut received); }
                if status == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED || status == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
                    if let Ok(mut items) = finish_app.state::<DownloadState>().0.lock() {
                        if let Some(item) = items.iter_mut().find(|item| item.id == id) {
                            item.status = if status == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED { "completed" } else { "failed" }.into();
                            item.received_bytes = received;
                            item.speed_bps = 0;
                        }
                    }
                    DOWNLOAD_OPERATIONS.with(|ops| { ops.borrow_mut().remove(&id); });
                    emit_downloads(&finish_app);
                }
                Ok(())
            }));
            let mut finish_token = 0;
            unsafe { operation.add_StateChanged(&finished, &mut finish_token)?; }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { webview.add_DownloadStarting(&handler, &mut token) } { eprintln!("Could not register download progress: {error}"); }
    }).map_err(|e| e.to_string())
}

fn view_size(window: &Window) -> Result<LogicalSize<f64>, String> {
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    let sidebar = sidebar_width(window.app_handle());
    let rail = panel_rail_width(size.width, sidebar);
    Ok(LogicalSize::new((size.width - sidebar - rail).max(1.0), (size.height - chrome_height(window.app_handle())).max(1.0)))
}

fn panel_rail_width(width: f64, sidebar: f64) -> f64 {
    let available = (width - sidebar).max(0.0);
    match PANEL_MODE.load(Ordering::Relaxed) {
        1 => 286.0_f64.min(available * 0.42), // browser menu
        3 => 430.0_f64.min(available * 0.55), // downloads
        _ => 0.0,
    }
}

fn chrome_height(app: &tauri::AppHandle) -> f64 {
    if FULLSCREEN.load(Ordering::Relaxed) { return 0.0; }
    app.state::<State>().0.lock().ok().map(|d| if d.preferences.show_address { COMPACT_CHROME_HEIGHT + d.preferences.toolbar_height as f64 } else { COMPACT_CHROME_HEIGHT }).unwrap_or(CHROME_HEIGHT)
}

fn sidebar_width(app: &tauri::AppHandle) -> f64 {
    if FULLSCREEN.load(Ordering::Relaxed) { return 0.0; }
    app.state::<State>().0.lock().ok().map(|d| if d.preferences.layout == "vertical" { d.preferences.sidebar_width as f64 } else { 0.0 }).unwrap_or(0.0)
}

fn layout_views(app: &tauri::AppHandle, window: &Window) -> Result<(), String> {
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    let sidebar = sidebar_width(app);
    let top = chrome_height(app);
    let mode = PANEL_MODE.load(Ordering::Relaxed);
    let rail = panel_rail_width(size.width, sidebar);
    if let Some(chrome) = app.get_webview("chrome") {
        chrome.set_size(LogicalSize::new(size.width, if mode != 0 || sidebar > 0.0 { size.height } else { top.max(1.0) })).map_err(|e| e.to_string())?;
    }
    for view in window.webviews() {
        if view.label().starts_with("tab-") {
            view.set_position(LogicalPosition::new(sidebar, top)).map_err(|e| e.to_string())?;
            view.set_size(LogicalSize::new((size.width - sidebar - rail).max(1.0), (size.height - top).max(1.0))).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn open_tab(app: &tauri::AppHandle, window: &Window, address: String, private: bool, select: bool) -> Result<u64, String> {
    let is_home = address == HOME;
    let (id, old_active) = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let id = data.next_id;
        data.next_id += 1;
        let old = data.active;
        data.tabs.push(Tab { id, url: address.clone(), title: if is_home { "JammyOS".into() } else { address.clone() }, pinned: false, private, loading: !is_home, zoom: 1.0, favicon: String::new() });
        if select { data.active = Some(id); }
        (id, old)
    };
    let label = view_label(id);
    let app_nav = app.clone();
    let app_load = app.clone();
    let app_title = app.clone();
    let app_popup = app.clone();
    let window_popup = window.clone();
    let app_download = app.clone();
    let file_tab = address.starts_with("file:");
    let builder = WebviewBuilder::new(&label, if is_home { WebviewUrl::App("newtab.html".into()) } else { WebviewUrl::External(Url::parse("about:blank").map_err(|e| e.to_string())?) })
        .browser_extensions_enabled(true)
        .profile_identifier(if is_home { [1; 16] } else if private { [3; 16] } else { [2; 16] })
        .incognito(private)
        .on_navigation(move |url| {
            if is_home {
                if allowed_external(url) {
                    let app = app_nav.clone();
                    let addr = url.to_string();
                    std::thread::spawn(move || {
                        if let Some(w) = app.get_window("main") { let _ = open_tab(&app, &w, addr, false, true); }
                    });
                    return false;
                }
                return url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1") && url.port() == Some(1420));
            }
            allowed_external(url) || (file_tab && allowed_file(url)) || url.as_str() == "about:blank"
        })
        .on_page_load(move |view, payload| {
            let state = app_load.state::<State>();
            if let Ok(mut data) = state.0.lock() {
                if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) {
                    tab.loading = payload.event() == PageLoadEvent::Started;
                    if !is_home && allowed_external(payload.url()) {
                        if tab.url != payload.url().as_str() { tab.favicon.clear(); }
                        tab.url = payload.url().to_string();
                        if payload.event() == PageLoadEvent::Finished && !tab.private {
                            let entry = Bookmark { url: tab.url.clone(), title: tab.title.clone() };
                            data.history.retain(|h| h.url != entry.url);
                            data.history.insert(0, entry);
                            data.history.truncate(2000);
                        }
                    }
                }
            }
            let _ = view;
            publish(&app_load);
        })
        .on_document_title_changed(move |_view, title| {
            if let Ok(mut data) = app_title.state::<State>().0.lock() {
                if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.title = title; }
            }
            publish(&app_title);
        })
        .on_new_window(move |url, _features| {
            if allowed_external(&url) {
                let app = app_popup.clone();
                let window = window_popup.clone();
                std::thread::spawn(move || { let _ = open_tab(&app, &window, url.to_string(), private, true); });
            }
            NewWindowResponse::Deny
        })
        .on_download(move |_view, event| {
            match event {
                DownloadEvent::Requested { url, .. } => { let _ = app_download.emit_to("chrome", "download-started", url.to_string()); }
                DownloadEvent::Finished { url, success, .. } => { let _ = app_download.emit_to("chrome", "download-finished", (url.to_string(), success)); }
                _ => {}
            }
            true
        });
    let builder = if is_home { builder.on_permission_request(|_view, _kind| PermissionResponse::Deny) } else { builder };
    let view = match window.add_child(builder, LogicalPosition::new(sidebar_width(app), chrome_height(app)), view_size(window)?) {
        Ok(v) => v,
        Err(e) => {
            if let Ok(mut data) = app.state::<State>().0.lock() {
                data.tabs.retain(|t| t.id != id);
                data.active = old_active;
            }
            return Err(e.to_string());
        }
    };
    #[cfg(windows)]
    install_shortcuts(&view, app)?;
    #[cfg(windows)]
    if !is_home { install_favicon(&view, app, id)?; }
    #[cfg(windows)]
    if !is_home { install_network_filter(&view, app, id)?; }
    #[cfg(windows)]
    if !is_home { install_permissions(&view, app, private)?; }
    #[cfg(windows)]
    if !is_home { install_downloads(&view, app, id)?; }
    if !is_home { view.navigate(Url::parse(&address).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?; }
    if select && PANEL_MODE.load(Ordering::Relaxed) != 2 {
        if let Some(old) = old_active { if let Some(old_view) = app.get_webview(&view_label(old)) { let _ = old_view.hide(); } }
        let _ = view.show();
    } else { let _ = view.hide(); }
    publish(app);
    Ok(id)
}

#[tauri::command]
fn snapshot(view: tauri::Webview, app: tauri::AppHandle) -> Result<BrowserData, String> {
    chrome_only(&view)?;
    let data = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.clone();
    Ok(data)
}

#[tauri::command]
fn get_site_permissions(view: tauri::Webview, app: tauri::AppHandle, origin: String, private: bool) -> Result<HashMap<String, String>, String> {
    chrome_only(&view)?;
    if !Url::parse(&origin).is_ok_and(|url| allowed_external(&url) && url.origin().ascii_serialization() == origin) { return Err("Invalid site origin".into()); }
    if private {
        Ok(app.state::<PrivatePermissions>().0.lock().map_err(|_| "Private permission state unavailable")?.get(&origin).cloned().unwrap_or_default())
    } else {
        Ok(app.state::<State>().0.lock().map_err(|_| "Permission state unavailable")?.permissions.get(&origin).cloned().unwrap_or_default())
    }
}

#[tauri::command]
fn set_site_permission(view: tauri::Webview, app: tauri::AppHandle, origin: String, kind: String, value: String, private: bool) -> Result<(), String> {
    chrome_only(&view)?;
    if !Url::parse(&origin).is_ok_and(|url| allowed_external(&url) && url.origin().ascii_serialization() == origin) { return Err("Invalid site origin".into()); }
    if !["ask", "allow", "block"].contains(&value.as_str()) { return Err("Invalid permission setting".into()); }
    #[cfg(windows)]
    let native_kind = permission_kind(&kind).ok_or("Unsupported permission kind")?;
    #[cfg(not(windows))]
    let _ = &kind;
    if private {
        let state = app.state::<State>();
        let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if !data.tabs.iter().any(|tab| tab.private && Url::parse(&tab.url).is_ok_and(|url| url.origin().ascii_serialization() == origin)) { return Err("Private site is not open".into()); }
        drop(data);
        app.state::<PrivatePermissions>().0.lock().map_err(|_| "Private permission state unavailable")?.entry(origin.clone()).or_default().insert(kind.clone(), value.clone());
    } else {
        app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.permissions.entry(origin.clone()).or_default().insert(kind.clone(), value.clone());
        publish(&app);
    }
    #[cfg(windows)]
    {
        let tab = app.state::<State>().0.lock().ok().and_then(|data| data.tabs.iter().find(|tab| tab.private == private && tab.url != HOME).map(|tab| tab.id));
        if let Some(tab) = tab.and_then(|id| app.get_webview(&view_label(id))) {
            let target = origin.clone();
            let setting = match value.as_str() { "allow" => COREWEBVIEW2_PERMISSION_STATE_ALLOW, "ask" => COREWEBVIEW2_PERMISSION_STATE_DEFAULT, _ => COREWEBVIEW2_PERMISSION_STATE_DENY };
            let _ = tab.with_webview(move |platform| {
                let result = (|| {
                    let core = unsafe { platform.controller().CoreWebView2()? };
                    let version: ICoreWebView2_13 = core.cast()?;
                    let profile: ICoreWebView2Profile4 = unsafe { version.Profile()? }.cast()?;
                    let wide: Vec<u16> = target.encode_utf16().chain(std::iter::once(0)).collect();
                    let handler = SetPermissionStateCompletedHandler::create(Box::new(|result| { if let Err(error) = result { eprintln!("Permission profile update failed: {error}"); } Ok(()) }));
                    unsafe { profile.SetPermissionState(native_kind, PCWSTR::from_raw(wide.as_ptr()), setting, &handler) }
                })();
                if let Err(error) = result { eprintln!("Could not update WebView2 permission profile: {error}"); }
            });
        }
    }
    Ok(())
}

#[tauri::command]
fn list_downloads(view: tauri::Webview, app: tauri::AppHandle) -> Result<Vec<DownloadItem>, String> {
    chrome_only(&view)?;
    Ok(app.state::<DownloadState>().0.lock().map_err(|_| "Downloads unavailable")?.clone())
}

#[tauri::command]
async fn update_filter_lists(view: tauri::Webview, app: tauri::AppHandle) -> Result<String, String> {
    chrome_only(&view)?;
    tauri::async_runtime::spawn_blocking(move || {
        let dir = data_path(&app)?.parent().ok_or("Browser data directory unavailable")?.join("filters");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        for (name, url) in [("easylist", "https://easylist.to/easylist/easylist.txt"), ("easyprivacy", "https://easylist.to/easylist/easyprivacy.txt")] {
            let tmp = dir.join(format!("{name}.tmp"));
            let result = std::process::Command::new("curl.exe").args(["--fail", "--location", "--silent", "--show-error", "--max-time", "25", "--proto", "=https", "--proto-redir", "=https", "--output"]).arg(&tmp).arg(url).status().map_err(|e| e.to_string())?;
            if !result.success() { return Err(format!("Could not download {name}")); }
        }
        let list = fs::read_to_string(dir.join("easylist.tmp")).map_err(|e| e.to_string())?;
        let privacy = fs::read_to_string(dir.join("easyprivacy.tmp")).map_err(|e| e.to_string())?;
        if !valid_filter_text(&list, "EasyList") || !valid_filter_text(&privacy, "EasyPrivacy") { return Err("Downloaded lists failed validation".into()); }
        let engine = Arc::new(compile_filters(list, privacy));
        fs::rename(dir.join("easylist.tmp"), dir.join("easylist.txt")).map_err(|e| e.to_string())?;
        fs::rename(dir.join("easyprivacy.tmp"), dir.join("easyprivacy.txt")).map_err(|e| e.to_string())?;
        *app.state::<FilterState>().0.write().map_err(|_| "Filter engine unavailable")? = engine;
        Ok("EasyList and EasyPrivacy updated".into())
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn download_action(view: tauri::Webview, app: tauri::AppHandle, id: u64, action: String) -> Result<(), String> {
    chrome_only(&view)?;
    let item = app.state::<DownloadState>().0.lock().map_err(|_| "Downloads unavailable")?.iter().find(|item| item.id == id).cloned().ok_or("Download not found")?;
    match action.as_str() {
        "cancel" if item.status == "active" => {
            #[cfg(windows)]
            {
                let tab = app.get_webview(&view_label(item.tab_id)).ok_or("Download tab is closed")?;
                tab.with_webview(move |_| { DOWNLOAD_OPERATIONS.with(|ops| { if let Some(operation) = ops.borrow().get(&id) { let _ = unsafe { operation.Cancel() }; } }); }).map_err(|e| e.to_string())?;
            }
            Ok(())
        }
        "open" | "folder" if item.status == "completed" => {
            let file = std::path::Path::new(&item.path);
            if !file.is_file() { return Err("Downloaded file is missing".into()); }
            let target = if action == "folder" { file.parent().ok_or("Download folder unavailable")? } else { file };
            #[cfg(windows)]
            {
                use windows::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
                let wide: Vec<u16> = target.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
                let result = unsafe { ShellExecuteW(None, w!("open"), PCWSTR::from_raw(wide.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL) };
                if result.0 as isize <= 32 { return Err("Windows could not open the download".into()); }
            }
            Ok(())
        }
        _ => Err("Action is unavailable for this download".into()),
    }
}

#[tauri::command]
async fn new_tab(view: tauri::Webview, app: tauri::AppHandle, address: Option<String>, private: Option<bool>) -> Result<u64, String> {
    chrome_only(&view)?;
    let engine = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.preferences.search_engine.clone();
    let addr = parse_input_with_engine(address.as_deref().unwrap_or(HOME), &engine)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    open_tab(&app, &window, addr, private.unwrap_or(false), true)
}

#[tauri::command]
fn activate_tab(view: tauri::Webview, app: tauri::AppHandle, id: u64) -> Result<(), String> {
    chrome_only(&view)?;
    let old = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if !data.tabs.iter().any(|t| t.id == id) { return Err("Tab not found".into()); }
        let old = data.active;
        data.active = Some(id);
        old
    };
    if let Some(old) = old { if let Some(v) = app.get_webview(&view_label(old)) { let _ = v.hide(); } }
    if let Some(v) = app.get_webview(&view_label(id)) { v.show().map_err(|e| e.to_string())?; }
    publish(&app);
    Ok(())
}

#[tauri::command]
async fn close_tab(view: tauri::Webview, app: tauri::AppHandle, id: u64) -> Result<(), String> {
    chrome_only(&view)?;
    let next = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let position = data.tabs.iter().position(|t| t.id == id).ok_or("Tab not found")?;
        if data.tabs[position].pinned { return Err("Unpin the tab before closing it".into()); }
        let removed = data.tabs.remove(position);
        if !removed.private {
            data.recently_closed.insert(0, ClosedTab { url: removed.url, title: removed.title, pinned: removed.pinned });
            data.recently_closed.truncate(20);
        }
        if data.active == Some(id) { data.active = data.tabs.get(position.saturating_sub(1)).or_else(|| data.tabs.first()).map(|t| t.id); }
        data.active
    };
    if let Some(v) = app.get_webview(&view_label(id)) { let _ = v.close(); }
    if let Some(id) = next { if let Some(v) = app.get_webview(&view_label(id)) { let _ = v.show(); } }
    else if let Some(window) = app.get_window("main") { open_tab(&app, &window, HOME.into(), false, true)?; }
    publish(&app);
    Ok(())
}

#[tauri::command]
async fn reopen_closed(view: tauri::Webview, app: tauri::AppHandle) -> Result<(), String> {
    chrome_only(&view)?;
    let closed = {
        let state = app.state::<State>();
        let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        data.recently_closed.first().cloned().ok_or("No recently closed tabs")?
    };
    let address = parse_input(&closed.url)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    let id = open_tab(&app, &window, address, false, true)?;
    if let Ok(mut data) = app.state::<State>().0.lock() {
        if !data.recently_closed.is_empty() { data.recently_closed.remove(0); }
        if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.pinned = closed.pinned; tab.title = closed.title; }
    }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn set_tab_zoom(view: tauri::Webview, app: tauri::AppHandle, id: u64, delta: f64) -> Result<(), String> {
    chrome_only(&view)?;
    if !delta.is_finite() || ![-0.1, 0.0, 0.1].iter().any(|v| (delta - v).abs() < 0.0001) { return Err("Invalid zoom step".into()); }
    let zoom = {
        let state = app.state::<State>();
        let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let tab = data.tabs.iter().find(|t| t.id == id).ok_or("Tab not found")?;
        if delta == 0.0 { 1.0 } else { ((tab.zoom + delta).clamp(0.5, 2.0) * 10.0).round() / 10.0 }
    };
    let tab = app.get_webview(&view_label(id)).ok_or("Tab not found")?;
    tab.set_zoom(zoom).map_err(|e| e.to_string())?;
    if let Ok(mut data) = app.state::<State>().0.lock() { if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.zoom = zoom; } }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn toggle_fullscreen(view: tauri::Webview, app: tauri::AppHandle) -> Result<(), String> {
    chrome_only(&view)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
    window.set_fullscreen(next).map_err(|e| e.to_string())?;
    FULLSCREEN.store(next, Ordering::Relaxed);
    if next { PANEL_MODE.store(0, Ordering::Relaxed); }
    if let Some(chrome) = app.get_webview("chrome") {
        if next { chrome.hide().map_err(|e| e.to_string())?; }
        else { chrome.show().map_err(|e| e.to_string())?; }
    }
    layout_views(&app, &window)?;
    if next {
        if let Some(id) = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.active {
            if let Some(tab) = app.get_webview(&view_label(id)) { let _ = tab.set_focus(); }
        }
    }
    Ok(())
}

#[tauri::command]
fn exit_fullscreen(view: tauri::Webview, app: tauri::AppHandle) -> Result<(), String> {
    chrome_only(&view)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    if !window.is_fullscreen().map_err(|e| e.to_string())? { return Ok(()); }
    window.set_fullscreen(false).map_err(|e| e.to_string())?;
    FULLSCREEN.store(false, Ordering::Relaxed);
    if let Some(chrome) = app.get_webview("chrome") { chrome.show().map_err(|e| e.to_string())?; }
    layout_views(&app, &window)?;
    Ok(())
}

#[tauri::command]
fn find_in_page(view: tauri::Webview, app: tauri::AppHandle, id: u64, query: String) -> Result<(), String> {
    chrome_only(&view)?;
    if query.len() > 500 { return Err("Find query is too long".into()); }
    let tab = app.get_webview(&view_label(id)).ok_or("Tab not found")?;
    let text = serde_json::to_string(&query).map_err(|e| e.to_string())?;
    tab.eval(format!("window.find({text}, false, false, true)" )).map_err(|e| e.to_string())
}

#[tauri::command]
async fn navigate(view: tauri::Webview, app: tauri::AppHandle, id: u64, address: String) -> Result<(), String> {
    chrome_only(&view)?;
    let engine = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.preferences.search_engine.clone();
    let target = parse_input_with_engine(&address, &engine)?;
    let (is_home, private) = {
        let state = app.state::<State>();
        let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let tab = data.tabs.iter().find(|t| t.id == id).ok_or("Tab not found")?;
        (tab.url == HOME, tab.private)
    };
    if is_home || target == HOME || target.starts_with("file:") {
        let window = app.get_window("main").ok_or("Browser window unavailable")?;
        open_tab(&app, &window, target, private, true)?;
        close_tab(view, app, id).await?;
    } else if let Some(v) = app.get_webview(&view_label(id)) {
        v.navigate(Url::parse(&target).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn page_action(view: tauri::Webview, app: tauri::AppHandle, id: u64, action: String) -> Result<(), String> {
    chrome_only(&view)?;
    let tab = app.get_webview(&view_label(id)).ok_or("Tab not found")?;
    match action.as_str() {
        "back" => tab.eval("history.back()"),
        "forward" => tab.eval("history.forward()"),
        "reload" => tab.reload(),
        "stop" => tab.eval("window.stop()"),
        "find" => tab.eval("document.execCommand('find')"),
        _ => return Err("Unknown action".into())
    }.map_err(|e| e.to_string())
}

#[tauri::command]
fn pin_tab(view: tauri::Webview, app: tauri::AppHandle, id: u64) -> Result<(), String> {
    chrome_only(&view)?;
    if let Ok(mut data) = app.state::<State>().0.lock() {
        let index = data.tabs.iter().position(|t| t.id == id).ok_or("Tab not found")?;
        let mut tab = data.tabs.remove(index);
        tab.pinned = !tab.pinned;
        let boundary = data.tabs.iter().filter(|t| t.pinned).count();
        data.tabs.insert(boundary, tab);
    }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn move_tab(view: tauri::Webview, app: tauri::AppHandle, id: u64, to: usize) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let from = data.tabs.iter().position(|t| t.id == id).ok_or("Tab not found")?;
        let tab = data.tabs.remove(from);
        let boundary = data.tabs.iter().filter(|t| t.pinned).count();
        let at = if tab.pinned { to.min(boundary) } else { to.clamp(boundary, data.tabs.len()) };
        data.tabs.insert(at, tab);
    }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn toggle_bookmark(view: tauri::Webview, app: tauri::AppHandle, id: u64) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let tab = data.tabs.iter().find(|t| t.id == id).ok_or("Tab not found")?;
        let item = Bookmark { url: tab.url.clone(), title: tab.title.clone() };
        if item.url == HOME { return Ok(()); }
        if let Some(i) = data.bookmarks.iter().position(|b| b.url == item.url) { data.bookmarks.remove(i); } else { data.bookmarks.push(item); }
    }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn set_theme(view: tauri::Webview, app: tauri::AppHandle, theme: String) -> Result<(), String> {
    chrome_only(&view)?;
    if !["system", "light", "dark"].contains(&theme.as_str()) { return Err("Invalid theme".into()); }
    if let Ok(mut data) = app.state::<State>().0.lock() { data.theme = theme; }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn set_panel_open(view: tauri::Webview, app: tauri::AppHandle, mode: String) -> Result<(), String> {
    chrome_only(&view)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    let mode = match mode.as_str() {
        "none" => 0,
        "menu" => 1,
        "downloads" => 3,
        "palette" | "settings" | "bookmarks" | "history" | "find" | "site-info" => 2,
        _ => return Err("Invalid panel mode".into()),
    };
    PANEL_MODE.store(mode, Ordering::Relaxed);
    // Compact menu and downloads panels reserve a right rail. Full-page panels
    // hide the active page behind trusted chrome.
    layout_views(&app, &window)?;
    if let Some(id) = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.active {
        if let Some(tab) = app.get_webview(&view_label(id)) {
            if mode == 2 { let _ = tab.hide(); } else { let _ = tab.show(); }
        }
    }
    Ok(())
}

#[tauri::command]
fn window_action(view: tauri::Webview, app: tauri::AppHandle, action: String) -> Result<(), String> {
    chrome_only(&view)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    match action.as_str() {
        "minimize" => window.minimize(),
        "maximize" => if window.is_maximized().map_err(|e| e.to_string())? { window.unmaximize() } else { window.maximize() },
        "close" => window.close(),
        "drag" => window.start_dragging(),
        _ => return Err("Unknown window action".into()),
    }.map_err(|e| e.to_string())
}

#[tauri::command]
fn open_default_apps(view: tauri::Webview) -> Result<(), String> {
    chrome_only(&view)?;
    std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", "Start-Process -FilePath 'ms-settings:defaultapps?registeredAppUser=JBrowser'"])
        .spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn set_preferences(view: tauri::Webview, app: tauri::AppHandle, preferences: BrowserPreferences) -> Result<(), String> {
    chrome_only(&view)?;
    validate_preferences(&preferences)?;
    let relayout = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let changed = data.preferences.layout != preferences.layout || data.preferences.sidebar_width != preferences.sidebar_width || data.preferences.show_address != preferences.show_address || data.preferences.toolbar_height != preferences.toolbar_height;
        data.preferences = preferences;
        changed
    };
    if relayout { if let Some(window) = app.get_window("main") { layout_views(&app, &window)?; } }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn export_preferences(view: tauri::Webview, app: tauri::AppHandle) -> Result<PreferenceBundle, String> {
    chrome_only(&view)?;
    let state = app.state::<State>();
    let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
    Ok(PreferenceBundle { format_version: 2, theme: data.theme.clone(), bookmarks: data.bookmarks.clone(), preferences: data.preferences.clone() })
}

#[cfg(windows)]
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ExtensionPreview { path: String, name: String, version: String, permissions: Vec<String> }

#[cfg(windows)]
fn preview_extension(path: &std::path::Path) -> Result<ExtensionPreview, String> {
    let canonical = path.canonicalize().map_err(|e| e.to_string())?;
    if !canonical.is_dir() { return Err("Select an unpacked extension folder".into()); }
    let manifest = canonical.join("manifest.json");
    if fs::metadata(&manifest).map_err(|_| "manifest.json was not found")?.len() > 256_000 { return Err("Extension manifest is too large".into()); }
    let json: serde_json::Value = serde_json::from_slice(&fs::read(&manifest).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    if !matches!(json.get("manifest_version").and_then(|v| v.as_u64()), Some(2 | 3)) { return Err("Unsupported extension manifest version".into()); }
    let raw_name = json.get("name").and_then(|v| v.as_str()).filter(|v| !v.is_empty()).ok_or("Extension name is missing")?;
    let name = if let Some(key) = raw_name.strip_prefix("__MSG_").and_then(|v| v.strip_suffix("__")) {
        let locale = json.get("default_locale").and_then(|v| v.as_str()).unwrap_or("en");
        if key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && locale.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            let messages = canonical.join("_locales").join(locale).join("messages.json");
            fs::read(&messages).ok().filter(|v| v.len() < 1_000_000)
                .and_then(|v| serde_json::from_slice::<serde_json::Value>(&v).ok())
                .and_then(|v| v.get(key).and_then(|m| m.get("message")).and_then(|m| m.as_str()).map(str::to_owned))
                .unwrap_or_else(|| raw_name.to_owned())
        } else { raw_name.to_owned() }
    } else { raw_name.to_owned() };
    let version = json.get("version").and_then(|v| v.as_str()).filter(|v| !v.is_empty()).ok_or("Extension version is missing")?.to_owned();
    let mut permissions = Vec::new();
    for key in ["permissions", "host_permissions", "optional_permissions", "optional_host_permissions"] {
        if let Some(values) = json.get(key).and_then(|v| v.as_array()) {
            for value in values.iter().filter_map(|v| v.as_str()) { permissions.push(value.to_owned()); }
        }
    }
    Ok(ExtensionPreview { path: canonical.to_string_lossy().into_owned(), name, version, permissions })
}

#[cfg(windows)]
#[tauri::command]
fn pick_extension_folder(view: tauri::Webview) -> Result<ExtensionPreview, String> {
    chrome_only(&view)?;
    let dialog: IFileOpenDialog = unsafe { CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER) }.map_err(|e| e.to_string())?;
    unsafe {
        let options = dialog.GetOptions().map_err(|e| e.to_string())?;
        dialog.SetOptions(options | FOS_PICKFOLDERS).map_err(|e| e.to_string())?;
        dialog.Show(None).map_err(|e| e.to_string())?;
        let item = dialog.GetResult().map_err(|e| e.to_string())?;
        let raw = item.GetDisplayName(SIGDN_FILESYSPATH).map_err(|e| e.to_string())?;
        let path = raw.to_string().map_err(|e| e.to_string())?;
        CoTaskMemFree(Some(raw.0 as *const _));
        preview_extension(std::path::Path::new(&path))
    }
}

#[cfg(windows)]
#[tauri::command]
async fn load_unpacked_extension(view: tauri::Webview, app: tauri::AppHandle, path: String) -> Result<String, String> {
    chrome_only(&view)?;
    let preview = preview_extension(std::path::Path::new(&path))?;
    let id = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.tabs.iter().find(|tab| !tab.private && tab.url != HOME).map(|tab| tab.id).ok_or("Open a normal website tab before loading an extension")?;
    let tab = app.get_webview(&view_label(id)).ok_or("Website tab is unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel::<Result<String, String>>();
    tab.with_webview(move |platform| {
        let tx_init = tx.clone();
        let result = (|| {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let profile: ICoreWebView2Profile7 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
            let wide: Vec<u16> = preview.path.encode_utf16().chain(std::iter::once(0)).collect();
            let handler = ProfileAddBrowserExtensionCompletedHandler::create(Box::new(move |result, extension| {
                let outcome = result.map_err(|e| e.to_string()).and_then(|_| {
                    let extension = extension.ok_or("WebView2 returned no extension".to_owned())?;
                    let mut raw = PWSTR::null();
                    unsafe { extension.Id(&mut raw).map_err(|e| e.to_string())?; }
                    Ok(take_pwstr(raw))
                });
                let _ = tx.send(outcome);
                Ok(())
            }));
            unsafe { profile.AddBrowserExtension(PCWSTR::from_raw(wide.as_ptr()), &handler) }
        })();
        if let Err(error) = result { let _ = tx_init.send(Err(error.to_string())); }
    }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())?)
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn import_preferences(view: tauri::Webview, app: tauri::AppHandle, payload: PreferenceBundle) -> Result<(), String> {
    chrome_only(&view)?;
    if payload.format_version != 1 && payload.format_version != 2 { return Err("Unsupported settings file version".into()); }
    if !["system", "light", "dark"].contains(&payload.theme.as_str()) { return Err("Invalid theme in settings file".into()); }
    validate_preferences(&payload.preferences)?;
    if payload.bookmarks.len() > 5000 || payload.bookmarks.iter().any(|b| b.title.len() > 300 || b.url.len() > 2048 || !Url::parse(&b.url).is_ok_and(|u| allowed_external(&u))) {
        return Err("Invalid bookmarks in settings file".into());
    }
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        data.theme = payload.theme;
        data.bookmarks = payload.bookmarks;
        data.preferences = payload.preferences;
    }
    if let Some(window) = app.get_window("main") { layout_views(&app, &window)?; }
    publish(&app);
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let app = app.clone();
            let address = args.iter().skip(1).find_map(|a| launch_argument(a));
            std::thread::spawn(move || {
                for _ in 0..20 {
                    if let Some(window) = app.get_window("main") {
                        let _ = window.unminimize();
                        let _ = window.set_focus();
                        if let Some(address) = address { let _ = open_tab(&app, &window, address, false, true); }
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
            });
        }))
        .manage(State(Arc::new(Mutex::new(BrowserData::default()))))
        .manage(FilterState(Arc::new(RwLock::new(Arc::new(load_filters())))))
        .manage(PrivatePermissions(Arc::new(Mutex::new(HashMap::new()))))
        .manage(DownloadState(Arc::new(Mutex::new(Vec::new()))))
        .invoke_handler(tauri::generate_handler![snapshot, get_site_permissions, set_site_permission, list_downloads, download_action, update_filter_lists, new_tab, activate_tab, close_tab, reopen_closed, navigate, page_action, pin_tab, move_tab, toggle_bookmark, set_tab_zoom, toggle_fullscreen, exit_fullscreen, find_in_page, set_theme, set_preferences, set_panel_open, window_action, open_default_apps, export_preferences, import_preferences, pick_extension_folder, load_unpacked_extension])
        .setup(|app| {
            let handle = app.handle().clone();
            let mut saved = data_path(&handle).ok().and_then(|p| fs::read(p).ok()).and_then(|b| serde_json::from_slice::<BrowserData>(&b).ok()).unwrap_or_default();
            saved.history.retain(|h| Url::parse(&h.url).is_ok_and(|u| allowed_external(&u)));
            saved.bookmarks.retain(|b| Url::parse(&b.url).is_ok_and(|u| allowed_external(&u)));
            let restore_active = saved.active;
            let restore = saved.tabs.clone();
            saved.tabs.clear();
            saved.active = None;
            if let Ok(mut state) = handle.state::<State>().0.lock() { *state = saved; }
            if let Some((list, privacy)) = cached_filters(&handle) {
                if let Ok(mut filters) = handle.state::<FilterState>().0.write() { *filters = Arc::new(compile_filters(list, privacy)); }
            }
            let window = tauri::window::WindowBuilder::new(app, "main").title("JBrowser").decorations(false).inner_size(1200.0, 800.0).min_inner_size(650.0, 450.0).build()?;
            let chrome = WebviewBuilder::new("chrome", WebviewUrl::App("index.html".into()))
                .browser_extensions_enabled(true)
                .profile_identifier([4; 16])
                .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1") && url.port() == Some(1420)));
            window.add_child(chrome, LogicalPosition::new(0.0, 0.0), LogicalSize::new(1200.0, if sidebar_width(&handle) > 0.0 { 800.0 } else { chrome_height(&handle) }))?;
            let resize_app = handle.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::Resized(size) = event {
                    if let Some(w) = resize_app.get_window("main") {
                        if let Ok(scale) = w.scale_factor() {
                            let logical = size.to_logical::<f64>(scale);
                            let _ = logical;
                            let _ = layout_views(&resize_app, &w);
                        }
                    }
                }
            });
            let restore_app = handle.clone();
            let restore_window = window.clone();
            let launch = std::env::args().skip(1).find_map(|a| launch_argument(&a));
            std::thread::spawn(move || {
                let mut opened = false;
                let mut selected = None;
                for tab in restore.into_iter().filter(|t| !t.private).take(30) {
                    if let Ok(url) = parse_input(&tab.url) {
                        if let Ok(id) = open_tab(&restore_app, &restore_window, url, false, true) {
                            opened = true;
                            if tab.pinned {
                                if let Ok(mut data) = restore_app.state::<State>().0.lock() {
                                    if let Some(new_tab) = data.tabs.iter_mut().find(|t| t.id == id) { new_tab.pinned = true; }
                                }
                            }
                            if tab.zoom.is_finite() && (0.5..=2.0).contains(&tab.zoom) {
                                if let Some(view) = restore_app.get_webview(&view_label(id)) { let _ = view.set_zoom(tab.zoom); }
                                if let Ok(mut data) = restore_app.state::<State>().0.lock() {
                                    if let Some(new_tab) = data.tabs.iter_mut().find(|t| t.id == id) { new_tab.zoom = tab.zoom; }
                                }
                            }
                            if Some(tab.id) == restore_active { selected = Some(id); }
                        }
                    }
                }
                if !opened { let _ = open_tab(&restore_app, &restore_window, HOME.into(), false, true); }
                if let Ok(mut data) = restore_app.state::<State>().0.lock() { data.tabs.sort_by_key(|tab| !tab.pinned); }
                if let Some(id) = selected {
                    let old = {
                        let state = restore_app.state::<State>();
                        let mut data = state.0.lock().ok();
                        data.as_mut().and_then(|d| { let old = d.active; d.active = Some(id); old })
                    };
                    if let Some(old) = old { if old != id { if let Some(v) = restore_app.get_webview(&view_label(old)) { let _ = v.hide(); } } }
                    if let Some(v) = restore_app.get_webview(&view_label(id)) { let _ = v.show(); }
                }
                if let Some(address) = launch { let _ = open_tab(&restore_app, &restore_window, address, false, true); }
                publish(&restore_app);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("JBrowser failed to start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_lists_block_tracker_requests_without_blocking_first_party_documents() {
        let engine = load_filters();
        let tracker = Request::new("https://www.google-analytics.com/analytics.js", "https://example.org/", "script", "GET").unwrap();
        let page = Request::new("https://example.org/index.html", "https://example.org/", "document", "GET").unwrap();
        assert!(engine.check_network_request(&tracker).should_block());
        assert!(!engine.check_network_request(&page).should_block());
    }

    #[test]
    fn old_preference_files_receive_secure_defaults() {
        let preferences: BrowserPreferences = serde_json::from_str("{}").unwrap();
        assert!(preferences.blocking_enabled);
        assert_eq!(preferences.material, "liquid");
        assert!(preferences.shortcuts.contains_key("fullscreen"));
        validate_preferences(&preferences).unwrap();
    }
}
