use serde::{Deserialize, Serialize};
use std::{fs, collections::HashMap, cell::RefCell, sync::{atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering}, Arc, LazyLock, Mutex, OnceLock, RwLock}, time::{Duration, Instant}};
use adblock::{Engine, lists::{FilterSet, ParseOptions}, request::Request};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use tauri::{webview::{NewWindowResponse, PageLoadEvent, PermissionResponse, WebviewBuilder}, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, Window};
use url::Url;
#[cfg(windows)]
use std::os::windows::ffi::OsStrExt;
#[cfg(windows)]
use webview2_com::{take_pwstr, AcceleratorKeyPressedEventHandler, BytesReceivedChangedEventHandler, DownloadStartingEventHandler, FaviconChangedEventHandler, GetFaviconCompletedHandler, PermissionRequestedEventHandler, SetPermissionStateCompletedHandler, StateChangedEventHandler, WebResourceRequestedEventHandler, Microsoft::Web::WebView2::Win32::{ICoreWebView2DownloadOperation, ICoreWebView2_4, ICoreWebView2_13, ICoreWebView2_15, ICoreWebView2Profile4, COREWEBVIEW2_FAVICON_IMAGE_FORMAT_PNG, COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON, COREWEBVIEW2_DOWNLOAD_STATE, COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED, COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED, COREWEBVIEW2_KEY_EVENT_KIND, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN, COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN, COREWEBVIEW2_WEB_RESOURCE_CONTEXT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_SCRIPT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_IMAGE, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_STYLESHEET, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FONT, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_MEDIA, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_XML_HTTP_REQUEST, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_FETCH, COREWEBVIEW2_PERMISSION_KIND, COREWEBVIEW2_PERMISSION_KIND_MICROPHONE, COREWEBVIEW2_PERMISSION_KIND_CAMERA, COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION, COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS, COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ, COREWEBVIEW2_PERMISSION_KIND_LOCAL_FONTS, COREWEBVIEW2_PERMISSION_KIND_OTHER_SENSORS, COREWEBVIEW2_PERMISSION_KIND_MIDI_SYSTEM_EXCLUSIVE_MESSAGES, COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS, COREWEBVIEW2_PERMISSION_STATE_ALLOW, COREWEBVIEW2_PERMISSION_STATE_DENY, COREWEBVIEW2_PERMISSION_STATE_DEFAULT}};
#[cfg(windows)]
use windows::core::{w, Interface, PCWSTR, PWSTR};
#[cfg(windows)]
use webview2_com::{AddScriptToExecuteOnDocumentCreatedCompletedHandler, FrameCreatedEventHandler, Microsoft::Web::WebView2::Win32::ICoreWebView2Frame2};
#[cfg(windows)]
use webview2_com::{ClearBrowsingDataCompletedHandler, ProfileAddBrowserExtensionCompletedHandler, ProfileGetBrowserExtensionsCompletedHandler, BrowserExtensionEnableCompletedHandler, BrowserExtensionRemoveCompletedHandler, IsDocumentPlayingAudioChangedEventHandler, TrySuspendCompletedHandler, Microsoft::Web::WebView2::Win32::{ICoreWebView2BrowserExtension, ICoreWebView2Profile2, ICoreWebView2Profile3, ICoreWebView2Profile7, COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, ICoreWebView2_3, ICoreWebView2_8, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BASIC, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED, COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT}};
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
// Background tabs and when they were hidden. Drives tab sleeping without polling.
static HIDDEN_AT: LazyLock<Mutex<HashMap<u64, Instant>>> = LazyLock::new(|| Mutex::new(HashMap::new()));
static SUSPEND_WAKE: OnceLock<std::sync::mpsc::Sender<()>> = OnceLock::new();
const COMPACT_SIDEBAR_WIDTH: f64 = 56.0;
#[cfg(windows)]
thread_local! { static DOWNLOAD_OPERATIONS: RefCell<HashMap<u64, ICoreWebView2DownloadOperation>> = RefCell::new(HashMap::new()); }
// Per-tab volume state lives on the main thread with the WebView2 objects it refers to.
#[cfg(windows)]
thread_local! {
    static VOLUME_SCRIPT_IDS: RefCell<HashMap<u64, String>> = RefCell::new(HashMap::new());
    static TAB_FRAMES: RefCell<HashMap<u64, Vec<ICoreWebView2Frame2>>> = RefCell::new(HashMap::new());
}

/// WebView2 offers mute but no volume, so a tab's level is applied inside its pages.
/// The script gets no capabilities: it scales media elements and Web Audio output by
/// `__F__` while pages still read and set their own volume as usual. `__F__` is the
/// only substitution; the page cannot reach JBrowser through it.
const VOLUME_JS: &str = r#"(() => {
  const level = __F__;
  const key = Symbol.for('jbrowser.tabVolume');
  if (typeof window[key] === 'function') { window[key](level); return; }
  const media = HTMLMediaElement.prototype;
  const volume = Object.getOwnPropertyDescriptor(media, 'volume');
  if (!volume || !volume.get || !volume.set) return;
  let factor = level;
  const wanted = new WeakMap();
  const elements = new Set();
  const contexts = new Set();
  const gains = new WeakMap();
  const track = el => { if (!wanted.has(el)) { wanted.set(el, volume.get.call(el)); elements.add(new WeakRef(el)); } };
  const apply = el => { track(el); try { volume.set.call(el, Math.min(1, Math.max(0, wanted.get(el) * factor))); } catch {} };
  Object.defineProperty(media, 'volume', {
    configurable: true, enumerable: volume.enumerable,
    get() { return wanted.has(this) ? wanted.get(this) : volume.get.call(this); },
    set(value) { volume.set.call(this, value); track(this); wanted.set(this, Number(value)); apply(this); }
  });
  const play = media.play;
  media.play = function (...args) { apply(this); return play.apply(this, args); };
  for (const type of ['loadstart', 'play']) addEventListener(type, e => { if (e.target instanceof HTMLMediaElement) apply(e.target); }, true);
  const live = () => { try { document.querySelectorAll('audio, video').forEach(apply); } catch {} };
  live();
  const connect = AudioNode.prototype.connect;
  const disconnect = AudioNode.prototype.disconnect;
  const createGain = BaseAudioContext.prototype.createGain;
  const gainFor = ctx => {
    if (typeof OfflineAudioContext === 'function' && ctx instanceof OfflineAudioContext) return null;
    let gain = gains.get(ctx);
    if (!gain) { gain = createGain.call(ctx); gain.gain.value = factor; connect.call(gain, ctx.destination); gains.set(ctx, gain); contexts.add(new WeakRef(ctx)); }
    return gain;
  };
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const gain = gainFor(target.context);
      if (gain && gain !== this) { connect.call(this, gain, ...rest); return target; }
    }
    return connect.call(this, target, ...rest);
  };
  AudioNode.prototype.disconnect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode && gains.has(target.context) && gains.get(target.context) !== this) return disconnect.call(this, gains.get(target.context), ...rest);
    return disconnect.call(this, target, ...rest);
  };
  Object.defineProperty(window, key, { value: next => {
    factor = next;
    for (const ref of elements) { const el = ref.deref(); if (el) apply(el); else elements.delete(ref); }
    live();
    for (const ref of contexts) { const ctx = ref.deref(); const gain = ctx && gains.get(ctx); if (gain) gain.gain.value = factor; else contexts.delete(ref); }
  } });
})();"#;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Tab { id: u64, url: String, title: String, pinned: bool, private: bool, loading: bool, #[serde(default = "default_zoom")] zoom: f64, #[serde(default)] favicon: String, #[serde(default)] muted: bool, #[serde(default)] audible: bool, #[serde(default)] workspace: u32, #[serde(default)] suspended: bool, #[serde(default = "full_volume")] volume: u8 }

fn default_zoom() -> f64 { 1.0 }
fn full_volume() -> u8 { 100 }

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Workspace { id: u32, name: String, color: String, #[serde(skip)] last_tab: Option<u64> }

fn default_workspaces() -> Vec<Workspace> { vec![Workspace { id: 0, name: "Personal".into(), color: "#637db0".into(), last_tab: None }] }

fn valid_hex(value: &str) -> bool { value.len() == 7 && value.starts_with('#') && value[1..].chars().all(|c| c.is_ascii_hexdigit()) }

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
    compact_sidebar: bool,
    page_inset: u8,
    suspend_minutes: u16,
    tracking_prevention: String,
    show_full_url: bool,
}

fn default_shortcuts() -> HashMap<String, String> {
    [("new-tab","ctrl+t"),("close-tab","ctrl+w"),("restore-tab","ctrl+shift+t"),("private-tab","ctrl+shift+n"),("next-tab","ctrl+tab"),("previous-tab","ctrl+shift+tab"),("address","ctrl+l"),("palette","ctrl+k"),("find","ctrl+f"),("downloads","ctrl+j"),("history","ctrl+h"),("bookmark","ctrl+d"),("reload","ctrl+r"),("bookmarks","ctrl+b"),("fullscreen","f11"),("back","alt+left"),("forward","alt+right"),("zoom-in","ctrl+equal"),("zoom-out","ctrl+minus"),("zoom-reset","ctrl+0"),("settings","ctrl+comma"),("split-view","ctrl+shift+s"),("toggle-sidebar","ctrl+shift+e"),("mute-tab","ctrl+shift+m"),("next-workspace","ctrl+alt+right"),("previous-workspace","ctrl+alt+left")].into_iter().map(|(action,key)| (action.into(), key.into())).collect()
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
            toolbar_buttons: vec!["back", "forward", "reload", "star", "downloads", "home", "menu"].into_iter().map(str::to_owned).collect(), toolbar_hidden: vec![], toolbar_zones: [("back", "start"), ("forward", "start"), ("reload", "start"), ("star", "end"), ("downloads", "end"), ("home", "end"), ("menu", "end")].into_iter().map(|(k,v)| (k.to_owned(), v.to_owned())).collect(), custom_css: String::new(), shortcuts: default_shortcuts(),
            compact_sidebar: false, page_inset: 0, suspend_minutes: 30, tracking_prevention: "balanced".into(), show_full_url: false }
    }
}

/// Older preference files lack newer shortcuts. Add each missing default unless its chord is already taken.
fn normalize_preferences(p: &mut BrowserPreferences) {
    for (action, key) in default_shortcuts() {
        if !p.shortcuts.contains_key(&action) && !p.shortcuts.values().any(|v| *v == key) { p.shortcuts.insert(action, key); }
    }
}

fn normalize_data(data: &mut BrowserData) {
    normalize_preferences(&mut data.preferences);
    data.workspaces.retain(|w| !w.name.trim().is_empty() && valid_hex(&w.color));
    if data.workspaces.is_empty() { data.workspaces = default_workspaces(); }
    if !data.workspaces.iter().any(|w| w.id == data.active_workspace) { data.active_workspace = data.workspaces[0].id; }
    let first = data.workspaces[0].id;
    let ids: Vec<u32> = data.workspaces.iter().map(|w| w.id).collect();
    for tab in &mut data.tabs { if !ids.contains(&tab.workspace) { tab.workspace = first; } }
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
    if !["liquid", "frosted", "native", "minimal"].contains(&p.material.as_str()) || colors.iter().any(|color| !valid_color(color)) || p.transparency > 75 || p.blur > 36 || p.reflection > 100 || p.border_opacity > 100 || p.shadow_intensity > 100 || p.corner_radius > 20 || !(30..=54).contains(&p.toolbar_height) || !(24..=40).contains(&p.tab_height) || !(90..=260).contains(&p.tab_width) || !["Segoe UI Variable", "Segoe UI", "Arial", "Calibri", "Verdana", "Georgia"].contains(&p.font_family.as_str()) || !(11..=17).contains(&p.font_size) || !(14..=22).contains(&p.icon_size) || !(50..=200).contains(&p.animation_speed) || !(320..=900).contains(&p.address_width) || !(24..=40).contains(&p.address_height) || p.toolbar_buttons.len() != toolbar_ids.len() || toolbar_ids.iter().any(|id| !p.toolbar_buttons.contains(&id.to_string())) || p.toolbar_hidden.iter().any(|id| !toolbar_ids.contains(&id.as_str())) || p.toolbar_zones.iter().any(|(id, zone)| !toolbar_ids.contains(&id.as_str()) || !["start", "end"].contains(&zone.as_str())) || p.custom_css.len() > 16_000 || p.custom_css.to_ascii_lowercase().contains("@import") || p.custom_css.to_ascii_lowercase().contains("url(") || p.shortcuts.len() > defaults.len() || p.page_inset > 16 || p.suspend_minutes > 240 || !["off", "basic", "balanced", "strict"].contains(&p.tracking_prevention.as_str()) || p.shortcuts.iter().any(|(action, key)| !defaults.contains_key(action) || !valid_shortcut(key)) || shortcut_values.windows(2).any(|pair| pair[0] == pair[1]) {
        return Err("Invalid appearance preferences".into());
    }
    Ok(())
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BrowserData { tabs: Vec<Tab>, active: Option<u64>, next_id: u64, bookmarks: Vec<Bookmark>, history: Vec<Bookmark>, #[serde(default)] recently_closed: Vec<ClosedTab>, theme: String, #[serde(default)] preferences: BrowserPreferences, #[serde(default)] blocked_requests: u64, #[serde(default)] permissions: HashMap<String, HashMap<String, String>>, #[serde(default = "default_workspaces")] workspaces: Vec<Workspace>, #[serde(default)] active_workspace: u32, #[serde(default)] split: Option<[u64; 2]> }

impl Default for BrowserData {
    fn default() -> Self { Self { tabs: vec![], active: None, next_id: 1, bookmarks: vec![], history: vec![], recently_closed: vec![], theme: "system".into(), preferences: BrowserPreferences::default(), blocked_requests: 0, permissions: HashMap::new(), workspaces: default_workspaces(), active_workspace: 0, split: None } }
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

fn allowed_blob(url: &Url) -> bool {
    url.scheme() == "blob" && Url::parse(url.path()).is_ok_and(|inner| allowed_external(&inner))
}

fn allowed_home_blob(url: &Url) -> bool {
    url.scheme() == "blob" && Url::parse(url.path()).is_ok_and(|inner| matches!(inner.scheme(), "http" | "https") && inner.host_str() == Some("tauri.localhost"))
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
                    if status == COREWEBVIEW2_DOWNLOAD_STATE_INTERRUPTED {
                        let mut reason = COREWEBVIEW2_DOWNLOAD_INTERRUPT_REASON::default();
                        match unsafe { operation.InterruptReason(&mut reason) } {
                            Ok(()) => eprintln!("Download {id} interrupted: {reason:?}"),
                            Err(error) => eprintln!("Download {id} interrupted; could not read reason: {error}"),
                        }
                    }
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
    app.state::<State>().0.lock().ok().map(|d| if d.preferences.layout == "vertical" { if d.preferences.compact_sidebar { COMPACT_SIDEBAR_WIDTH } else { d.preferences.sidebar_width as f64 } } else { 0.0 }).unwrap_or(0.0)
}

/// The split pair is shown only while one of its tabs is active.
fn visible_split(data: &BrowserData) -> Option<[u64; 2]> {
    data.split.filter(|pair| data.active.is_some_and(|a| pair.contains(&a)) && pair.iter().all(|id| data.tabs.iter().any(|t| t.id == *id)))
}

fn layout_views(app: &tauri::AppHandle, window: &Window) -> Result<(), String> {
    let size = window.inner_size().map_err(|e| e.to_string())?.to_logical::<f64>(window.scale_factor().map_err(|e| e.to_string())?);
    let sidebar = sidebar_width(app);
    let top = chrome_height(app);
    let mode = PANEL_MODE.load(Ordering::Relaxed);
    let rail = panel_rail_width(size.width, sidebar);
    let fullscreen = FULLSCREEN.load(Ordering::Relaxed);
    let (inset, split) = app.state::<State>().0.lock().ok().map(|d| (if fullscreen { 0.0 } else { d.preferences.page_inset as f64 }, visible_split(&d))).unwrap_or((0.0, None));
    if let Some(chrome) = app.get_webview("chrome") {
        chrome.set_size(LogicalSize::new(size.width, if mode != 0 || sidebar > 0.0 || inset > 0.0 { size.height } else { top.max(1.0) })).map_err(|e| e.to_string())?;
    }
    let (x, y) = (sidebar + inset, top);
    let width = (size.width - x - rail - inset).max(1.0);
    let height = (size.height - y - inset).max(1.0);
    let gap = inset.max(6.0);
    let half = ((width - gap) / 2.0).floor().max(1.0);
    for view in window.webviews() {
        let Some(id) = view.label().strip_prefix("tab-").and_then(|v| v.parse::<u64>().ok()) else { continue };
        let (px, pw) = match split {
            Some([left, _]) if left == id => (x, half),
            Some([_, right]) if right == id => (x + half + gap, (width - half - gap).max(1.0)),
            _ => (x, width),
        };
        view.set_position(LogicalPosition::new(px, y)).map_err(|e| e.to_string())?;
        view.set_size(LogicalSize::new(pw, height)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Shows the active tab (and its split partner) and hides the rest. Hidden tabs are
/// remembered so the sleeper can suspend them after the configured delay.
fn sync_views(app: &tauri::AppHandle) {
    let page_covered = PANEL_MODE.load(Ordering::Relaxed) == 2;
    let now = Instant::now();
    let mut woke = false;
    {
        let state = app.state::<State>();
        let Ok(mut data) = state.0.lock() else { return };
        let pair = visible_split(&data);
        let active = data.active;
        let Ok(mut hidden) = HIDDEN_AT.lock() else { return };
        for tab in data.tabs.iter_mut() {
            let foreground = Some(tab.id) == active || pair.is_some_and(|p| p.contains(&tab.id));
            let Some(view) = app.get_webview(&view_label(tab.id)) else { continue };
            if foreground {
                hidden.remove(&tab.id);
                tab.suspended = false;
                let _ = if page_covered { view.hide() } else { view.show() };
            } else if !hidden.contains_key(&tab.id) {
                let _ = view.hide();
                hidden.insert(tab.id, now);
                woke = true;
            }
        }
    }
    if woke { if let Some(tx) = SUSPEND_WAKE.get() { let _ = tx.send(()); } }
}

/// One sleeping thread suspends background tabs once they pass the idle delay.
fn start_tab_sleeper(app: tauri::AppHandle) {
    let (tx, rx) = std::sync::mpsc::channel::<()>();
    if SUSPEND_WAKE.set(tx).is_err() { return; }
    std::thread::spawn(move || loop {
        let now = Instant::now();
        let mut due = vec![];
        let mut next: Option<Instant> = None;
        if let Ok(data) = app.state::<State>().0.lock() {
            let minutes = data.preferences.suspend_minutes as u64;
            if minutes > 0 {
                if let Ok(hidden) = HIDDEN_AT.lock() {
                    for (id, since) in hidden.iter() {
                        let Some(tab) = data.tabs.iter().find(|t| t.id == *id) else { continue };
                        if tab.suspended || tab.audible || tab.url == HOME { continue; }
                        let deadline = *since + Duration::from_secs(minutes * 60);
                        if deadline <= now { due.push(*id); } else { next = Some(next.map_or(deadline, |n| n.min(deadline))); }
                    }
                }
            }
        }
        #[cfg(windows)]
        for id in due { suspend_tab(&app, id); }
        let wait = match next { Some(at) => rx.recv_timeout(at.saturating_duration_since(Instant::now())).map(|_| ()).or_else(|e| if matches!(e, std::sync::mpsc::RecvTimeoutError::Timeout) { Ok(()) } else { Err(()) }), None => rx.recv().map_err(|_| ()) };
        if wait.is_err() { break; }
    });
}

#[cfg(windows)]
fn suspend_tab(app: &tauri::AppHandle, id: u64) {
    let Some(view) = app.get_webview(&view_label(id)) else { return };
    let app = app.clone();
    let _ = view.with_webview(move |platform| {
        let result = (|| -> windows::core::Result<()> {
            let core = unsafe { platform.controller().CoreWebView2()? }.cast::<ICoreWebView2_3>()?;
            let app = app.clone();
            let handler = TrySuspendCompletedHandler::create(Box::new(move |result, suspended| {
                if result.is_ok() && suspended {
                    if let Ok(mut data) = app.state::<State>().0.lock() {
                        if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.suspended = true; }
                    }
                    publish(&app);
                }
                Ok(())
            }));
            unsafe { core.TrySuspend(&handler) }
        })();
        if let Err(error) = result { eprintln!("Could not suspend tab {id}: {error}"); }
    });
}

#[cfg(windows)]
fn install_audio(view: &tauri::Webview, app: &tauri::AppHandle, id: u64) -> Result<(), String> {
    let app = app.clone();
    view.with_webview(move |platform| {
        let result = (|| -> windows::core::Result<()> {
            let core = unsafe { platform.controller().CoreWebView2()? }.cast::<ICoreWebView2_8>()?;
            let app = app.clone();
            let handler = IsDocumentPlayingAudioChangedEventHandler::create(Box::new(move |sender, _| {
                let Some(sender) = sender else { return Ok(()) };
                let sender = sender.cast::<ICoreWebView2_8>()?;
                let mut playing = windows::core::BOOL::default();
                unsafe { sender.IsDocumentPlayingAudio(&mut playing)?; }
                if let Ok(mut data) = app.state::<State>().0.lock() {
                    if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.audible = playing.as_bool(); }
                }
                publish(&app);
                Ok(())
            }));
            let mut token = 0;
            unsafe { core.add_IsDocumentPlayingAudioChanged(&handler, &mut token)?; }
            // Remember child frames so a volume change also reaches embedded players.
            let frames = FrameCreatedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let frame = unsafe { args.Frame()? }.cast::<ICoreWebView2Frame2>()?;
                TAB_FRAMES.with(|map| {
                    let mut map = map.borrow_mut();
                    let list = map.entry(id).or_default();
                    list.retain(|f| { let mut gone = windows::core::BOOL::default(); unsafe { f.IsDestroyed(&mut gone) }.is_ok() && !gone.as_bool() });
                    list.push(frame);
                });
                Ok(())
            }));
            let mut frame_token = 0;
            unsafe { core.cast::<ICoreWebView2_4>()?.add_FrameCreated(&frames, &mut frame_token) }
        })();
        if let Err(error) = result { eprintln!("Could not watch tab audio: {error}"); }
    }).map_err(|e| e.to_string())
}

/// Sets a tab's volume (0-100) for the current page, its frames and later documents.
#[cfg(windows)]
fn apply_volume(view: &tauri::Webview, id: u64, volume: u8) -> Result<(), String> {
    let script = VOLUME_JS.replace("__F__", &format!("{:.2}", f64::from(volume.min(100)) / 100.0));
    view.with_webview(move |platform| {
        let result = (|| -> windows::core::Result<()> {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let wide: Vec<u16> = script.encode_utf16().chain(std::iter::once(0)).collect();
            let registered = core.clone();
            // Each completion replaces the previously registered script, so rapid
            // scrolling leaves exactly one (the latest) for future documents.
            let handler = AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(move |result, script_id| {
                if result.is_ok() {
                    let previous = VOLUME_SCRIPT_IDS.with(|ids| ids.borrow_mut().insert(id, script_id));
                    if let Some(previous) = previous {
                        let old: Vec<u16> = previous.encode_utf16().chain(std::iter::once(0)).collect();
                        unsafe { let _ = registered.RemoveScriptToExecuteOnDocumentCreated(PCWSTR(old.as_ptr())); }
                    }
                }
                Ok(())
            }));
            unsafe { core.AddScriptToExecuteOnDocumentCreated(PCWSTR(wide.as_ptr()), &handler)?; }
            unsafe { core.ExecuteScript(PCWSTR(wide.as_ptr()), None)?; }
            TAB_FRAMES.with(|map| {
                if let Some(list) = map.borrow_mut().get_mut(&id) {
                    list.retain(|f| { let mut gone = windows::core::BOOL::default(); unsafe { f.IsDestroyed(&mut gone) }.is_ok() && !gone.as_bool() });
                    for frame in list.iter() { unsafe { let _ = frame.ExecuteScript(PCWSTR(wide.as_ptr()), None); } }
                }
            });
            Ok(())
        })();
        if let Err(error) = result { eprintln!("Could not change tab volume: {error}"); }
    }).map_err(|e| e.to_string())
}

#[cfg(windows)]
fn apply_tracking_prevention(view: &tauri::Webview, level: &str) {
    let level = match level { "off" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_NONE, "basic" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BASIC, "strict" => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_STRICT, _ => COREWEBVIEW2_TRACKING_PREVENTION_LEVEL_BALANCED };
    let _ = view.with_webview(move |platform| {
        let result = (|| -> windows::core::Result<()> {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let profile: ICoreWebView2Profile3 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
            unsafe { profile.SetPreferredTrackingPreventionLevel(level) }
        })();
        if let Err(error) = result { eprintln!("Could not set tracking prevention: {error}"); }
    });
}

fn open_tab(app: &tauri::AppHandle, window: &Window, address: String, private: bool, select: bool) -> Result<u64, String> {
    let is_home = address == HOME;
    let (id, old_active) = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let id = data.next_id;
        data.next_id += 1;
        let old = data.active;
        let workspace = data.active_workspace;
        data.tabs.push(Tab { id, url: address.clone(), title: if is_home { "JammyOS".into() } else { address.clone() }, pinned: false, private, loading: !is_home, zoom: 1.0, favicon: String::new(), muted: false, audible: false, workspace, suspended: false, volume: 100 });
        if select { data.active = Some(id); }
        (id, old)
    };
    let tracking = app.state::<State>().0.lock().map(|d| d.preferences.tracking_prevention.clone()).unwrap_or_else(|_| "balanced".into());
    let label = view_label(id);
    let app_nav = app.clone();
    let app_load = app.clone();
    let app_title = app.clone();
    let app_popup = app.clone();
    let window_popup = window.clone();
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
                return allowed_home_blob(url) || url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri" || (cfg!(debug_assertions) && url.host_str() == Some("127.0.0.1") && url.port() == Some(1420));
            }
            allowed_external(url) || allowed_blob(url) || (file_tab && allowed_file(url)) || url.as_str() == "about:blank"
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
    #[cfg(windows)]
    if !is_home { install_audio(&view, app, id)?; apply_tracking_prevention(&view, &tracking); }
    #[cfg(not(windows))]
    let _ = &tracking;
    if !is_home { view.navigate(Url::parse(&address).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?; }
    let _ = old_active;
    remember_workspace_tab(app);
    sync_views(app);
    let _ = layout_views(app, window);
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

/// Records the active tab as the one to return to in its workspace.
fn remember_workspace_tab(app: &tauri::AppHandle) {
    if let Ok(mut data) = app.state::<State>().0.lock() {
        let Some(active) = data.active else { return };
        let Some(tab) = data.tabs.iter().find(|t| t.id == active) else { return };
        if tab.pinned { return; }
        let workspace = tab.workspace;
        if let Some(w) = data.workspaces.iter_mut().find(|w| w.id == workspace) { w.last_tab = Some(active); }
    }
}

/// Makes sure the active tab belongs to the active workspace (or is pinned), opening JammyOS if the workspace is empty.
fn ensure_workspace_tab(app: &tauri::AppHandle) -> Result<(), String> {
    let needs_home = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let ws = data.active_workspace;
        let current_ok = data.active.and_then(|a| data.tabs.iter().find(|t| t.id == a)).is_some_and(|t| t.workspace == ws && !t.pinned);
        if current_ok { false } else {
            let remembered = data.workspaces.iter().find(|w| w.id == ws).and_then(|w| w.last_tab).filter(|id| data.tabs.iter().any(|t| t.id == *id && t.workspace == ws && !t.pinned));
            match remembered.or_else(|| data.tabs.iter().find(|t| t.workspace == ws && !t.pinned).map(|t| t.id)) {
                Some(id) => { data.active = Some(id); false }
                None => true,
            }
        }
    };
    if needs_home {
        let window = app.get_window("main").ok_or("Browser window unavailable")?;
        open_tab(app, &window, HOME.into(), false, true)?;
    }
    Ok(())
}

fn refresh_layout(app: &tauri::AppHandle) {
    sync_views(app);
    if let Some(window) = app.get_window("main") { let _ = layout_views(app, &window); }
    publish(app);
}

#[tauri::command]
fn activate_tab(view: tauri::Webview, app: tauri::AppHandle, id: u64) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let tab = data.tabs.iter().find(|t| t.id == id).ok_or("Tab not found")?;
        let (pinned, workspace) = (tab.pinned, tab.workspace);
        if !pinned { data.active_workspace = workspace; }
        data.active = Some(id);
    }
    remember_workspace_tab(&app);
    refresh_layout(&app);
    Ok(())
}

#[tauri::command]
async fn switch_workspace(view: tauri::Webview, app: tauri::AppHandle, id: u32) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if !data.workspaces.iter().any(|w| w.id == id) { return Err("Workspace not found".into()); }
        data.active_workspace = id;
    }
    ensure_workspace_tab(&app)?;
    refresh_layout(&app);
    Ok(())
}

fn valid_workspace_name(name: &str) -> Result<String, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 32 { return Err("Workspace names need 1 to 32 characters".into()); }
    Ok(name.to_owned())
}

#[tauri::command]
async fn create_workspace(view: tauri::Webview, app: tauri::AppHandle, name: String, color: String) -> Result<u32, String> {
    chrome_only(&view)?;
    let name = valid_workspace_name(&name)?;
    if !valid_hex(&color) { return Err("Invalid workspace colour".into()); }
    let id = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if data.workspaces.len() >= 12 { return Err("JBrowser supports up to 12 workspaces".into()); }
        let id = data.workspaces.iter().map(|w| w.id).max().unwrap_or(0) + 1;
        data.workspaces.push(Workspace { id, name, color, last_tab: None });
        data.active_workspace = id;
        id
    };
    ensure_workspace_tab(&app)?;
    refresh_layout(&app);
    Ok(id)
}

#[tauri::command]
fn update_workspace(view: tauri::Webview, app: tauri::AppHandle, id: u32, name: String, color: String) -> Result<(), String> {
    chrome_only(&view)?;
    let name = valid_workspace_name(&name)?;
    if !valid_hex(&color) { return Err("Invalid workspace colour".into()); }
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let workspace = data.workspaces.iter_mut().find(|w| w.id == id).ok_or("Workspace not found")?;
        workspace.name = name;
        workspace.color = color;
    }
    publish(&app);
    Ok(())
}

/// Deleting a workspace never closes tabs: they move to the first remaining workspace.
#[tauri::command]
async fn delete_workspace(view: tauri::Webview, app: tauri::AppHandle, id: u32) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if data.workspaces.len() <= 1 { return Err("Keep at least one workspace".into()); }
        data.workspaces.retain(|w| w.id != id);
        let fallback = data.workspaces[0].id;
        for tab in data.tabs.iter_mut().filter(|t| t.workspace == id) { tab.workspace = fallback; }
        if data.active_workspace == id { data.active_workspace = fallback; }
    }
    ensure_workspace_tab(&app)?;
    refresh_layout(&app);
    Ok(())
}

#[tauri::command]
async fn move_tab_to_workspace(view: tauri::Webview, app: tauri::AppHandle, id: u64, workspace: u32) -> Result<(), String> {
    chrome_only(&view)?;
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        if !data.workspaces.iter().any(|w| w.id == workspace) { return Err("Workspace not found".into()); }
        let tab = data.tabs.iter_mut().find(|t| t.id == id).ok_or("Tab not found")?;
        tab.workspace = workspace;
        if data.split.is_some_and(|p| p.contains(&id)) { data.split = None; }
    }
    ensure_workspace_tab(&app)?;
    refresh_layout(&app);
    Ok(())
}

/// Shows the active tab beside another tab, or leaves split view when it is already showing.
#[tauri::command]
async fn toggle_split(view: tauri::Webview, app: tauri::AppHandle, partner: Option<u64>) -> Result<(), String> {
    chrome_only(&view)?;
    let open_partner = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let active = data.active.ok_or("No active tab")?;
        if visible_split(&data).is_some() && partner.is_none() { data.split = None; None }
        else {
            let ws = data.active_workspace;
            let candidates: Vec<u64> = data.tabs.iter().filter(|t| t.id != active && (t.workspace == ws || t.pinned)).map(|t| t.id).collect();
            let chosen = partner.filter(|p| *p != active && data.tabs.iter().any(|t| t.id == *p))
                .or_else(|| { let at = data.tabs.iter().position(|t| t.id == active).unwrap_or(0); data.tabs.iter().skip(at + 1).map(|t| t.id).find(|id| candidates.contains(id)).or_else(|| candidates.last().copied()) });
            match chosen { Some(other) => { data.split = Some([active, other]); None } None => Some(active) }
        }
    };
    if let Some(left) = open_partner {
        let window = app.get_window("main").ok_or("Browser window unavailable")?;
        let right = open_tab(&app, &window, HOME.into(), false, true)?;
        if let Ok(mut data) = app.state::<State>().0.lock() { data.split = Some([left, right]); }
    }
    refresh_layout(&app);
    Ok(())
}

#[tauri::command]
fn set_tab_muted(view: tauri::Webview, app: tauri::AppHandle, id: u64, muted: bool) -> Result<(), String> {
    chrome_only(&view)?;
    let tab = app.get_webview(&view_label(id)).ok_or("Tab not found")?;
    #[cfg(windows)]
    tab.with_webview(move |platform| {
        let result = (|| -> windows::core::Result<()> { unsafe { platform.controller().CoreWebView2()?.cast::<ICoreWebView2_8>()?.SetIsMuted(muted) } })();
        if let Err(error) = result { eprintln!("Could not change tab mute: {error}"); }
    }).map_err(|e| e.to_string())?;
    #[cfg(not(windows))]
    let _ = tab;
    if let Ok(mut data) = app.state::<State>().0.lock() { if let Some(tab) = data.tabs.iter_mut().find(|t| t.id == id) { tab.muted = muted; } }
    publish(&app);
    Ok(())
}

#[tauri::command]
fn set_tab_volume(view: tauri::Webview, app: tauri::AppHandle, id: u64, volume: u8) -> Result<(), String> {
    chrome_only(&view)?;
    let volume = volume.min(100);
    {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let tab = data.tabs.iter_mut().find(|t| t.id == id).ok_or("Tab not found")?;
        if tab.url == HOME { return Err("JammyOS tabs have no volume control".into()); }
        tab.volume = volume;
    }
    let tab = app.get_webview(&view_label(id)).ok_or("Tab not found")?;
    #[cfg(windows)]
    apply_volume(&tab, id, volume)?;
    #[cfg(not(windows))]
    let _ = tab;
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
        if data.split.is_some_and(|p| p.contains(&id)) {
            let partner = data.split.and_then(|p| p.into_iter().find(|t| *t != id));
            data.split = None;
            if data.active == Some(id) { if let Some(p) = partner { data.active = Some(p); } }
        }
        if data.active == Some(id) {
            let ws = data.active_workspace;
            let in_workspace = |t: &Tab| t.workspace == ws && !t.pinned;
            let at = position.min(data.tabs.len());
            let next_active = data.tabs[..at].iter().rev().find(|t| in_workspace(t))
                .or_else(|| data.tabs[at..].iter().find(|t| in_workspace(t)))
                .map(|t| t.id);
            data.active = next_active;
        }
        data.active
    };
    if let Ok(mut hidden) = HIDDEN_AT.lock() { hidden.remove(&id); }
    #[cfg(windows)]
    let _ = app.run_on_main_thread(move || {
        VOLUME_SCRIPT_IDS.with(|ids| ids.borrow_mut().remove(&id));
        TAB_FRAMES.with(|frames| frames.borrow_mut().remove(&id));
    });
    if let Some(v) = app.get_webview(&view_label(id)) { let _ = v.close(); }
    if next.is_none() { if let Some(window) = app.get_window("main") { open_tab(&app, &window, HOME.into(), false, true)?; } }
    remember_workspace_tab(&app);
    refresh_layout(&app);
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
        "menu" | "tab-menu" => 1,
        "downloads" => 3,
        "palette" | "settings" | "bookmarks" | "history" | "find" | "site-info" | "workspaces" => 2,
        _ => return Err("Invalid panel mode".into()),
    };
    PANEL_MODE.store(mode, Ordering::Relaxed);
    // Compact menu and downloads panels reserve a right rail. Full-page panels
    // hide the active page behind trusted chrome.
    layout_views(&app, &window)?;
    sync_views(&app);
    // Panels are typed into: move keyboard focus off the page WebView onto browser chrome.
    if mode != 0 { if let Some(chrome) = app.get_webview("chrome") { let _ = chrome.set_focus(); } }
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

/// Writes JBrowser's per-user browser registration for the running executable.
/// It never touches UserChoice: Windows asks the user to confirm the default.
#[cfg(windows)]
fn register_browser() -> Result<(), String> {
    use windows::Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};
    use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
    let exe = std::env::current_exe().map_err(|e| e.to_string())?.to_string_lossy().into_owned();
    let dir = std::path::Path::new(&exe).parent().map(|p| p.to_string_lossy().into_owned()).unwrap_or_default();
    let open = format!("\"{exe}\" \"%1\"");
    let icon = format!("{exe},0");
    let about = "A personal browser built around JammyOS".to_owned();
    let caps = r"Software\Clients\StartMenuInternet\JBrowser\Capabilities";
    let mut entries: Vec<(String, &str, String)> = vec![];
    for (progid, title) in [("JBrowser.URL", "JBrowser web address"), ("JBrowser.HTML", "JBrowser HTML document")] {
        let base = format!(r"Software\Classes\{progid}");
        entries.push((base.clone(), "", title.into()));
        entries.push((base.clone(), "AppUserModelId", "com.jammy.jbrowser".into()));
        entries.push((format!(r"{base}\DefaultIcon"), "", icon.clone()));
        entries.push((format!(r"{base}\shell\open\command"), "", open.clone()));
        entries.push((format!(r"{base}\Application"), "ApplicationName", "JBrowser".into()));
        entries.push((format!(r"{base}\Application"), "ApplicationDescription", about.clone()));
        entries.push((format!(r"{base}\Application"), "ApplicationIcon", icon.clone()));
    }
    entries.push((r"Software\Classes\JBrowser.URL".into(), "URL Protocol", String::new()));
    let fixed: Vec<(&str, &str, String)> = vec![
        (r"Software\Classes\Applications\jbrowser.exe\shell\open\command", "", open.clone()),
        (r"Software\Classes\Applications\jbrowser.exe\SupportedTypes", ".html", String::new()),
        (r"Software\Classes\Applications\jbrowser.exe\SupportedTypes", ".htm", String::new()),
        (r"Software\Microsoft\Windows\CurrentVersion\App Paths\jbrowser.exe", "", exe.clone()),
        (r"Software\Microsoft\Windows\CurrentVersion\App Paths\jbrowser.exe", "Path", dir),
        (r"Software\Clients\StartMenuInternet\JBrowser", "", "JBrowser".into()),
        (r"Software\Clients\StartMenuInternet\JBrowser\DefaultIcon", "", icon.clone()),
        (r"Software\Clients\StartMenuInternet\JBrowser\shell\open\command", "", format!("\"{exe}\"")),
        (caps, "ApplicationName", "JBrowser".into()),
        (caps, "ApplicationDescription", about),
        (caps, "ApplicationIcon", icon),
        (r"Software\Clients\StartMenuInternet\JBrowser\Capabilities\URLAssociations", "http", "JBrowser.URL".into()),
        (r"Software\Clients\StartMenuInternet\JBrowser\Capabilities\URLAssociations", "https", "JBrowser.URL".into()),
        (r"Software\Clients\StartMenuInternet\JBrowser\Capabilities\FileAssociations", ".html", "JBrowser.HTML".into()),
        (r"Software\Clients\StartMenuInternet\JBrowser\Capabilities\FileAssociations", ".htm", "JBrowser.HTML".into()),
        (r"Software\Clients\StartMenuInternet\JBrowser\Capabilities\StartMenu", "StartMenuInternet", "JBrowser".into()),
        (r"Software\RegisteredApplications", "JBrowser", caps.into()),
        (r"Software\Classes\http\OpenWithProgids", "JBrowser.URL", String::new()),
        (r"Software\Classes\https\OpenWithProgids", "JBrowser.URL", String::new()),
        (r"Software\Classes\.html\OpenWithProgids", "JBrowser.HTML", String::new()),
        (r"Software\Classes\.htm\OpenWithProgids", "JBrowser.HTML", String::new()),
    ];
    entries.extend(fixed.into_iter().map(|(k, n, v)| (k.to_owned(), n, v)));
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    for (key, name, value) in entries {
        let (key_w, name_w, value_w) = (wide(&key), wide(name), wide(&value));
        let name_ptr = if name.is_empty() { PCWSTR::null() } else { PCWSTR::from_raw(name_w.as_ptr()) };
        let status = unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, PCWSTR::from_raw(key_w.as_ptr()), name_ptr, REG_SZ.0, Some(value_w.as_ptr().cast()), (value_w.len() * 2) as u32) };
        if status.is_err() { return Err(format!("Could not write browser registration ({key}): {status:?}")); }
    }
    unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None); }
    Ok(())
}

#[cfg(windows)]
fn read_user_string(key: &str, name: &str) -> Option<String> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_SZ};
    let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (key_w, name_w) = (wide(key), wide(name));
    let mut buffer = vec![0u16; 512];
    let mut size = (buffer.len() * 2) as u32;
    let status = unsafe { RegGetValueW(HKEY_CURRENT_USER, PCWSTR::from_raw(key_w.as_ptr()), PCWSTR::from_raw(name_w.as_ptr()), RRF_RT_REG_SZ, None, Some(buffer.as_mut_ptr().cast()), Some(&mut size)) };
    if status.is_err() { return None; }
    let len = (size as usize / 2).saturating_sub(1).min(buffer.len());
    Some(String::from_utf16_lossy(&buffer[..len]))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DefaultBrowserStatus { registered: bool, current_executable: bool, is_default: bool }

#[tauri::command]
fn default_browser_status(view: tauri::Webview) -> Result<DefaultBrowserStatus, String> {
    chrome_only(&view)?;
    #[cfg(windows)]
    {
        let registered = read_user_string(r"Software\RegisteredApplications", "JBrowser").is_some();
        let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_lowercase()).unwrap_or_default();
        let current_executable = read_user_string(r"Software\Classes\JBrowser.URL\shell\open\command", "").is_some_and(|cmd| cmd.to_lowercase().contains(&exe));
        let is_default = read_user_string(r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice", "ProgId").is_some_and(|id| id == "JBrowser.URL");
        return Ok(DefaultBrowserStatus { registered, current_executable, is_default });
    }
    #[allow(unreachable_code)]
    Ok(DefaultBrowserStatus { registered: false, current_executable: false, is_default: false })
}

#[tauri::command]
fn make_default_browser(view: tauri::Webview) -> Result<(), String> {
    chrome_only(&view)?;
    #[cfg(windows)]
    register_browser()?;
    open_default_apps(view)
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
    let (relayout, tracking, sleep_changed) = {
        let state = app.state::<State>();
        let mut data = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let old = &data.preferences;
        let changed = old.layout != preferences.layout || old.sidebar_width != preferences.sidebar_width || old.show_address != preferences.show_address || old.toolbar_height != preferences.toolbar_height || old.compact_sidebar != preferences.compact_sidebar || old.page_inset != preferences.page_inset;
        let tracking = (old.tracking_prevention != preferences.tracking_prevention).then(|| preferences.tracking_prevention.clone());
        let sleep_changed = old.suspend_minutes != preferences.suspend_minutes;
        data.preferences = preferences;
        (changed, tracking, sleep_changed)
    };
    if relayout { if let Some(window) = app.get_window("main") { layout_views(&app, &window)?; } }
    #[cfg(windows)]
    if let Some(level) = tracking {
        // Tracking prevention is per profile; one normal and one private view is enough, but applying to each is cheap.
        for view in app.webviews().into_values().filter(|v| v.label().starts_with("tab-")) { apply_tracking_prevention(&view, &level); }
    }
    #[cfg(not(windows))]
    let _ = tracking;
    if sleep_changed { if let Some(tx) = SUSPEND_WAKE.get() { let _ = tx.send(()); } }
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
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstalledExtension { id: String, name: String, enabled: bool }

#[cfg(windows)]
fn installed_extension(extension: &ICoreWebView2BrowserExtension) -> Result<InstalledExtension, String> {
    let read_string = |getter: unsafe fn(&ICoreWebView2BrowserExtension, *mut PWSTR) -> windows::core::Result<()>| -> Result<String, String> {
        let mut raw = PWSTR::null();
        unsafe { getter(extension, &mut raw).map_err(|e| e.to_string())?; }
        Ok(take_pwstr(raw))
    };
    let id = read_string(ICoreWebView2BrowserExtension::Id)?;
    let name = read_string(ICoreWebView2BrowserExtension::Name)?;
    let mut enabled = windows::core::BOOL::default();
    unsafe { extension.IsEnabled(&mut enabled).map_err(|e| e.to_string())?; }
    Ok(InstalledExtension { id, name, enabled: enabled.as_bool() })
}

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

// ---------- Cache cleaner ----------
// Only disk caches are touched: cookies, logins, history, bookmarks and site settings stay.
const CACHE_SUBDIRS: [&str; 6] = ["Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "Service Worker/CacheStorage"];
const CACHE_ROOT_DIRS: [&str; 3] = ["GrShaderCache", "ShaderCache", "GPUPersistentCache"];

fn dir_size(path: &std::path::Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else { return 0 };
    entries.flatten().map(|entry| match entry.file_type() {
        Ok(kind) if kind.is_dir() => dir_size(&entry.path()),
        Ok(kind) if kind.is_file() => entry.metadata().map(|m| m.len()).unwrap_or(0),
        _ => 0,
    }).sum()
}

fn cache_bytes(app: &tauri::AppHandle) -> u64 {
    let Ok(base) = app.path().app_local_data_dir() else { return 0 };
    let root = base.join("EBWebView");
    let mut total: u64 = CACHE_ROOT_DIRS.iter().map(|name| dir_size(&root.join(name))).sum();
    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() && entry.file_name().to_string_lossy().starts_with("WV2Profile_") {
                total += CACHE_SUBDIRS.iter().map(|name| dir_size(&path.join(name))).sum::<u64>();
            }
        }
    }
    total
}

#[tauri::command]
async fn cache_size(view: tauri::Webview, app: tauri::AppHandle) -> Result<u64, String> {
    chrome_only(&view)?;
    tauri::async_runtime::spawn_blocking(move || cache_bytes(&app)).await.map_err(|e| e.to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CacheReport { before: u64, after: u64, profiles: u32 }

#[cfg(windows)]
#[tauri::command]
async fn clear_cache(view: tauri::Webview, app: tauri::AppHandle) -> Result<CacheReport, String> {
    chrome_only(&view)?;
    // One live WebView per profile (home, normal, private) is enough to reach that profile's cache.
    let labels: Vec<String> = {
        let state = app.state::<State>();
        let guard = state.0.lock().map_err(|_| "Browser state unavailable")?;
        let mut seen = [false; 3];
        guard.tabs.iter().filter(|tab| {
            let slot = if tab.url == HOME { 0 } else if tab.private { 2 } else { 1 };
            !std::mem::replace(&mut seen[slot], true)
        }).map(|tab| view_label(tab.id)).collect()
    };
    let before = { let app = app.clone(); tauri::async_runtime::spawn_blocking(move || cache_bytes(&app)).await.map_err(|e| e.to_string())? };
    let mut cleared = 0u32;
    for label in labels {
        let Some(tab) = app.get_webview(&label) else { continue };
        let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
        tab.with_webview(move |platform| {
            let tx_init = tx.clone();
            let result = (|| {
                let core = unsafe { platform.controller().CoreWebView2()? };
                let profile: ICoreWebView2Profile2 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
                let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |result| { let _ = tx.send(result.map_err(|e| e.to_string())); Ok(()) }));
                unsafe { profile.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, &handler) }
            })();
            if let Err(error) = result { let _ = tx_init.send(Err(error.to_string())); }
        }).map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(120)).map_err(|e| e.to_string())?)
            .await.map_err(|e| e.to_string())??;
        cleared += 1;
    }
    let after = { let app = app.clone(); tauri::async_runtime::spawn_blocking(move || cache_bytes(&app)).await.map_err(|e| e.to_string())? };
    Ok(CacheReport { before, after, profiles: cleared })
}

#[cfg(windows)]
#[tauri::command]
async fn list_extensions(view: tauri::Webview, app: tauri::AppHandle) -> Result<Vec<InstalledExtension>, String> {
    chrome_only(&view)?;
    let id = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.tabs.iter().find(|tab| !tab.private && tab.url != HOME).map(|tab| tab.id).ok_or("Open a normal website tab to view its extensions")?;
    let tab = app.get_webview(&view_label(id)).ok_or("Website tab is unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel::<Result<Vec<InstalledExtension>, String>>();
    tab.with_webview(move |platform| {
        let tx_init = tx.clone();
        let result = (|| {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let profile: ICoreWebView2Profile7 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
            let handler = ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |result, extensions| {
                let outcome = result.map_err(|e| e.to_string()).and_then(|_| {
                    let extensions = extensions.ok_or("WebView2 returned no extension list".to_owned())?;
                    let mut count = 0;
                    unsafe { extensions.Count(&mut count).map_err(|e| e.to_string())?; }
                    (0..count).map(|index| unsafe { extensions.GetValueAtIndex(index).map_err(|e| e.to_string()) }.and_then(|extension| installed_extension(&extension))).collect()
                });
                let _ = tx.send(outcome);
                Ok(())
            }));
            unsafe { profile.GetBrowserExtensions(&handler) }
        })();
        if let Err(error) = result { let _ = tx_init.send(Err(error.to_string())); }
    }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())?)
        .await.map_err(|e| e.to_string())?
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

#[cfg(windows)]
#[tauri::command]
async fn remove_extension(view: tauri::Webview, app: tauri::AppHandle, extension_id: String) -> Result<(), String> {
    chrome_only(&view)?;
    let id = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.tabs.iter().find(|tab| !tab.private && tab.url != HOME).map(|tab| tab.id).ok_or("Open a normal website tab to remove extensions")?;
    let tab = app.get_webview(&view_label(id)).ok_or("Website tab is unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let ext_id = extension_id.clone();
    tab.with_webview(move |platform| {
        let tx_init = tx.clone();
        let tx_outer = tx.clone();
        let result = (|| {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let profile: ICoreWebView2Profile7 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
            let handler = webview2_com::ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |result, extensions| {
                let outcome = result.map_err(|e| e.to_string()).and_then(|_| {
                    let extensions = extensions.ok_or("WebView2 returned no extension list".to_owned())?;
                    let mut count = 0;
                    unsafe { extensions.Count(&mut count).map_err(|e| e.to_string())?; }
                    for index in 0..count {
                        let ext = unsafe { extensions.GetValueAtIndex(index).map_err(|e| e.to_string())? };
                        let mut raw = PWSTR::null();
                        unsafe { ext.Id(&mut raw).map_err(|e| e.to_string())?; }
                        let id = webview2_com::take_pwstr(raw);
                        if id == ext_id {
                            let tx = tx.clone();
                            let remove_handler = BrowserExtensionRemoveCompletedHandler::create(Box::new(move |result| {
                                let outcome = result.map_err(|e| e.to_string()).map(|_| ());
                                let _ = tx.send(outcome);
                                Ok(())
                            }));
                            unsafe { ext.Remove(&remove_handler).map_err(|e| e.to_string())?; }
                            return Ok(());
                        }
                    }
                    Err("Extension not found".into())
                });
                // On success the remove/enable completion handler reports the result.
                if let Err(error) = outcome { let _ = tx_outer.send(Err(error)); }
                Ok(())
            }));
            unsafe { profile.GetBrowserExtensions(&handler) }
        })();
        if let Err(error) = result { let _ = tx_init.send(Err(error.to_string())); }
    }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())?)
        .await.map_err(|e| e.to_string())?
}

#[cfg(windows)]
#[tauri::command]
async fn set_extension_enabled(view: tauri::Webview, app: tauri::AppHandle, extension_id: String, enabled: bool) -> Result<(), String> {
    chrome_only(&view)?;
    let id = app.state::<State>().0.lock().map_err(|_| "Browser state unavailable")?.tabs.iter().find(|tab| !tab.private && tab.url != HOME).map(|tab| tab.id).ok_or("Open a normal website tab to manage extensions")?;
    let tab = app.get_webview(&view_label(id)).ok_or("Website tab is unavailable")?;
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let ext_id = extension_id.clone();
    tab.with_webview(move |platform| {
        let tx_init = tx.clone();
        let tx_outer = tx.clone();
        let result = (|| {
            let core = unsafe { platform.controller().CoreWebView2()? };
            let profile: ICoreWebView2Profile7 = unsafe { core.cast::<ICoreWebView2_13>()?.Profile()? }.cast()?;
            let handler = webview2_com::ProfileGetBrowserExtensionsCompletedHandler::create(Box::new(move |result, extensions| {
                let outcome = result.map_err(|e| e.to_string()).and_then(|_| {
                    let extensions = extensions.ok_or("WebView2 returned no extension list".to_owned())?;
                    let mut count = 0;
                    unsafe { extensions.Count(&mut count).map_err(|e| e.to_string())?; }
                    for index in 0..count {
                        let ext = unsafe { extensions.GetValueAtIndex(index).map_err(|e| e.to_string())? };
                        let mut raw = PWSTR::null();
                        unsafe { ext.Id(&mut raw).map_err(|e| e.to_string())?; }
                        let id = webview2_com::take_pwstr(raw);
                        if id == ext_id {
                            let tx = tx.clone();
                            let enable_handler = BrowserExtensionEnableCompletedHandler::create(Box::new(move |result| {
                                let outcome = result.map_err(|e| e.to_string()).map(|_| ());
                                let _ = tx.send(outcome);
                                Ok(())
                            }));
                            unsafe { ext.Enable(enabled, &enable_handler).map_err(|e| e.to_string())?; }
                            return Ok(());
                        }
                    }
                    Err("Extension not found".into())
                });
                // On success the remove/enable completion handler reports the result.
                if let Err(error) = outcome { let _ = tx_outer.send(Err(error)); }
                Ok(())
            }));
            unsafe { profile.GetBrowserExtensions(&handler) }
        })();
        if let Err(error) = result { let _ = tx_init.send(Err(error.to_string())); }
    }).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(std::time::Duration::from_secs(20)).map_err(|e| e.to_string())?)
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn import_preferences(view: tauri::Webview, app: tauri::AppHandle, payload: PreferenceBundle) -> Result<(), String> {
    chrome_only(&view)?;
    let mut payload = payload;
    if payload.format_version != 1 && payload.format_version != 2 { return Err("Unsupported settings file version".into()); }
    if !["system", "light", "dark"].contains(&payload.theme.as_str()) { return Err("Invalid theme in settings file".into()); }
    normalize_preferences(&mut payload.preferences);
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
        .invoke_handler(tauri::generate_handler![snapshot, get_site_permissions, set_site_permission, list_downloads, download_action, update_filter_lists, new_tab, activate_tab, close_tab, reopen_closed, navigate, page_action, pin_tab, move_tab, toggle_bookmark, set_tab_zoom, toggle_fullscreen, exit_fullscreen, find_in_page, set_theme, set_preferences, set_panel_open, window_action, open_default_apps, export_preferences, import_preferences, pick_extension_folder, list_extensions, cache_size, clear_cache, load_unpacked_extension, remove_extension, set_extension_enabled, switch_workspace, create_workspace, update_workspace, delete_workspace, move_tab_to_workspace, toggle_split, set_tab_muted, set_tab_volume, default_browser_status, make_default_browser])
        .setup(|app| {
            let handle = app.handle().clone();
            let mut saved = data_path(&handle).ok().and_then(|p| fs::read(p).ok()).and_then(|b| serde_json::from_slice::<BrowserData>(&b).ok()).unwrap_or_default();
            saved.history.retain(|h| Url::parse(&h.url).is_ok_and(|u| allowed_external(&u)));
            saved.bookmarks.retain(|b| Url::parse(&b.url).is_ok_and(|u| allowed_external(&u)));
            normalize_data(&mut saved);
            saved.split = None;
            if validate_preferences(&saved.preferences).is_err() { saved.preferences = BrowserPreferences::default(); }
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
                            if let Ok(mut data) = restore_app.state::<State>().0.lock() {
                                if let Some(new_tab) = data.tabs.iter_mut().find(|t| t.id == id) { new_tab.pinned = tab.pinned; new_tab.workspace = tab.workspace; }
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
                    if let Ok(mut data) = restore_app.state::<State>().0.lock() {
                        data.active = Some(id);
                        if let Some(ws) = data.tabs.iter().find(|t| t.id == id && !t.pinned).map(|t| t.workspace) { data.active_workspace = ws; }
                    }
                }
                let _ = ensure_workspace_tab(&restore_app);
                if let Some(address) = launch { let _ = open_tab(&restore_app, &restore_window, address, false, true); }
                remember_workspace_tab(&restore_app);
                refresh_layout(&restore_app);
            });
            start_tab_sleeper(handle.clone());
            // Repair a missing or stale per-user browser registration for installed builds.
            #[cfg(windows)]
            if !cfg!(debug_assertions) {
                std::thread::spawn(|| {
                    let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_lowercase()).unwrap_or_default();
                    let current = read_user_string(r"Software\Classes\JBrowser.URL\shell\open\command", "").is_some_and(|cmd| cmd.to_lowercase().contains(&exe));
                    if !current || read_user_string(r"Software\RegisteredApplications", "JBrowser").is_none() {
                        if let Err(error) = register_browser() { eprintln!("{error}"); }
                    }
                });
            }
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

    #[test]
    fn older_saved_data_gains_new_shortcuts_and_a_workspace() {
        // A 0.3.x file: the original 21 shortcuts, no workspaces, tabs without workspace ids.
        let mut old = BrowserPreferences::default();
        for action in ["split-view", "toggle-sidebar", "mute-tab", "next-workspace", "previous-workspace"] { old.shortcuts.remove(action); }
        old.shortcuts.insert("palette".into(), "ctrl+shift+s".into()); // user reused a chord that is now a default
        let json = serde_json::json!({ "tabs": [{ "id": 4, "url": "https://example.org/", "title": "Example", "pinned": false, "private": false, "loading": false }], "active": 4, "nextId": 5, "bookmarks": [], "history": [], "theme": "system", "preferences": old });
        let mut data: BrowserData = serde_json::from_value(json).unwrap();
        normalize_data(&mut data);
        assert_eq!(data.workspaces.len(), 1);
        assert_eq!(data.tabs[0].workspace, data.workspaces[0].id);
        assert!(data.preferences.shortcuts.contains_key("mute-tab"));
        assert!(!data.preferences.shortcuts.contains_key("split-view"), "a taken chord is not reassigned");
        validate_preferences(&data.preferences).unwrap();
    }
}
