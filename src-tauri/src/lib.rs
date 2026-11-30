use serde::{Deserialize, Serialize};
use std::{fs, sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex}};
use tauri::{webview::{DownloadEvent, NewWindowResponse, PageLoadEvent, PermissionResponse, WebviewBuilder}, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, Window};
use url::Url;

const CHROME_HEIGHT: f64 = 84.0;
const HOME: &str = "jbrowser://home";
static PANEL_OPEN: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tab { id: u64, url: String, title: String, pinned: bool, private: bool, loading: bool }

#[derive(Clone, Serialize, Deserialize)]
struct Bookmark { url: String, title: String }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreferenceBundle { format_version: u32, theme: String, bookmarks: Vec<Bookmark> }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BrowserData { tabs: Vec<Tab>, active: Option<u64>, next_id: u64, bookmarks: Vec<Bookmark>, history: Vec<Bookmark>, theme: String }

impl Default for BrowserData {
    fn default() -> Self { Self { tabs: vec![], active: None, next_id: 1, bookmarks: vec![], history: vec![], theme: "system".into() } }
}

struct State(Arc<Mutex<BrowserData>>);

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

fn parse_input(input: &str) -> Result<String, String> {
    let value = input.trim();
    if value.is_empty() { return Ok(HOME.into()); }
    if value == HOME { return Ok(HOME.into()); }
    let candidate = if value.contains(' ') || !value.contains('.') { format!("https://duckduckgo.com/?q={}", url::form_urlencoded::byte_serialize(value.as_bytes()).collect::<String>()) }
        else if value.contains("://") { value.to_owned() } else { format!("https://{value}") };
    let url = Url::parse(&candidate).map_err(|_| "Enter a valid address or search".to_string())?;
    if allowed_external(&url) { Ok(url.to_string()) } else { Err("Only web addresses can be opened".into()) }
}

fn view_label(id: u64) -> String { format!("tab-{id}") }

fn chrome_only(view: &tauri::Webview) -> Result<(), String> {
    if view.label() == "chrome" { Ok(()) } else { Err("Browser controls are unavailable in this page".into()) }
}

fn view_size(window: &Window) -> Result<LogicalSize<f64>, String> {
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    Ok(LogicalSize::new(size.width, (size.height - CHROME_HEIGHT).max(1.0)))
}

fn open_tab(app: &tauri::AppHandle, window: &Window, address: String, private: bool, select: bool) -> Result<u64, String> {
    let is_home = address == HOME;
    let (id, old_active) = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let id = data.next_id;
        data.next_id += 1;
        let old = data.active;
        data.tabs.push(Tab { id, url: address.clone(), title: if is_home { "JammyOS".into() } else { address.clone() }, pinned: false, private, loading: !is_home });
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
    let builder = WebviewBuilder::new(&label, if is_home { WebviewUrl::App("newtab.html".into()) } else { WebviewUrl::External(Url::parse(&address).map_err(|e| e.to_string())?) })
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
            allowed_external(url) || url.as_str() == "about:blank"
        })
        .on_page_load(move |view, payload| {
            let state = app_load.state::<State>();
            if let Ok(mut data) = state.0.lock() {
                if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) {
                    tab.loading = payload.event() == PageLoadEvent::Started;
                    if !is_home && allowed_external(payload.url()) {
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
                std::thread::spawn(move || { let _ = open_tab(&app, &window, url.to_string(), false, true); });
            }
            NewWindowResponse::Deny
        })
        .on_permission_request(|_view, _kind| PermissionResponse::Deny)
        .on_download(move |_view, event| {
            match event {
                DownloadEvent::Requested { url, .. } => { let _ = app_download.emit_to("chrome", "download-started", url.to_string()); }
                DownloadEvent::Finished { url, success, .. } => { let _ = app_download.emit_to("chrome", "download-finished", (url.to_string(), success)); }
                _ => {}
            }
            true
        });
    let view = match window.add_child(builder, LogicalPosition::new(0.0, CHROME_HEIGHT), view_size(window)?) {
        Ok(v) => v,
        Err(e) => {
            if let Ok(mut data) = app.state::<State>().0.lock() {
                data.tabs.retain(|t| t.id != id);
                data.active = old_active;
            }
            return Err(e.to_string());
        }
    };
    if select && !PANEL_OPEN.load(Ordering::Relaxed) {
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
async fn new_tab(view: tauri::Webview, app: tauri::AppHandle, address: Option<String>, private: Option<bool>) -> Result<u64, String> {
    chrome_only(&view)?;
    let addr = parse_input(address.as_deref().unwrap_or(HOME))?;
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
        data.tabs.remove(position);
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
async fn navigate(view: tauri::Webview, app: tauri::AppHandle, id: u64, address: String) -> Result<(), String> {
    chrome_only(&view)?;
    let target = parse_input(&address)?;
    let is_home = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.tabs.iter().find(|t| t.id == id).ok_or("Tab not found")?.url == HOME;
    if is_home || target == HOME {
        let window = app.get_window("main").ok_or("Browser window unavailable")?;
        open_tab(&app, &window, target, false, true)?;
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
        let tab = data.tabs.iter_mut().find(|t| t.id == id).ok_or("Tab not found")?;
        tab.pinned = !tab.pinned;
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
        let at = to.min(data.tabs.len());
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
fn set_panel_open(view: tauri::Webview, app: tauri::AppHandle, open: bool) -> Result<(), String> {
    chrome_only(&view)?;
    let window = app.get_window("main").ok_or("Browser window unavailable")?;
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    PANEL_OPEN.store(open, Ordering::Relaxed);
    if open {
        if let Some(id) = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.active {
            if let Some(tab) = app.get_webview(&view_label(id)) { let _ = tab.hide(); }
        }
    }
    view.set_size(LogicalSize::new(size.width, if open { size.height } else { CHROME_HEIGHT })).map_err(|e| e.to_string())?;
    if !open {
        if let Some(id) = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.active {
            if let Some(tab) = app.get_webview(&view_label(id)) { let _ = tab.show(); }
        }
    }
    Ok(())
}

#[tauri::command]
fn export_preferences(view: tauri::Webview, app: tauri::AppHandle) -> Result<PreferenceBundle, String> {
    chrome_only(&view)?;
    let state = app.state::<State>();
    let data = state.0.lock().map_err(|_| "Browser state unavailable")?;
    Ok(PreferenceBundle { format_version: 1, theme: data.theme.clone(), bookmarks: data.bookmarks.clone() })
}

#[tauri::command]
fn import_preferences(view: tauri::Webview, app: tauri::AppHandle, payload: PreferenceBundle) -> Result<(), String> {
    chrome_only(&view)?;
    if payload.format_version != 1 { return Err("Unsupported settings file version".into()); }
    if !["system", "light", "dark"].contains(&payload.theme.as_str()) { return Err("Invalid theme in settings file".into()); }
    if payload.bookmarks.len() > 5000 || payload.bookmarks.iter().any(|b| b.title.len() > 300 || b.url.len() > 2048 || !Url::parse(&b.url).is_ok_and(|u| allowed_external(&u))) {
        return Err("Invalid bookmarks in settings file".into());
    }
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        data.theme = payload.theme;
        data.bookmarks = payload.bookmarks;
    }
    publish(&app);
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .manage(State(Arc::new(Mutex::new(BrowserData::default()))))
        .invoke_handler(tauri::generate_handler![snapshot, new_tab, activate_tab, close_tab, navigate, page_action, pin_tab, move_tab, toggle_bookmark, set_theme, set_panel_open, export_preferences, import_preferences])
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
            let window = tauri::window::WindowBuilder::new(app, "main").title("JBrowser").inner_size(1200.0, 800.0).min_inner_size(650.0, 450.0).build()?;
            let chrome = WebviewBuilder::new("chrome", WebviewUrl::App("index.html".into()))
                .profile_identifier([4; 16])
                .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1") && url.port() == Some(1420)));
            window.add_child(chrome, LogicalPosition::new(0.0, 0.0), LogicalSize::new(1200.0, CHROME_HEIGHT))?;
            let resize_app = handle.clone();
            window.on_window_event(move |event| {
                if let tauri::WindowEvent::Resized(size) = event {
                    if let Some(w) = resize_app.get_window("main") {
                        if let Ok(scale) = w.scale_factor() {
                            let logical = size.to_logical::<f64>(scale);
                            if let Some(c) = resize_app.get_webview("chrome") { let _ = c.set_size(LogicalSize::new(logical.width, if PANEL_OPEN.load(Ordering::Relaxed) { logical.height } else { CHROME_HEIGHT })); }
                            for view in w.webviews() {
                                if view.label().starts_with("tab-") { let _ = view.set_size(LogicalSize::new(logical.width, (logical.height - CHROME_HEIGHT).max(1.0))); }
                            }
                        }
                    }
                }
            });
            let restore_app = handle.clone();
            let restore_window = window.clone();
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
                            if Some(tab.id) == restore_active { selected = Some(id); }
                        }
                    }
                }
                if !opened { let _ = open_tab(&restore_app, &restore_window, HOME.into(), false, true); }
                if let Some(id) = selected {
                    let old = {
                        let state = restore_app.state::<State>();
                        let mut data = state.0.lock().ok();
                        data.as_mut().and_then(|d| { let old = d.active; d.active = Some(id); old })
                    };
                    if let Some(old) = old { if old != id { if let Some(v) = restore_app.get_webview(&view_label(old)) { let _ = v.hide(); } } }
                    if let Some(v) = restore_app.get_webview(&view_label(id)) { let _ = v.show(); }
                }
                publish(&restore_app);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("JBrowser failed to start");
}
