import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './style.css';

type Tab = { id: number; url: string; title: string; pinned: boolean; private: boolean; loading: boolean; zoom: number; favicon?: string; muted: boolean; audible: boolean; workspace: number; suspended: boolean; volume: number };
type Workspace = { id: number; name: string; color: string };
type DefaultStatus = { registered: boolean; currentExecutable: boolean; isDefault: boolean };
type Bookmark = { url: string; title: string };
type ClosedTab = { url: string; title: string; pinned: boolean };
type DownloadItem = { id: number; tabId: number; url: string; path: string; filename: string; receivedBytes: number; totalBytes: number; speedBps: number; status: 'active' | 'completed' | 'failed' };
type InstalledExtension = { id: string; name: string; enabled: boolean };
type Preferences = {
  layout: 'horizontal' | 'vertical';
  glass: 'off' | 'low' | 'medium' | 'high';
  accent: string;
  density: 'compact' | 'comfortable';
  showAddress: boolean;
  sidebarWidth: number;
  animation: boolean;
  searchEngine: 'duckduckgo' | 'google' | 'brave' | 'startpage';
  blockingEnabled: boolean;
  blockingExceptions: string[];
  material: 'liquid' | 'frosted' | 'native' | 'minimal';
  backgroundColor: string; toolbarColor: string; activeTabColor: string; inactiveTabColor: string; textColor: string; glassTint: string;
  transparency: number; blur: number; reflection: number; borderOpacity: number; shadowIntensity: number; cornerRadius: number;
  toolbarHeight: number; tabHeight: number; tabWidth: number; fontFamily: string; fontSize: number; iconSize: number; animationSpeed: number; addressWidth: number; addressHeight: number;
  toolbarButtons: string[]; toolbarHidden: string[]; toolbarZones: Record<string, 'start' | 'end'>; customCss: string;
  shortcuts: Record<string, string>;
  compactSidebar: boolean; pageInset: number; suspendMinutes: number; trackingPrevention: 'off' | 'basic' | 'balanced' | 'strict'; showFullUrl: boolean;
};
type State = { tabs: Tab[]; active: number | null; nextId: number; bookmarks: Bookmark[]; history: Bookmark[]; recentlyClosed: ClosedTab[]; theme: string; preferences: Preferences; blockedRequests: number; permissions: Record<string, Record<string, string>>; workspaces: Workspace[]; activeWorkspace: number; split: [number, number] | null };
type Panel = 'none' | 'menu' | 'palette' | 'settings' | 'bookmarks' | 'history' | 'find' | 'downloads' | 'site-info' | 'tab-menu' | 'workspaces';
const PRESETS: [string, string, string][] = [
  ['day', 'Clear daylight', '#637db0'], ['night', 'Midnight ink', '#8ca8dc'], ['warm', 'Warm paper', '#a56d49'], ['slate', 'Quiet slate', '#8ba6b2'],
  ['aurora', 'Aurora', '#35c9a5'], ['rose', 'Rosé', '#d9667f'], ['forest', 'Forest', '#5f9d6a'], ['ember', 'Ember', '#e0884a'], ['oled', 'OLED black', '#a98bff'],
];
const PRESET_BUTTONS = PRESETS.map(([id, name, c]) => `<button data-preset="${id}"><i class="preset-dot" style="background:${c}"></i>${name}</button>`).join('');
const ACCENTS = ['#637db0', '#5b8def', '#35c9a5', '#5f9d6a', '#e0b33f', '#e0884a', '#d9667f', '#a98bff', '#8b8f99'];
const ACCENT_SWATCHES = ACCENTS.map((c) => `<button class="swatch" data-accent="${c}" style="--sw:${c}" aria-label="Accent ${c}" title="${c}"></button>`).join('');
const defaults: Preferences = { layout: 'horizontal', glass: 'medium', accent: '#637db0', density: 'compact', showAddress: true, sidebarWidth: 224, animation: true, searchEngine: 'duckduckgo', blockingEnabled: true, blockingExceptions: [],
  material: 'liquid', backgroundColor: '', toolbarColor: '', activeTabColor: '', inactiveTabColor: '', textColor: '', glassTint: '#b9cbe4', transparency: 18, blur: 18, reflection: 35, borderOpacity: 40, shadowIntensity: 35, cornerRadius: 7, toolbarHeight: 38, tabHeight: 27, tabWidth: 190, fontFamily: 'Segoe UI Variable', fontSize: 13, iconSize: 16, animationSpeed: 100, addressWidth: 660, addressHeight: 27,
  toolbarButtons: ['back','forward','reload','star','downloads','home','menu'], toolbarHidden: [], toolbarZones: { back: 'start', forward: 'start', reload: 'start', star: 'end', downloads: 'end', home: 'end', menu: 'end' }, customCss: '',
  shortcuts: { 'new-tab':'ctrl+t','close-tab':'ctrl+w','restore-tab':'ctrl+shift+t','private-tab':'ctrl+shift+n','next-tab':'ctrl+tab','previous-tab':'ctrl+shift+tab','address':'ctrl+l','palette':'ctrl+k','find':'ctrl+f','downloads':'ctrl+j','history':'ctrl+h','bookmark':'ctrl+d','reload':'ctrl+r','bookmarks':'ctrl+b','fullscreen':'f11','back':'alt+left','forward':'alt+right','zoom-in':'ctrl+equal','zoom-out':'ctrl+minus','zoom-reset':'ctrl+0','settings':'ctrl+comma','split-view':'ctrl+shift+s','toggle-sidebar':'ctrl+shift+e','mute-tab':'ctrl+shift+m','next-workspace':'ctrl+alt+right','previous-workspace':'ctrl+alt+left' },
  compactSidebar: false, pageInset: 0, suspendMinutes: 30, trackingPrevention: 'balanced', showFullUrl: false };
let state: State = { tabs: [], active: null, nextId: 1, bookmarks: [], history: [], recentlyClosed: [], theme: 'system', preferences: defaults, blockedRequests: 0, permissions: {}, workspaces: [{ id: 0, name: 'Personal', color: '#637db0' }], activeWorkspace: 0, split: null };
let contextTab: number | null = null;
let defaultStatus: DefaultStatus | null = null;
const workspaceColors = ['#637db0', '#5f9e86', '#c0873f', '#b3617a', '#8a72c2', '#4f9ab8', '#a69a52', '#7d8794'];
let panel: Panel = 'none';
let settingsSection = 'General';
let settingsQuery = '';
let paletteQuery = '';
let findQuery = '';
let capturingShortcut: string | null = null;
let sitePermissions: Record<string, string> = {};
let displayBlockedRequests = 0;
let dragged: number | null = null;
let notice = '';
let downloads = 0;
let downloadItems: DownloadItem[] = [];
let installedExtensions: InstalledExtension[] | null = null;
let installedExtensionsError = '';
let cacheBytes: number | null = null;
let cacheBusy = false;
let cacheConfirm = false;
let cacheResult = '';
// Unset until the first render, so a reloaded chrome view always re-sends its panel state to Rust.
let panelLayoutMode: Panel | 'unset' = 'unset';
let panelLayoutTask: Promise<void> = Promise.resolve();
const sections = ['General', 'Appearance', 'Tabs and layouts', 'Privacy and security', 'Search engines', 'Website permissions', 'Extensions', 'Productivity', 'Workspaces', 'Performance', 'Downloads', 'Storage', 'Keyboard shortcuts', 'JammyOS', 'Default browser', 'About'];
const sectionTerms: Record<string, string> = {
  General: 'search preferences import export', Appearance: 'theme colour accent glass blur transparency density animation',
  'Tabs and layouts': 'tabs horizontal vertical sidebar address width compact frame floating url', 'Privacy and security': 'private https cookies blockers history tracking prevention',
  Extensions: 'load unpacked extension folder manifest permissions',
  'Search engines': 'duckduckgo brave startpage google', 'Website permissions': 'camera microphone location',
  Productivity: 'floating navigation palette reopen split view mute audio picture', Workspaces: 'tab collections spaces groups', Performance: 'animation glass memory webview sleep suspend background',
  Downloads: 'files destination progress', Storage: 'cache clear storage disk space cleanup delete temporary files size', 'Keyboard shortcuts': 'ctrl keys hotkeys', JammyOS: 'home desktop export',
  'Default browser': 'windows default apps http https html htm', About: 'version engine telemetry'
};
const paths: Record<string, string> = {
  back: '<path d="m14.5 5-7 7 7 7"/>', forward: '<path d="m9.5 5 7 7-7 7"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.2 6.7"/><path d="M20 5v6h-6"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>',
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
  star: '<path d="m12 2 3 6.5 7 .9-5.2 5 1.3 7L12 18l-6.1 3.4 1.3-7L2 9.4l7-.9z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  pin: '<path d="M8 3h8l-1 6 3 3v2H6v-2l3-3zM12 14v7"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 8.4 8 11V5z"/>',
  minimize: '<path d="M5 12h14"/>', maximize: '<rect x="5" y="5" width="14" height="14" rx="1"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
  ,downloads: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3"/>',
  speaker: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  'speaker-low': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>',
  'speaker-off': '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>',
  muted: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5m0-5-5 5"/>',
  split: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M12 4.5v15"/>',
  layers: '<path d="m12 3.5 9 4.5-9 4.5L3 8z"/><path d="m3 12.5 9 4.5 9-4.5"/>',
  collapse: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16m5-10-2 2 2 2"/>',
  expand: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16m4-10 2 2-2 2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  sliders: '<path d="M4 7h10m4 0h2M4 17h2m4 0h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 1.5-2.2-.6-1.4.2-2.8 1.8-2.8H18a3 3 0 0 0 3-3C21 7 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-3 3 3 3m-6-1 2 2"/>',
  puzzle: '<path d="M10 4a2 2 0 1 1 4 0v2h4v4h-2a2 2 0 1 0 0 4h2v4h-4v-2a2 2 0 1 0-4 0v2H6v-4h2a2 2 0 1 0 0-4H6V6h4z"/>',
  zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-6"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.3 3 14.7 0 18M12 3c-3 3.3-3 14.7 0 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  sparkle: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="m19 16 .7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>'
};
const sectionIcons: Record<string, string> = { General: 'sliders', Appearance: 'palette', 'Tabs and layouts': 'sidebar', 'Privacy and security': 'shield', 'Search engines': 'search', 'Website permissions': 'key', Extensions: 'puzzle', Productivity: 'zap', Workspaces: 'layers', Performance: 'gauge', Downloads: 'downloads', Storage: 'database', 'Keyboard shortcuts': 'keyboard', JammyOS: 'home', 'Default browser': 'globe', About: 'info' };
function icon(name: string, size = 16): string { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`; }
function esc(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function active(): Tab | undefined { return state.tabs.find(t => t.id === state.active); }
function label(tab: Tab): string { try { return tab.title === tab.url ? new URL(tab.url).hostname : tab.title; } catch { return tab.title; } }
function host(tab?: Tab): string { try { return tab && tab.url !== 'jbrowser://home' ? new URL(tab.url).hostname : ''; } catch { return ''; } }
function origin(tab?: Tab): string { try { return tab && tab.url !== 'jbrowser://home' ? new URL(tab.url).origin : ''; } catch { return ''; } }
function bytes(value: number): string { if (value < 0) return 'Size unknown'; if (value < 1024) return `${value} B`; if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`; if (value < 1073741824) return `${(value / 1048576).toFixed(1)} MB`; return `${(value / 1073741824).toFixed(1)} GB`; }
const permissionKinds: [string, string][] = [['microphone','Microphone'],['camera','Camera'],['location','Location'],['notifications','Notifications'],['clipboard','Clipboard read'],['fonts','Local fonts'],['sensors','Sensors'],['midi','MIDI SysEx'],['automatic-downloads','Automatic downloads']];
const shortcutLabels: [string, string][] = [['new-tab','New tab'],['close-tab','Close tab'],['restore-tab','Restore closed tab'],['private-tab','New private tab'],['next-tab','Next tab'],['previous-tab','Previous tab'],['address','Focus address'],['palette','Command palette'],['find','Find in page'],['downloads','Downloads'],['history','History'],['bookmark','Bookmark page'],['reload','Reload'],['bookmarks','Bookmarks'],['fullscreen','Fullscreen'],['back','Back'],['forward','Forward'],['zoom-in','Zoom in'],['zoom-out','Zoom out'],['zoom-reset','Reset zoom'],['settings','Settings'],['split-view','Split view'],['toggle-sidebar','Collapse or expand sidebar'],['mute-tab','Mute or unmute tab'],['next-workspace','Next workspace'],['previous-workspace','Previous workspace']];
function workspace(): Workspace { return state.workspaces.find(w => w.id === state.activeWorkspace) || state.workspaces[0] || { id: 0, name: 'Personal', color: '#637db0' }; }
/** Pinned tabs are shared by every workspace; other tabs belong to one. */
function visibleTabs(): Tab[] { return state.tabs.filter(t => t.pinned || t.workspace === state.activeWorkspace); }
function splitPair(): [number, number] | null { const pair = state.split; return pair && state.active !== null && pair.includes(state.active) ? pair : null; }
function prettyShortcut(value: string | undefined): string { if (!value) return 'Not set'; return value.split('+').map(part => ({ ctrl:'Ctrl', shift:'Shift', alt:'Alt', tab:'Tab', left:'Left', right:'Right', equal:'=', minus:'−', comma:',', f11:'F11' } as Record<string,string>)[part] || part.toUpperCase()).join(' + '); }
function keyChord(e: KeyboardEvent): string | null {
  const raw = e.key.toLowerCase();
  const key = /^[a-z0-9]$/.test(raw) ? raw : ({ tab:'tab', arrowleft:'left', arrowright:'right', '=':'equal', '+':'equal', '-':'minus', '_':'minus', ',':'comma', '<':'comma', f11:'f11' } as Record<string,string>)[raw];
  if (!key || (!e.ctrlKey && !e.altKey && key !== 'f11')) return null;
  return `${e.ctrlKey ? 'ctrl+' : ''}${e.shiftKey ? 'shift+' : ''}${e.altKey ? 'alt+' : ''}${key}`;
}
function button(name: string, title: string, disabled = false, extra = ''): string { return `<button class="icon-button ${extra}" data-action="${name}" title="${title}" aria-label="${title}" ${disabled ? 'disabled' : ''}>${icon(name)}</button>`; }
function toolbarButton(id: string, tab: Tab | undefined, starred: boolean): string {
  if (id === 'back' || id === 'forward') return button(id, id === 'back' ? 'Back (Alt+Left)' : 'Forward (Alt+Right)', !tab || tab.url === 'jbrowser://home');
  if (id === 'reload') return button(tab?.loading ? 'stop' : 'reload', tab?.loading ? 'Stop loading' : 'Reload (Ctrl+R)', !tab);
  if (id === 'star') return `<button class="icon-button ${starred ? 'is-starred' : ''}" data-action="star" aria-label="${starred ? 'Remove bookmark' : 'Bookmark this page'}" title="Bookmark this page" ${!tab || tab.url === 'jbrowser://home' ? 'disabled' : ''}>${icon('star')}</button>`;
  return button(id, id === 'downloads' ? 'Downloads (Ctrl+J)' : id === 'home' ? 'JammyOS home' : 'Browser menu', false, id === 'downloads' && downloads ? 'has-downloads' : '');
}
async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
  try { return await invoke<T>(name, args); } catch (error) { announce(String(error)); return undefined; }
}
function announce(message: string): void {
  notice = message; render();
  setTimeout(() => { if (notice === message) { notice = ''; render(); } }, 3400);
}
/** Tab volume: what the user last chose, even before Rust echoes it back. */
const pendingVolume = new Map<number, number>();
const volumeSending = new Set<number>();
let volumeHud: { id: number; until: number } | null = null;
let wheelCarry = 0;
function tabVolume(t: Tab): number { return pendingVolume.get(t.id) ?? t.volume ?? 100; }
function volumeIcon(t: Tab): string { const v = tabVolume(t); return t.muted ? 'muted' : v === 0 ? 'speaker-off' : v < 50 ? 'speaker-low' : 'speaker'; }
/** Sends at most one volume change per tab at a time; the newest value always wins. */
async function sendVolume(id: number): Promise<void> {
  if (volumeSending.has(id)) return;
  volumeSending.add(id);
  try {
    let sent = -1;
    while (pendingVolume.has(id) && pendingVolume.get(id) !== sent) {
      sent = pendingVolume.get(id)!;
      try { await invoke('set_tab_volume', { id, volume: sent }); }
      catch (error) { pendingVolume.delete(id); announce(String(error)); break; }
    }
  } finally {
    volumeSending.delete(id);
    // The state echo clears the pending value; if it already arrived, clear it here.
    const t = state.tabs.find(v => v.id === id);
    if (!t || t.volume === pendingVolume.get(id)) pendingVolume.delete(id);
    render();
  }
}
function setTabVolume(t: Tab, volume: number, hud = true): void {
  const next = Math.max(0, Math.min(100, Math.round(volume / 5) * 5));
  if (t.muted && next > tabVolume(t)) void call('set_tab_muted', { id: t.id, muted: false });
  pendingVolume.set(t.id, next);
  if (hud) {
    const until = Date.now() + 1200;
    volumeHud = { id: t.id, until };
    setTimeout(() => { if (volumeHud?.until === until) { volumeHud = null; render(); } }, 1250);
  }
  render();
  // Pinned tiles and the compact rail have no room for the badge: use a toast there.
  if (hud && !document.querySelector<HTMLElement>(`[data-tab="${t.id}"] .tab-volume`)?.offsetParent) announce(`${label(t)}: volume ${next}%`);
  void sendVolume(t.id);
}
function tabMarkup(t: Tab): string {
  const favicon = t.favicon?.startsWith('data:image/png;base64,') && t.favicon.length < 90_000 ? `<img src="${esc(t.favicon)}" alt="">` : '';
  const mark = t.url === 'jbrowser://home' ? '<img src="/icon128.png" alt="">' : t.private ? icon('shield', 13) : t.pinned ? favicon || `<span class="tab-monogram">${esc((host(t) || label(t)).charAt(0).toUpperCase())}</span>` : t.loading ? '<span class="spinner"></span>' : favicon || '<span class="site-dot"></span>';
  const pair = splitPair();
  const level = tabVolume(t);
  const showLevel = volumeHud?.id === t.id && volumeHud.until > Date.now();
  const audio = t.audible || t.muted || level < 100 ? `${showLevel ? `<span class="tab-volume" aria-live="polite">${t.muted ? 'Muted' : `${level}%`}</span>` : ''}<button class="tab-audio ${t.muted ? 'is-muted' : ''}" data-mute="${t.id}" aria-label="${t.muted ? 'Unmute' : 'Mute'} ${esc(label(t))}, volume ${level}%" title="${t.muted ? 'Unmute tab' : 'Mute tab'} · Volume ${level}% · Scroll to change">${icon(volumeIcon(t), 13)}</button>` : '';
  const classes = ['tab', t.id === state.active ? 'active' : '', t.pinned ? 'pinned' : '', t.suspended ? 'suspended' : '', pair?.includes(t.id) ? 'in-split' : '', t.private ? 'private' : ''].filter(Boolean).join(' ');
  return `<div class="${classes}" role="tab" aria-selected="${t.id === state.active}" tabindex="${t.id === state.active ? 0 : -1}" draggable="true" data-tab="${t.id}" title="${esc(t.title)}${t.suspended ? ' (sleeping)' : ''}"><span class="tab-mark">${mark}</span><span class="tab-title">${esc(label(t))}</span>${audio}<button class="tab-close" data-close="${t.id}" aria-label="Close ${esc(label(t))}">${icon('close', 12)}</button></div>`;
}
function workspaceSwitcher(compact: boolean): string {
  return `<div class="workspace-switcher ${compact ? 'stacked' : ''}" role="tablist" aria-label="Workspaces">${state.workspaces.map(w => `<button class="workspace-dot ${w.id === state.activeWorkspace ? 'current' : ''}" role="tab" aria-selected="${w.id === state.activeWorkspace}" data-workspace="${w.id}" title="${esc(w.name)}" style="--ws:${esc(w.color)}"><span>${esc(w.name.charAt(0).toUpperCase())}</span></button>`).join('')}<button class="workspace-dot add" data-action="new-workspace" title="New workspace" aria-label="New workspace">${icon('plus', 12)}</button></div>`;
}
function verticalSidebar(p: Preferences): string {
  const tabs = visibleTabs();
  const pinned = tabs.filter(t => t.pinned), regular = tabs.filter(t => !t.pinned);
  if (p.compactSidebar) {
    return `<aside class="vertical-sidebar compact" aria-label="Tabs">${pinned.length ? `<div class="pinned-strip" role="tablist" aria-label="Pinned tabs">${pinned.map(tabMarkup).join('')}</div>` : ''}<div class="vertical-tabs" role="tablist" aria-label="Browser tabs">${regular.map(tabMarkup).join('')}<button class="sidebar-new" data-action="plus" title="New tab (Ctrl+T)" aria-label="New tab">${icon('plus', 15)}</button></div><footer class="sidebar-foot">${workspaceSwitcher(true)}${button('expand', 'Expand sidebar (Ctrl+Shift+E)')}</footer></aside>`;
  }
  const ws = workspace();
  return `<aside class="vertical-sidebar" aria-label="Tabs">${pinned.length ? `<div class="pinned-strip" role="tablist" aria-label="Pinned tabs">${pinned.map(tabMarkup).join('')}</div>` : ''}<div class="workspace-heading" style="--ws:${esc(ws.color)}"><button class="workspace-name" data-action="workspaces" title="Switch workspace">${esc(ws.name)}</button><span class="workspace-count">${tabs.filter(t => !t.pinned).length}</span></div><button class="sidebar-new" data-action="plus">${icon('plus', 14)}<span>New tab</span><kbd>Ctrl T</kbd></button><div class="vertical-tabs" role="tablist" aria-label="Browser tabs">${regular.map(tabMarkup).join('')}</div><footer class="sidebar-foot">${workspaceSwitcher(false)}${button('collapse', 'Collapse sidebar (Ctrl+Shift+E)')}</footer></aside>`;
}
function render(): void {
  const p = state.preferences || defaults;
  if (panel !== panelLayoutMode) {
    const mode = panel;
    panelLayoutMode = mode;
    // Keep native layout changes ordered when switching directly between panels.
    panelLayoutTask = panelLayoutTask.then(async () => { await invoke('set_panel_open', { mode }); }).catch(error => { console.error('Panel layout failed', error); });
  }
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  root.dataset.layout = p.layout;
  root.dataset.address = p.showAddress ? 'shown' : 'hidden';
  root.dataset.glass = p.glass;
  root.dataset.material = p.material;
  root.dataset.density = p.density;
  root.dataset.motion = p.animation ? 'on' : 'off';
  root.dataset.sidebar = p.compactSidebar ? 'compact' : 'full';
  root.dataset.panel = panel;
  root.dataset.frame = p.pageInset > 0 ? 'floating' : 'flush';
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--ws-color', workspace().color);
  root.style.setProperty('--page-inset', `${p.pageInset}px`);
  root.style.setProperty('--sidebar-width', `${p.layout === 'vertical' && p.compactSidebar ? 56 : p.sidebarWidth}px`);
  const sideWidth = p.layout === 'vertical' ? (p.compactSidebar ? 56 : p.sidebarWidth) : 0;
  root.style.setProperty('--menu-width', `${Math.max(120, Math.min(272, (innerWidth - sideWidth) * .42 - 14))}px`);
  root.style.setProperty('--download-rail-width', `${Math.min(430, Math.max(0, innerWidth - sideWidth) * .55)}px`);
  for (const [key, value] of [['--surface', p.backgroundColor], ['--toolbar-surface', p.toolbarColor], ['--active-tab', p.activeTabColor], ['--inactive-tab', p.inactiveTabColor], ['--text', p.textColor], ['--glass-tint', p.glassTint]]) {
    if (value) root.style.setProperty(key, value); else root.style.removeProperty(key);
  }
  const intensity = { off: 0, low: .55, medium: 1, high: 1.3 }[p.glass];
  root.style.setProperty('--glass-alpha', `${1 - p.transparency * intensity / 100}`);
  root.style.setProperty('--popover-alpha', `${1 - p.transparency * intensity / 320}`);
  root.style.setProperty('--glass-blur', `${Math.round(p.blur * intensity)}px`);
  root.style.setProperty('--glass-reflection', `${p.reflection / 100}`);
  root.style.setProperty('--reflection-edge', `${p.reflection * .0045}`);
  root.style.setProperty('--reflection-top', `${p.reflection * .0058}`);
  root.style.setProperty('--reflection-tab', `${p.reflection * .0048}`);
  root.style.setProperty('--reflection-address', `${p.reflection * .006}`);
  root.style.setProperty('--reflection-popover', `${p.reflection * .0055}`);
  root.style.setProperty('--border-opacity', `${p.borderOpacity / 100}`);
  root.style.setProperty('--shadow-opacity', `${p.shadowIntensity / 250}`);
  root.style.setProperty('--popover-shadow-opacity', `${p.shadowIntensity / 125}`);
  root.style.setProperty('--corner-radius', `${p.cornerRadius}px`);
  root.style.setProperty('--toolbar-height', `${p.toolbarHeight}px`);
  root.style.setProperty('--chrome-height', `${p.showAddress ? 34 + p.toolbarHeight : 34}px`);
  root.style.setProperty('--tab-height', `${p.tabHeight}px`);
  root.style.setProperty('--tab-max-width', `${p.tabWidth}px`);
  root.style.setProperty('--icon-size', `${p.iconSize}px`);
  root.style.setProperty('--address-width', `${p.addressWidth}px`);
  root.style.setProperty('--address-height', `${p.addressHeight}px`);
  root.style.setProperty('--motion-duration', `${Math.round(14000 / p.animationSpeed)}ms`);
  root.style.fontFamily = `"${p.fontFamily}", sans-serif`;
  root.style.fontSize = `${p.fontSize}px`;
  let css = document.querySelector<HTMLStyleElement>('#interface-css');
  if (!css) { css = document.createElement('style'); css.id = 'interface-css'; document.head.append(css); }
  css.textContent = p.customCss;
  const tab = active();
  const starred = !!tab && state.bookmarks.some(b => b.url === tab.url);
  const visibleButtons = p.toolbarButtons.filter(id => !p.toolbarHidden.includes(id));
  const startButtons = visibleButtons.filter(id => p.toolbarZones[id] === 'start').map(id => toolbarButton(id, tab, starred)).join('');
  const endButtons = visibleButtons.filter(id => p.toolbarZones[id] !== 'start').map(id => toolbarButton(id, tab, starred)).join('');
  // State events re-render the chrome; keep whatever the user is typing in a focused field.
  const focused = document.activeElement;
  const keep = focused instanceof HTMLInputElement && focused.id && focused.type === 'text' || focused instanceof HTMLTextAreaElement && focused.id
    ? { id: (focused as HTMLInputElement).id, value: (focused as HTMLInputElement).value, start: (focused as HTMLInputElement).selectionStart, end: (focused as HTMLInputElement).selectionEnd } : null;
  const ws = workspace();
  const tabsHere = visibleTabs();
  const showHost = !p.showFullUrl && !!host(tab);
  const multipleWorkspaces = state.workspaces.length > 1;
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <div class="browser-chrome">
      <header class="titlebar">
        ${p.layout === 'horizontal'
          ? `<button class="identity workspace-chip" data-action="workspaces" title="Workspace: ${esc(ws.name)} — click to switch" style="--ws:${esc(ws.color)}"><img src="/icon128.png" alt=""><span>${multipleWorkspaces ? esc(ws.name) : 'JBrowser'}</span></button><div class="tabs" role="tablist" aria-label="Browser tabs">${tabsHere.filter(t => t.pinned).map(tabMarkup).join('')}${tabsHere.filter(t => !t.pinned).map(tabMarkup).join('')}<button class="icon-button new-tab" data-action="plus" title="New tab (Ctrl+T)" aria-label="New tab">${icon('plus')}</button></div><div class="title-drag slim" data-drag="true"></div>`
          : `<div class="identity" data-drag="true"><img src="/icon128.png" alt=""><span>JBrowser</span></div><div class="title-drag" data-drag="true"></div>`}
        ${!p.showAddress ? `<button class="compact-search icon-button" data-action="palette" aria-label="Open navigation and search" title="Navigation and search (Ctrl+L)">${icon('search', 16)}</button>${button('site-info', 'Site information', !origin(tab))}${visibleButtons.map(id => toolbarButton(id, tab, starred)).join('')}` : ''}
        <div class="window-controls"><button data-action="win-minimize" aria-label="Minimize" title="Minimize">${icon('minimize', 15)}</button><button data-action="win-maximize" aria-label="Maximize or restore" title="Maximize or restore">${icon('maximize', 13)}</button><button class="window-close" data-action="win-close" aria-label="Close window" title="Close">${icon('close', 15)}</button></div>
      </header>
      ${p.showAddress ? `<div class="toolbar">
        <div class="navigation">${startButtons}</div>
        <form id="address-form" class="address-wrap ${showHost ? 'shows-host' : ''} ${tab?.private ? 'is-private' : ''}"><button type="button" class="address-symbol site-indicator" data-action="site-info" aria-label="Site information and permissions" title="Site information and permissions" ${!origin(tab) ? 'disabled' : ''}>${icon(tab?.url === 'jbrowser://home' ? 'search' : tab?.private ? 'shield' : 'lock', 13)}</button><input id="address" aria-label="Address and search" autocomplete="off" spellcheck="false" value="${esc(tab?.url === 'jbrowser://home' ? '' : tab?.url || '')}" placeholder="Search or enter address"/>${showHost ? `<span class="address-host" aria-hidden="true">${esc(host(tab).replace(/^www\./, ''))}</span>` : ''}${tab?.loading ? '<span class="address-progress"></span>' : ''}</form>
        <div class="toolbar-end">${splitPair() ? button('split', 'Leave split view (Ctrl+Shift+S)', false, 'is-on') : ''}${endButtons}</div>
      </div>` : ''}
      ${p.layout === 'vertical' ? verticalSidebar(p) : ''}
      ${p.pageInset > 0 ? `<div class="page-frame ${splitPair() ? 'split' : ''}" aria-hidden="true"></div>` : ''}
    </div>
    ${panel !== 'none' ? panelMarkup() : ''}
    ${notice ? `<div class="notice" role="status">${esc(notice)}</div>` : ''}
  `;
  if (keep) {
    const field = document.getElementById(keep.id) as HTMLInputElement | null;
    if (field) { field.value = keep.value; field.focus(); try { field.setSelectionRange(keep.start, keep.end); } catch { /* not a text field */ } return; }
  }
  if (panel === 'palette' || panel === 'find') {
    const input = document.querySelector<HTMLInputElement>(panel === 'find' ? '#find-input' : '#palette-input');
    input?.focus(); input?.setSelectionRange(input.value.length, input.value.length);
  }
}
function panelMarkup(): string {
  if (panel === 'settings') return settingsMarkup();
  if (panel === 'site-info') {
    const tab = active(); const site = origin(tab); const disabled = state.preferences.blockingExceptions.includes(site);
    return `<div class="scrim" data-action="dismiss"></div><section class="popover site-info" aria-label="Site information"><header><strong>${icon('lock', 16)} ${esc(host(tab))}</strong>${button('dismiss', 'Close')}</header><label class="site-blocking"><span>Block ads and trackers</span><input id="site-blocking" type="checkbox" ${disabled ? '' : 'checked'}></label><div class="site-permissions"><h3>Permissions</h3>${permissionKinds.map(([kind, title]) => `<label><span>${title}</span><select data-permission="${kind}" aria-label="${title} permission"><option value="block" ${!sitePermissions[kind] || sitePermissions[kind] === 'block' ? 'selected' : ''}>Block</option><option value="ask" ${sitePermissions[kind] === 'ask' ? 'selected' : ''}>Ask</option><option value="allow" ${sitePermissions[kind] === 'allow' ? 'selected' : ''}>Allow</option></select></label>`).join('')}</div><p class="site-foot">Applies to ${esc(site)}${tab?.private ? ' in this private session' : ''}.</p></section>`;
  }
  if (panel === 'find') return `<div class="scrim" data-action="dismiss"></div><section class="popover palette find-panel" aria-label="Find in page"><div class="palette-search">${icon('search', 19)}<input id="find-input" aria-label="Find in page" autocomplete="off" placeholder="Find in this page" value="${esc(findQuery)}"/><kbd>Enter</kbd></div><p class="palette-foot">Enter finds the next match. Escape closes this search.</p></section>`;
  if (panel === 'menu') {
    const t = active();
    return `<section class="popover menu-popover" aria-label="Browser menu"><header class="menu-heading"><span>JBrowser</span><button data-action="dismiss" aria-label="Close browser menu">${icon('close', 13)}</button></header>
      <button data-action="menu-new">New tab <kbd>Ctrl T</kbd></button><button data-action="menu-private">New private tab <kbd>Ctrl Shift N</kbd></button><button data-action="menu-reopen" ${state.recentlyClosed.length ? '' : 'disabled'}>Reopen closed tab <kbd>Ctrl Shift T</kbd></button>
      <div class="menu-rule"></div>
      <button data-action="split">${splitPair() ? 'Leave split view' : 'Split view'} <kbd>Ctrl Shift S</kbd></button><button data-action="mute" ${t && (t.audible || t.muted) ? '' : 'disabled'}>${t?.muted ? 'Unmute tab' : 'Mute tab'} <kbd>Ctrl Shift M</kbd></button><button data-action="workspaces">Workspaces <span class="menu-ws" style="--ws:${esc(workspace().color)}">${esc(workspace().name)}</span></button>
      <div class="menu-rule"></div>
      <button data-action="menu-bookmarks">Bookmarks <kbd>Ctrl B</kbd></button><button data-action="menu-history">History <kbd>Ctrl H</kbd></button><button data-action="downloads">Downloads <kbd>Ctrl J</kbd></button><button data-action="menu-extensions">Extensions</button><button data-action="menu-settings">Settings <kbd>Ctrl ,</kbd></button>
      <div class="menu-rule"></div><div class="menu-zoom"><span>Zoom</span><button data-action="zoom-out" aria-label="Zoom out">−</button><strong>${Math.round((t?.zoom || 1) * 100)}%</strong><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-reset">Reset</button></div><button data-action="fullscreen">Immersive fullscreen <kbd>F11</kbd></button></section>`;
  }
  if (panel === 'tab-menu') {
    const t = state.tabs.find(v => v.id === contextTab);
    if (!t) return '';
    const others = state.workspaces.filter(w => w.id !== t.workspace);
    return `<section class="popover menu-popover" aria-label="Tab actions"><header class="menu-heading"><span title="${esc(t.title)}">${esc(label(t))}</span><button data-action="dismiss" aria-label="Close tab actions">${icon('close', 13)}</button></header>
      <button data-tab-action="pin">${t.pinned ? 'Unpin tab' : 'Pin tab'}</button><button data-tab-action="duplicate" ${t.url === 'jbrowser://home' ? 'disabled' : ''}>Duplicate tab</button><button data-tab-action="mute">${t.muted ? 'Unmute tab' : 'Mute tab'}</button>
      ${t.url === 'jbrowser://home' ? '' : `<label class="menu-volume" title="Tab volume (or scroll on the tab)">${icon(volumeIcon(t), 15)}<input type="range" min="0" max="100" step="5" value="${tabVolume(t)}" data-tab-volume="${t.id}" aria-label="Tab volume"><output data-volume-output>${tabVolume(t)}%</output></label>`}
      <button data-tab-action="split" ${t.id === state.active ? 'disabled' : ''}>Open beside current tab</button>
      ${others.length && !t.pinned ? `<div class="menu-rule"></div><p class="menu-label">Move to workspace</p>${others.map(w => `<button data-tab-action="move" data-target-workspace="${w.id}"><span class="menu-ws" style="--ws:${esc(w.color)}">${esc(w.name)}</span></button>`).join('')}` : ''}
      <div class="menu-rule"></div><button data-tab-action="close" ${t.pinned ? 'disabled title="Unpin the tab before closing it"' : ''}>Close tab <kbd>Ctrl W</kbd></button></section>`;
  }
  if (panel === 'workspaces') {
    return `<div class="scrim" data-action="dismiss"></div><section class="popover palette workspace-panel" aria-label="Workspaces"><header class="sheet-head"><h2>Workspaces</h2><span>Ctrl Alt ← →</span></header><div class="results">${state.workspaces.map(w => `<button class="result workspace-row ${w.id === state.activeWorkspace ? 'current' : ''}" data-workspace="${w.id}"><span class="ws-swatch" style="--ws:${esc(w.color)}">${esc(w.name.charAt(0).toUpperCase())}</span><span><strong>${esc(w.name)}</strong><small>${state.tabs.filter(t => t.workspace === w.id && !t.pinned).length} tabs</small></span><em>${w.id === state.activeWorkspace ? icon('check', 14) : ''}</em></button>`).join('')}</div><form id="workspace-form" class="workspace-create"><input id="workspace-name" maxlength="32" placeholder="New workspace name" aria-label="New workspace name" autocomplete="off"><button type="submit">Create</button></form><p class="palette-foot">Pinned tabs appear in every workspace. Manage names and colours in Settings → Workspaces.</p></section>`;
  }
  if (panel === 'palette') {
    const q = paletteQuery.trim().toLowerCase();
    const items = [...[['Settings','settings'],['Downloads','downloads'],['New tab','new-tab'],['New private tab','private-tab'],['Find in page','find'],['History','history'],['Split view','split-view'],['Mute or unmute tab','mute-tab'],['Collapse or expand sidebar','toggle-sidebar'],['Immersive fullscreen','fullscreen']].map(([title, action]) => ({ kind: 'Action', title, detail: '', value: `action:${action}` })), ...state.workspaces.filter(w => w.id !== state.activeWorkspace).map(w => ({ kind: 'Workspace', title: `Switch to ${w.name}`, detail: '', value: `workspace:${w.id}` })), ...state.tabs.map(t => ({ kind: t.workspace === state.activeWorkspace || t.pinned ? 'Tab' : `Tab · ${state.workspaces.find(w => w.id === t.workspace)?.name || ''}`, title: label(t), detail: t.url === 'jbrowser://home' ? 'JammyOS' : t.url, value: `tab:${t.id}` })), ...state.bookmarks.map(b => ({ kind: 'Bookmark', title: b.title, detail: b.url, value: `url:${b.url}` })), ...state.history.slice(0, 80).map(h => ({ kind: 'History', title: h.title, detail: h.url, value: `url:${h.url}` }))].filter(v => !q || `${v.title} ${v.detail}`.toLowerCase().includes(q)).slice(0, 10);
    return `<div class="scrim" data-action="dismiss"></div><section class="popover palette" aria-label="Floating navigation"><div class="palette-search">${icon('search', 19)}<input id="palette-input" aria-label="Search or enter address" autocomplete="off" placeholder="Search, enter address, or find a tab" value="${esc(paletteQuery)}"/><kbd>Esc</kbd></div><div class="results">${items.map(v => `<button class="result" data-result="${esc(v.value)}"><span><strong>${esc(v.title)}</strong><small>${esc(v.detail)}</small></span><em>${v.kind}</em></button>`).join('') || '<p class="empty">Press Enter to search the web</p>'}</div><p class="palette-foot">Enter opens the address or search. Ctrl K opens this panel anywhere in browser chrome.</p></section>`;
  }
  if (panel === 'downloads') return `<section class="popover library downloads-panel" aria-label="Downloads"><header><h2>Downloads</h2>${button('dismiss', 'Close')}</header><div class="download-list">${downloadItems.map(item => `<div class="download-item"><span class="download-icon">${icon('downloads', 17)}</span><div class="download-info"><strong title="${esc(item.filename)}">${esc(item.filename)}</strong><small>${item.status === 'active' ? `${bytes(item.receivedBytes)}${item.totalBytes > 0 ? ` of ${bytes(item.totalBytes)}` : ''}${item.speedBps ? ` · ${bytes(item.speedBps)}/s` : ''}` : item.status === 'completed' ? 'Completed' : 'Failed or cancelled'}</small>${item.status === 'active' && item.totalBytes > 0 ? `<progress max="${item.totalBytes}" value="${item.receivedBytes}" aria-label="Download progress"></progress>` : ''}<div class="download-actions">${item.status === 'active' ? `<button data-download-action="cancel" data-download-id="${item.id}">Cancel</button>` : item.status === 'completed' ? `<button data-download-action="open" data-download-id="${item.id}">Open file</button><button data-download-action="folder" data-download-id="${item.id}">Show in folder</button>` : ''}</div></div></div>`).join('') || '<p class="empty">No downloads this session.</p>'}</div><button class="download-settings-link" data-action="download-settings">Download settings</button></section>`;
  const list = panel === 'bookmarks' ? state.bookmarks : state.history;
  return `<div class="scrim" data-action="dismiss"></div><section class="popover library" aria-label="${panel}"><header><h2>${panel === 'bookmarks' ? 'Bookmarks' : 'History'}</h2>${button('dismiss', 'Close')}</header><div class="results">${list.slice(0, 150).map(v => `<button class="result" data-open="${esc(v.url)}"><span><strong>${esc(v.title)}</strong><small>${esc(v.url)}</small></span></button>`).join('') || '<p class="empty">Nothing here yet.</p>'}</div></section>`;
}
function settingSelect(id: string, labelText: string, choices: [string, string][], value: string, detail = ''): string {
  return `<label class="setting-row" data-searchable="${esc(labelText + ' ' + detail)}"><span><strong>${labelText}</strong>${detail ? `<small>${detail}</small>` : ''}</span><select id="${id}" aria-label="${labelText}">${choices.map(([v, name]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
}
function settingCheck(id: string, labelText: string, value: boolean, detail = ''): string {
  return `<label class="setting-row" data-searchable="${esc(labelText + ' ' + detail)}"><span><strong>${labelText}</strong>${detail ? `<small>${detail}</small>` : ''}</span><input id="${id}" type="checkbox" ${value ? 'checked' : ''}></label>`;
}
function settingRange(id: string, labelText: string, value: number, min: number, max: number, unit = 'px'): string {
  return `<label class="setting-row"><span><strong>${labelText}</strong><small data-range-value="${id}">${value}${unit}</small></span><input id="${id}" type="range" min="${min}" max="${max}" value="${value}"></label>`;
}
function settingColor(id: string, labelText: string, value: string, fallback: string): string {
  return `<div class="setting-row"><span><strong>${labelText}</strong><small>${value ? value.toUpperCase() : 'Follows theme'}</small></span><span class="inline-actions"><input id="${id}" type="color" aria-label="${labelText}" value="${esc(value || fallback)}"><button data-reset-color="${id}" ${value ? '' : 'disabled'} aria-label="Reset ${labelText} to theme default">Reset</button></span></div>`;
}
function toolbarEditor(p: Preferences): string {
  const labels: Record<string, string> = { back: 'Back', forward: 'Forward', reload: 'Reload / stop', star: 'Bookmark', downloads: 'Downloads', home: 'JammyOS home', menu: 'Browser menu' };
  return `<div class="toolbar-editor">${p.toolbarButtons.map((id, index) => `<div class="toolbar-editor-row"><span class="toolbar-editor-icon">${icon(id === 'reload' ? 'reload' : id, 15)}</span><strong>${labels[id]}</strong><label class="toolbar-visibility"><input type="checkbox" data-toolbar-visible="${id}" ${p.toolbarHidden.includes(id) ? '' : 'checked'}> Show</label><select data-toolbar-zone="${id}" aria-label="${labels[id]} position"><option value="start" ${p.toolbarZones[id] === 'start' ? 'selected' : ''}>Before address</option><option value="end" ${p.toolbarZones[id] !== 'start' ? 'selected' : ''}>After address</option></select><button data-toolbar-move="up" data-toolbar-id="${id}" aria-label="Move ${labels[id]} earlier" ${index === 0 ? 'disabled' : ''}>↑</button><button data-toolbar-move="down" data-toolbar-id="${id}" aria-label="Move ${labels[id]} later" ${index === p.toolbarButtons.length - 1 ? 'disabled' : ''}>↓</button></div>`).join('')}</div>`;
}
async function refreshCache(): Promise<void> {
  try { cacheBytes = await invoke<number>('cache_size'); } catch { cacheBytes = null; }
  if (panel === 'settings' && settingsSection === 'Storage') render();
}
async function refreshExtensions(): Promise<void> {
  installedExtensionsError = '';
  try { installedExtensions = await invoke<InstalledExtension[]>('list_extensions'); }
  catch (error) { installedExtensions = null; installedExtensionsError = String(error); }
  if (panel === 'settings' && settingsSection === 'Extensions') render();
}
function settingsContent(): string {
  const p = state.preferences || defaults;
  switch (settingsSection) {
    case 'General': return `<h1>General</h1><p class="section-intro">The essentials for your everyday browsing.</p>${settingSelect('engine', 'Address bar search', [['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']], p.searchEngine)}<div class="setting-row"><span><strong>Browser preferences</strong><small>Export appearance and bookmarks as JSON. Passwords and cookies are excluded.</small></span><span class="inline-actions"><button data-action="export">Export</button><button data-action="import">Import</button></span></div><input id="import-file" type="file" accept="application/json,.json" hidden>`;
    case 'Appearance': {
      const dark = state.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      return `<h1>Appearance</h1><p class="section-intro">Shape the browser without adding permanent chrome.</p><div class="material-preview" aria-label="Live browser material preview"><div class="preview-title"><span class="preview-mark"></span><span class="preview-tab">Preview tab</span><span class="preview-window">−　□　×</span></div><div class="preview-toolbar"><span>‹　›　↻</span><span class="preview-address">jbrowser://appearance</span><span>☆　↓　☰</span></div></div>
        <h2 class="settings-group-title">Presets</h2><div class="preset-actions">${PRESET_BUTTONS}</div>
        ${settingSelect('theme','Colour scheme',[['system','Follow Windows'],['light','Light'],['dark','Dark']],state.theme)}${settingSelect('material','Material',[['liquid','Liquid Glass'],['frosted','Frosted Glass'],['native','Native-inspired'],['minimal','Minimal Solid']],p.material)}${settingSelect('glass','Effects intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass)}${settingSelect('density','Interface density',[['compact','Compact'],['comfortable','Comfortable']],p.density)}
        <h2 class="settings-group-title">Colours</h2><div class="swatch-row" role="group" aria-label="Quick accent colours"><span>Quick accent</span>${ACCENT_SWATCHES}</div>${settingColor('accent','Accent colour',p.accent,'#637db0')}${settingColor('backgroundColor','Browser background',p.backgroundColor,dark ? '#202630' : '#edf1f6')}${settingColor('toolbarColor','Toolbar',p.toolbarColor,dark ? '#2a323f' : '#fafbfd')}${settingColor('activeTabColor','Active tab',p.activeTabColor,dark ? '#364254' : '#fafbfd')}${settingColor('inactiveTabColor','Inactive tab',p.inactiveTabColor,dark ? '#202630' : '#edf1f6')}${settingColor('textColor','Text',p.textColor,dark ? '#e7ebf2' : '#263247')}${settingColor('glassTint','Glass tint',p.glassTint,'#b9cbe4')}
        <h2 class="settings-group-title">Material</h2>${settingRange('transparency','Transparency',p.transparency,0,75,'%')}${settingRange('blur','Background diffusion',p.blur,0,36)}${settingRange('reflection','Edge reflection',p.reflection,0,100,'%')}${settingRange('borderOpacity','Border opacity',p.borderOpacity,0,100,'%')}${settingRange('shadowIntensity','Shadow depth',p.shadowIntensity,0,100,'%')}${settingRange('cornerRadius','Corner radius',p.cornerRadius,0,20)}
        <h2 class="settings-group-title">Dimensions</h2>${settingRange('toolbarHeight','Toolbar height',p.toolbarHeight,30,54)}${settingRange('tabHeight','Tab height',p.tabHeight,24,40)}${settingRange('tabWidth','Maximum tab width',p.tabWidth,90,260)}${settingRange('iconSize','Icon size',p.iconSize,14,22)}${settingRange('sidebarWidth','Sidebar width',p.sidebarWidth,180,320)}${settingRange('addressWidth','Address bar width',p.addressWidth,320,900)}${settingRange('addressHeight','Address bar height',p.addressHeight,24,40)}
        <h2 class="settings-group-title">Type and motion</h2>${settingSelect('fontFamily','Interface font',[['Segoe UI Variable','Segoe UI Variable'],['Segoe UI','Segoe UI'],['Arial','Arial'],['Calibri','Calibri'],['Verdana','Verdana'],['Georgia','Georgia']],p.fontFamily)}${settingRange('fontSize','Font size',p.fontSize,11,17)}${settingCheck('animation','Interface animation',p.animation)}${settingRange('animationSpeed','Animation speed',p.animationSpeed,50,200,'%')}
        <h2 class="settings-group-title">Toolbar editor</h2><p class="fine-print">Arrange buttons before or after the address field. Hidden buttons remain available through shortcuts or the command palette.</p>${toolbarEditor(p)}
        <h2 class="settings-group-title">Interface CSS</h2><p class="fine-print">Applies to JBrowser controls only. External sites never receive this stylesheet. Direct URL and import rules are rejected.</p><textarea id="customCss" spellcheck="false" aria-label="Custom browser interface CSS" placeholder="/* Browser chrome CSS */">${esc(p.customCss)}</textarea><div class="inline-actions css-actions"><button data-action="save-css">Save CSS</button><button data-action="reset-css">Clear CSS</button></div>`;
    }
    case 'Tabs and layouts': return `<h1>Tabs and layouts</h1><p class="section-intro">Keep the controls close, or give pages more room.</p>${settingSelect('layout','Tab layout',[['horizontal','Tabs in title bar'],['vertical','Vertical sidebar']],p.layout)}${settingCheck('showAddress','Show address bar',p.showAddress,'When hidden, use floating navigation with Ctrl K or the search button.')}${settingCheck('showFullUrl','Show full web address',p.showFullUrl,'When off, the address bar shows only the site name until you click it.')}
      <h2 class="settings-group-title">Sidebar</h2>${settingCheck('compactSidebar','Compact sidebar',p.compactSidebar,'Vertical layout only. Shows tab icons in a narrow rail. Toggle with Ctrl Shift E.')}${p.layout === 'vertical' && !p.compactSidebar ? `<label class="setting-row"><span><strong>Sidebar width</strong><small>${p.sidebarWidth} pixels</small></span><input id="sidebarWidth" type="range" min="180" max="320" step="8" value="${p.sidebarWidth}"></label>` : ''}
      <h2 class="settings-group-title">Page</h2>${settingSelect('pageInset','Page frame',[['0','Edge to edge'],['4','Floating, narrow'],['8','Floating'],['12','Floating, wide']],String(p.pageInset),'A floating frame leaves a margin of browser material around the page.')}`;
    case 'Privacy and security': return `<h1>Privacy and security</h1><p class="section-intro">Protection in the network path, with per-site control.</p>${settingCheck('blockingEnabled','Block ads and trackers',p.blockingEnabled,'Uses EasyList and EasyPrivacy to intercept WebView2 requests.')}${settingSelect('trackingPrevention','WebView2 tracking prevention',[['off','Off'],['basic','Basic'],['balanced','Balanced'],['strict','Strict']],p.trackingPrevention,'Microsoft\'s built-in protection. It limits known trackers\' cookies and storage. Strict can break some sign-ins.')}
      <div class="setting-row"><span><strong>Filter lists</strong><small>Bundled EasyList and EasyPrivacy; update only when requested.</small></span><button data-action="update-filters">Update now</button></div><div class="info-row"><strong>Requests blocked</strong><p>${displayBlockedRequests} requests blocked by JBrowser. Counts increase only when a WebView2 request receives a blocking response.</p></div><div class="info-row"><strong>Private tabs</strong><p>Private tabs use an isolated incognito profile and are excluded from JBrowser history and session storage.</p></div><div class="info-row"><strong>HTTPS-first address entry</strong><p>Addresses without a scheme open with HTTPS. Site-controlled redirects are handled by WebView2.</p></div><div class="info-row"><strong>Limits</strong><p>Tracking prevention restricts known trackers' cookies and storage, but WebView2 offers no general third-party cookie switch. Cosmetic filtering is not available. WebView2 may make runtime network requests outside JBrowser's filter path.</p></div>`;
    case 'Search engines': return `<h1>Search engines</h1><p class="section-intro">Choose where address bar searches go.</p>${settingSelect('engine','Default search engine',[['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']],p.searchEngine)}`;
    case 'Website permissions': return `<h1>Website permissions</h1><p class="section-intro">Device access is blocked by default. Change an origin here or beside the address bar.</p>${Object.entries(state.permissions).map(([site, settings]) => `<div class="permission-site"><strong>${esc(site)}</strong>${permissionKinds.map(([kind, title]) => `<label><span>${title}</span><select data-permission="${kind}" data-origin="${esc(site)}" aria-label="${title} for ${esc(site)}"><option value="block" ${!settings[kind] || settings[kind] === 'block' ? 'selected' : ''}>Block</option><option value="ask" ${settings[kind] === 'ask' ? 'selected' : ''}>Ask</option><option value="allow" ${settings[kind] === 'allow' ? 'selected' : ''}>Allow</option></select></label>`).join('')}</div>`).join('') || '<p class="fine-print">No site exceptions yet. Open a site and use its information button to add one.</p>'}`;
    case 'Extensions': {
      const installed = installedExtensions === null
        ? `<p class="fine-print">${esc(installedExtensionsError || 'Checking the normal browsing profile…')}</p>`
        : installedExtensions.length
          ? `<div class="extension-list">${installedExtensions.map(extension => `<div class="extension-item ${extension.enabled ? '' : 'is-off'}"><span class="extension-badge">${esc((extension.name || '?').charAt(0).toUpperCase())}</span><div class="extension-info"><strong>${esc(extension.name || 'Unnamed extension')}</strong><p>${extension.enabled ? 'On' : 'Off'} · <code>${esc(extension.id)}</code></p></div><div class="extension-actions"><button data-action="remove-extension" data-extension-id="${esc(extension.id)}" class="quiet-button">Remove</button><input type="checkbox" class="switch" role="switch" data-extension-toggle="${esc(extension.id)}" aria-label="${esc(extension.name || 'Extension')} enabled" ${extension.enabled ? 'checked' : ''}></div></div>`).join('')}</div>`
          : '<p class="fine-print">No extensions are installed in the normal browsing profile.</p>';
      return `<h1>Extensions</h1><p class="section-intro">Load and review compatible unpacked Chrome extensions from local folders.</p><div class="setting-row"><span><strong>Installed extensions</strong><small>Only extensions in the normal browsing profile appear here.</small></span><button data-action="refresh-extensions">Refresh</button></div>${installed}<div class="setting-row"><span><strong>Load unpacked extension</strong><small>Select a folder containing manifest.json. JBrowser previews its requested permissions before installation.</small></span><button data-action="load-unpacked">Load Unpacked Extension</button></div><p class="fine-print">Open a normal website tab first. Extensions stay in their original folders and persist in the normal WebView2 profile. They do not run in private tabs, JammyOS or JBrowser settings. WebView2 does not provide Chrome's extension toolbar UI.</p>`;
    }
    case 'Productivity': return '<h1>Productivity</h1><p class="section-intro">Fast access without permanent clutter.</p><div class="info-row"><strong>Floating navigation</strong><p>Press Ctrl K to search open tabs in every workspace, bookmarks, history and browser actions, or type a web address.</p></div><div class="info-row"><strong>Split view</strong><p>Press Ctrl Shift S to show the current tab beside the next one, or right-click any tab and choose Open beside current tab. Press it again to leave split view.</p></div><div class="info-row"><strong>Tab audio</strong><p>Tabs playing sound show a speaker. Click it, or press Ctrl Shift M, to mute that tab.</p></div><div class="info-row"><strong>Picture-in-picture</strong><p>Right-click a video and choose Picture in picture. This is WebView2\'s own video menu.</p></div><div class="info-row"><strong>Recently closed tabs</strong><p>Reopen a tab from the browser menu or with Ctrl Shift T.</p></div>';
    case 'Workspaces': return `<h1>Workspaces</h1><p class="section-intro">Separate sets of tabs for different parts of your day. Pinned tabs stay visible in every workspace. Deleting a workspace moves its tabs to the first remaining one, so no tab is closed.</p><div class="workspace-editor">${state.workspaces.map(w => `<div class="workspace-edit-row ${w.id === state.activeWorkspace ? 'current' : ''}"><input type="color" data-ws-color="${w.id}" value="${esc(w.color)}" aria-label="${esc(w.name)} colour"><input class="ws-name-input" data-ws-name="${w.id}" value="${esc(w.name)}" maxlength="32" aria-label="Workspace name"><small>${state.tabs.filter(t => t.workspace === w.id && !t.pinned).length} tabs</small>${w.id === state.activeWorkspace ? '<span class="pill">Current</span>' : `<button data-workspace="${w.id}">Switch</button>`}<button class="quiet-button" data-ws-delete="${w.id}" ${state.workspaces.length <= 1 ? 'disabled' : ''}>Delete</button></div>`).join('')}</div><div class="inline-actions css-actions"><button data-action="new-workspace">New workspace</button></div><p class="fine-print">Switch with Ctrl Alt Left or Right, the workspace dots at the bottom of the vertical sidebar, or the workspace button at the left of the title bar.</p>`;
    case 'Performance': return `<h1>Performance</h1><p class="section-intro">Keep visual effects and background tabs economical.</p>${settingSelect('suspendMinutes','Put background tabs to sleep',[['0','Never'],['5','After 5 minutes'],['15','After 15 minutes'],['30','After 30 minutes'],['60','After 1 hour'],['120','After 2 hours']],String(p.suspendMinutes),'Sleeping tabs free CPU and some memory, and wake when selected. Tabs playing audio never sleep.')}${settingSelect('glass','Glass intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass)}${settingCheck('animation','Interface animation',p.animation)}<div class="info-row"><strong>How sleeping works</strong><p>JBrowser asks WebView2 to suspend hidden tabs after the delay. It uses a single timer that wakes only when a tab is due, with no constant polling. ${state.tabs.filter(t => t.suspended).length} tabs are asleep now.</p></div>`;
    case 'Storage': return `<h1>Storage</h1><p class="section-intro">Websites keep temporary files so pages load faster. Over time these can grow to many gigabytes.</p>
      <div class="storage-card ${cacheBusy ? 'busy' : ''}"><div class="storage-ring" aria-hidden="true">${icon('database', 26)}</div><div class="storage-info"><strong>${cacheBytes === null ? 'Measuring…' : bytes(cacheBytes)}</strong><span>Cache on disk (normal, private and home profiles)</span>${cacheResult ? `<span class="storage-result">${icon('check', 13)}${esc(cacheResult)}</span>` : ''}</div></div>
      <div class="setting-row"><span><strong>Clear cache</strong><small>Deletes cached images, scripts and shader files. Your logins, cookies, history, bookmarks and settings are not touched. Pages may load a little slower the first time afterwards.</small></span><span class="inline-actions">${cacheConfirm ? `<button data-action="clear-cache-cancel" ${cacheBusy ? 'disabled' : ''}>Cancel</button><button class="danger-button" data-action="clear-cache" ${cacheBusy ? 'disabled' : ''}>${cacheBusy ? 'Clearing…' : `Yes, clear ${cacheBytes === null ? 'cache' : bytes(cacheBytes)}`}</button>` : `<button data-action="refresh-cache" ${cacheBusy ? 'disabled' : ''}>Recalculate</button><button class="danger-button" data-action="clear-cache-ask" ${cacheBusy ? 'disabled' : ''}>${icon('trash', 14)}Clear cache</button>`}</span></div>
      <p class="fine-print">Tip: close extra tabs first for the best result. Files in use by open pages may be rebuilt immediately.</p>`;
    case 'Downloads': return '<h1>Downloads</h1><p class="section-intro">Current and completed downloads are available from the toolbar or Ctrl J.</p><div class="info-row"><strong>Destination</strong><p>WebView2 chooses the default Windows download location. JBrowser can open completed files and their containing folder.</p></div><div class="info-row"><strong>History</strong><p>The download list stays in memory for this session and is not included in settings export.</p></div>';
    case 'Keyboard shortcuts': return `<h1>Keyboard shortcuts</h1><p class="section-intro">Select a command, then press its new combination. Conflicts are rejected. Escape always closes overlays or fullscreen.</p>${shortcutLabels.map(([action, title]) => `<div class="shortcut-row"><span>${title}</span><button data-shortcut="${action}" aria-label="Change shortcut for ${title}">${capturingShortcut === action ? 'Press shortcut…' : prettyShortcut(p.shortcuts[action])}</button></div>`).join('')}<button class="shortcut-reset" data-action="reset-shortcuts">Restore defaults</button>`;
    case 'JammyOS': return '<h1>JammyOS</h1><p class="section-intro">Your original desktop home screen.</p><div class="info-row"><strong>Home and new tabs</strong><p>JammyOS source and assets are bundled unchanged. Its links open real JBrowser tabs.</p></div><div class="info-row"><strong>Configuration</strong><p>JammyOS has its own export inside its Settings panel. Browser export does not include JammyOS local storage.</p></div>';
    case 'Default browser': {
      const s = defaultStatus;
      const status = !s ? 'Checking registration…' : s.isDefault ? 'JBrowser is your default browser.' : s.registered && s.currentExecutable ? 'JBrowser is registered with Windows. Choose it in Default Apps to make it your default.' : s.registered ? 'JBrowser is registered to a different copy of the app. Register this copy to fix it.' : 'JBrowser is not registered with Windows yet.';
      return `<h1>Default browser</h1><p class="section-intro">Windows makes the final choice. JBrowser registers itself for web links and HTML files, then opens Default Apps so you can confirm.</p><div class="status-card ${s?.isDefault ? 'good' : ''}"><span class="status-dot"></span><p>${status}</p></div><div class="setting-row"><span><strong>Make JBrowser the default</strong><small>Registers this copy for HTTP, HTTPS, HTML and HTM for your Windows account, then opens Default Apps.</small></span><button data-action="make-default">Make default…</button></div><div class="setting-row"><span><strong>Default apps</strong><small>Open Windows settings without changing JBrowser's registration.</small></span><button data-action="default-browser">Open Windows Settings</button></div><p class="fine-print">JBrowser never writes your default choice directly. Installed builds repair a missing registration on startup.</p>`;
    }
    default: return '<h1>About JBrowser</h1><div class="about-mark"><img src="/icon128.png" alt="Original JammyOS logo"><div><strong>JBrowser</strong><span>Version 0.4.0 · Tauri 2 and WebView2</span></div></div><p class="section-intro">A personal Windows browser built around JammyOS. No JBrowser analytics or telemetry.</p><div class="info-row"><strong>Browser engine</strong><p>Microsoft WebView2. Runtime services and diagnostics are subject to Microsoft and Windows settings.</p></div>';
  }
}
function settingsMarkup(): string {
  const q = settingsQuery.trim().toLowerCase();
  const matches = sections.filter(s => !q || `${s} ${sectionTerms[s]}`.toLowerCase().includes(q));
  return `<div class="settings-page" role="main"><header class="settings-top"><div class="settings-brand"><img src="/icon128.png" alt=""> JBrowser <span>Settings</span></div><button class="icon-button" data-action="dismiss" aria-label="Close settings">${icon('close')}</button></header><div class="settings-layout"><nav class="settings-sidebar" aria-label="Settings sections"><div class="settings-search">${icon('search', 15)}<input id="settings-search" aria-label="Search settings" placeholder="Search settings" value="${esc(settingsQuery)}"></div><div class="settings-links">${matches.map(s => `<button data-section="${s}" class="${settingsSection === s ? 'selected' : ''}">${icon(sectionIcons[s] || 'sliders', 15)}<span>${s}</span></button>`).join('') || '<p class="empty">No matching sections</p>'}</div></nav><main class="settings-main" id="settings-content">${settingsContent()}</main></div></div>`;
}
async function updatePreference<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
  const preferences = { ...state.preferences, [key]: value };
  await call('set_preferences', { preferences });
}
async function createWorkspace(name: string): Promise<void> {
  const used = new Set(state.workspaces.map(w => w.color));
  const color = workspaceColors.find(c => !used.has(c)) || workspaceColors[state.workspaces.length % workspaceColors.length];
  if (await call<number>('create_workspace', { name, color }) !== undefined) { panel = 'none'; render(); announce(`Switched to ${name}`); }
}
async function cycleWorkspace(step: number): Promise<void> {
  if (state.workspaces.length < 2) return;
  const index = state.workspaces.findIndex(w => w.id === state.activeWorkspace);
  await call('switch_workspace', { id: state.workspaces[(index + step + state.workspaces.length) % state.workspaces.length].id });
}
async function openSection(section: string): Promise<void> {
  settingsSection = section; render();
  if (section === 'Extensions') { installedExtensions = null; render(); await refreshExtensions(); }
  if (section === 'Storage') { cacheConfirm = false; cacheResult = ''; render(); await refreshCache(); }
  if (section === 'Default browser') { defaultStatus = await invoke<DefaultStatus>('default_browser_status').catch(() => null); render(); }
}
async function openAddress(address: string): Promise<void> {
  panel = 'none'; paletteQuery = '';
  const tab = active();
  if (tab) await call('navigate', { id: tab.id, address });
  else await call('new_tab', { address });
  render();
}
async function handle(name: string, el?: HTMLElement): Promise<void> {
  const tab = active();
  if (name === 'plus' || name === 'home' || name === 'menu-new') { panel = 'none'; await call('new_tab'); }
  else if (name === 'back' || name === 'forward' || name === 'reload' || name === 'stop') { if (tab) await call('page_action', { id: tab.id, action: name }); }
  else if (name === 'star') { if (tab) await call('toggle_bookmark', { id: tab.id }); }
  else if (name === 'menu' || name === 'palette') { panel = panel === name ? 'none' : name; paletteQuery = ''; render(); }
  else if (name === 'menu-private') { panel = 'none'; await call('new_tab', { private: true }); }
  else if (name === 'menu-reopen') { panel = 'none'; await call('reopen_closed'); }
  else if (name === 'menu-bookmarks') { panel = 'bookmarks'; render(); }
  else if (name === 'menu-history') { panel = 'history'; render(); }
  else if (name === 'downloads') { downloadItems = await invoke<DownloadItem[]>('list_downloads').catch(() => downloadItems); downloads = downloadItems.filter(v => v.status === 'active').length; panel = panel === 'downloads' ? 'none' : 'downloads'; render(); }
  else if (name === 'site-info') {
    const site = origin(tab);
    if (site) { sitePermissions = await invoke<Record<string, string>>('get_site_permissions', { origin: site, private: !!tab?.private }).catch(() => ({})); panel = 'site-info'; render(); }
  }
  else if (name === 'download-settings') { panel = 'settings'; settingsSection = 'Downloads'; render(); }
  else if (name === 'update-filters') { const message = await call<string>('update_filter_lists'); if (message) announce(message); }
  else if (name === 'save-css') { await updatePreference('customCss', document.querySelector<HTMLTextAreaElement>('#customCss')?.value || ''); announce('Interface CSS saved'); }
  else if (name === 'reset-css') { await updatePreference('customCss', ''); }
  else if (name === 'reset-shortcuts') { capturingShortcut = null; await updatePreference('shortcuts', { ...defaults.shortcuts }); }
  else if (name === 'menu-settings') { panel = 'settings'; settingsSection = 'General'; settingsQuery = ''; render(); }
  else if (name === 'menu-extensions') { panel = 'settings'; settingsSection = 'Extensions'; settingsQuery = ''; installedExtensions = null; render(); await refreshExtensions(); }
  else if (name === 'refresh-cache') { cacheResult = ''; await refreshCache(); }
  else if (name === 'clear-cache-ask') { cacheConfirm = true; render(); }
  else if (name === 'clear-cache-cancel') { cacheConfirm = false; render(); }
  else if (name === 'clear-cache') {
    if (cacheBusy) return;
    cacheBusy = true; render();
    try {
      const report = await invoke<{ before: number; after: number; profiles: number }>('clear_cache');
      const freed = Math.max(0, report.before - report.after);
      cacheBytes = report.after;
      cacheResult = `Freed ${bytes(freed)}`;
      announce(cacheResult);
    } catch (error) { cacheResult = ''; announce(`Could not clear cache: ${error}`); }
    cacheBusy = false; cacheConfirm = false; render();
  }
  else if (name === 'refresh-extensions') { installedExtensions = null; render(); await refreshExtensions(); }
  else if (name === 'zoom-out' || name === 'zoom-in' || name === 'zoom-reset') { if (tab) await call('set_tab_zoom', { id: tab.id, delta: name === 'zoom-out' ? -0.1 : name === 'zoom-in' ? 0.1 : 0 }); }
  else if (name === 'fullscreen') { panel = 'none'; render(); await panelLayoutTask; await call('toggle_fullscreen'); }
  else if (name === 'win-minimize' || name === 'win-maximize' || name === 'win-close') await call('window_action', { action: name.slice(4) });
  else if (name === 'default-browser') await call('open_default_apps');
  else if (name === 'load-unpacked') {
    if (!state.tabs.some(t => !t.private && t.url !== 'jbrowser://home')) { announce('Open a normal website tab first'); return; }
    type Preview = { path: string; name: string; version: string; permissions: string[] };
    let preview: Preview;
    try { preview = await invoke<Preview>('pick_extension_folder'); } catch (error) { if (!String(error).includes('1223')) announce(String(error)); return; }
    const permissions = preview.permissions.length ? preview.permissions.join('\n') : 'No manifest permissions listed';
    if (!window.confirm(`Install ${preview.name} ${preview.version}?\n\nRequested permissions:\n${permissions}\n\nSource folder:\n${preview.path}`)) return;
    const id = await call<string>('load_unpacked_extension', { path: preview.path });
    if (id) { announce(`${preview.name} installed (${id})`); await refreshExtensions(); }
  }
  else if (name === 'remove-extension') {
    const extensionId = el?.dataset.extensionId;
    if (!extensionId) return;
    const extension = installedExtensions?.find(v => v.id === extensionId);
    if (!window.confirm(`Remove ${extension?.name || 'this extension'} from JBrowser? Its source folder stays on disk.`)) return;
    try { await invoke('remove_extension', { extensionId }); announce(`${extension?.name || 'Extension'} removed`); }
    catch (error) { announce(String(error)); }
    await refreshExtensions();
  }
  else if (name === 'split') { panel = 'none'; render(); await call('toggle_split', { partner: null }); }
  else if (name === 'mute') { panel = 'none'; render(); if (tab) await call('set_tab_muted', { id: tab.id, muted: !tab.muted }); }
  else if (name === 'workspaces') { panel = panel === 'workspaces' ? 'none' : 'workspaces'; render(); document.querySelector<HTMLInputElement>('#workspace-name')?.focus(); }
  else if (name === 'new-workspace') {
    if (panel !== 'workspaces' && panel !== 'settings') { panel = 'workspaces'; render(); }
    const input = document.querySelector<HTMLInputElement>('#workspace-name');
    if (input) input.focus(); else await createWorkspace(`Space ${state.workspaces.length + 1}`);
  }
  else if (name === 'collapse' || name === 'expand') await updatePreference('compactSidebar', name === 'collapse');
  else if (name === 'make-default') { await call('make_default_browser'); defaultStatus = await invoke<DefaultStatus>('default_browser_status').catch(() => null); render(); }
  else if (name === 'export') {
    const data = await call<object>('export_preferences');
    if (data) {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'JBrowser-preferences.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  else if (name === 'import') document.querySelector<HTMLInputElement>('#import-file')?.click();
  else if (name === 'dismiss') { panel = 'none'; render(); }
}
document.addEventListener('click', async e => {
  const target = e.target as HTMLElement;
  const shortcut = target.closest<HTMLElement>('[data-shortcut]');
  if (shortcut) { capturingShortcut = shortcut.dataset.shortcut!; render(); return; }
  const preset = target.closest<HTMLElement>('[data-preset]');
  if (preset) {
    const looks: Record<string, Partial<Preferences> & { theme: string }> = {
      day: { theme: 'light', material: 'liquid', accent: '#637db0', backgroundColor: '', toolbarColor: '', activeTabColor: '', inactiveTabColor: '', textColor: '', glassTint: '#b9cbe4', transparency: 18, blur: 18, reflection: 35, borderOpacity: 40, shadowIntensity: 35 },
      night: { theme: 'dark', material: 'liquid', accent: '#8ca8dc', backgroundColor: '', toolbarColor: '', activeTabColor: '', inactiveTabColor: '', textColor: '', glassTint: '#566e91', transparency: 24, blur: 20, reflection: 25, borderOpacity: 30, shadowIntensity: 45 },
      warm: { theme: 'light', material: 'frosted', accent: '#a56d49', backgroundColor: '#f2eee8', toolbarColor: '#faf7f2', activeTabColor: '#fffaf3', inactiveTabColor: '#ece5db', textColor: '#352f2a', glassTint: '#e1cbbb', transparency: 12, blur: 14, reflection: 27, borderOpacity: 40, shadowIntensity: 24 },
      slate: { theme: 'dark', material: 'native', accent: '#8ba6b2', backgroundColor: '#20282c', toolbarColor: '#293338', activeTabColor: '#344149', inactiveTabColor: '#222b30', textColor: '#e8eff1', glassTint: '#8ba6b2', transparency: 8, blur: 10, reflection: 16, borderOpacity: 26, shadowIntensity: 35 },
      aurora: { theme: 'dark', material: 'liquid', accent: '#35c9a5', backgroundColor: '#12201f', toolbarColor: '#1a2c2a', activeTabColor: '#244340', inactiveTabColor: '#14231f', textColor: '#e3f5f0', glassTint: '#35c9a5', transparency: 22, blur: 24, reflection: 30, borderOpacity: 30, shadowIntensity: 45 },
      rose: { theme: 'light', material: 'frosted', accent: '#d9667f', backgroundColor: '#f7e9ed', toolbarColor: '#fdf5f7', activeTabColor: '#fffafb', inactiveTabColor: '#f1dfe4', textColor: '#3a2630', glassTint: '#f0b8c6', transparency: 14, blur: 18, reflection: 32, borderOpacity: 36, shadowIntensity: 26 },
      forest: { theme: 'dark', material: 'native', accent: '#5f9d6a', backgroundColor: '#18201a', toolbarColor: '#212c24', activeTabColor: '#2d3d31', inactiveTabColor: '#1a231c', textColor: '#e6efe7', glassTint: '#5f9d6a', transparency: 10, blur: 12, reflection: 14, borderOpacity: 28, shadowIntensity: 38 },
      ember: { theme: 'dark', material: 'frosted', accent: '#e0884a', backgroundColor: '#241915', toolbarColor: '#30221c', activeTabColor: '#423026', inactiveTabColor: '#271c17', textColor: '#f6e9e0', glassTint: '#e0884a', transparency: 16, blur: 16, reflection: 22, borderOpacity: 30, shadowIntensity: 42 },
      oled: { theme: 'dark', material: 'minimal', accent: '#a98bff', backgroundColor: '#000000', toolbarColor: '#0b0b0d', activeTabColor: '#1c1c21', inactiveTabColor: '#050506', textColor: '#f2f2f5', glassTint: '#a98bff', transparency: 0, blur: 0, reflection: 6, borderOpacity: 24, shadowIntensity: 20 },
    };
    const { theme, ...appearance } = looks[preset.dataset.preset!] || looks.day;
    await call('set_theme', { theme }); await call('set_preferences', { preferences: { ...state.preferences, ...appearance } }); return;
  }
  const swatch = target.closest<HTMLElement>('[data-accent]');
  if (swatch) { await updatePreference('accent', swatch.dataset.accent!); return; }
  const resetColor = target.closest<HTMLElement>('[data-reset-color]');
  if (resetColor) { const id = resetColor.dataset.resetColor! as keyof Preferences; await updatePreference(id, (id === 'accent' ? defaults.accent : '') as never); return; }
  const move = target.closest<HTMLElement>('[data-toolbar-move]');
  if (move) {
    const order = [...state.preferences.toolbarButtons], index = order.indexOf(move.dataset.toolbarId!);
    const next = index + (move.dataset.toolbarMove === 'up' ? -1 : 1);
    if (index >= 0 && next >= 0 && next < order.length) { [order[index], order[next]] = [order[next], order[index]]; await updatePreference('toolbarButtons', order); }
    return;
  }
  const downloadAction = target.closest<HTMLElement>('[data-download-action]');
  if (downloadAction) { await call('download_action', { id: Number(downloadAction.dataset.downloadId), action: downloadAction.dataset.downloadAction }); return; }
  const close = target.closest<HTMLElement>('[data-close]');
  if (close) { e.stopPropagation(); await call('close_tab', { id: Number(close.dataset.close) }); return; }
  const section = target.closest<HTMLElement>('[data-section]');
  if (section) { await openSection(section.dataset.section!); return; }
  const mute = target.closest<HTMLElement>('[data-mute]');
  if (mute) { e.stopPropagation(); const t = state.tabs.find(v => v.id === Number(mute.dataset.mute)); if (t) await call('set_tab_muted', { id: t.id, muted: !t.muted }); return; }
  const wsButton = target.closest<HTMLElement>('[data-workspace]');
  if (wsButton) { if (panel === 'workspaces') { panel = 'none'; render(); } await call('switch_workspace', { id: Number(wsButton.dataset.workspace) }); return; }
  const wsDelete = target.closest<HTMLElement>('[data-ws-delete]');
  if (wsDelete) {
    const w = state.workspaces.find(v => v.id === Number(wsDelete.dataset.wsDelete));
    if (w && window.confirm(`Delete the workspace “${w.name}”? Its tabs move to ${state.workspaces.find(v => v.id !== w.id)?.name}.`)) await call('delete_workspace', { id: w.id });
    return;
  }
  const tabAction = target.closest<HTMLElement>('[data-tab-action]');
  if (tabAction) {
    const t = state.tabs.find(v => v.id === contextTab);
    const action = tabAction.dataset.tabAction;
    panel = 'none'; render();
    if (!t) return;
    if (action === 'pin') await call('pin_tab', { id: t.id });
    else if (action === 'duplicate') await call('new_tab', { address: t.url });
    else if (action === 'mute') await call('set_tab_muted', { id: t.id, muted: !t.muted });
    else if (action === 'split') await call('toggle_split', { partner: t.id });
    else if (action === 'move') await call('move_tab_to_workspace', { id: t.id, workspace: Number(tabAction.dataset.targetWorkspace) });
    else if (action === 'close') await call('close_tab', { id: t.id });
    return;
  }
  const act = target.closest<HTMLElement>('[data-action]');
  if (act) { await handle(act.dataset.action!, act); return; }
  const result = target.closest<HTMLElement>('[data-result]');
  if (result) {
    const value = result.dataset.result!;
    if (value.startsWith('tab:')) { panel = 'none'; await call('activate_tab', { id: Number(value.slice(4)) }); render(); }
    else if (value.startsWith('workspace:')) { panel = 'none'; render(); await call('switch_workspace', { id: Number(value.slice(10)) }); }
    else if (value.startsWith('action:')) { panel = 'none'; render(); await runShortcut(value.slice(7)); }
    else await openAddress(value.slice(4));
    return;
  }
  const open = target.closest<HTMLElement>('[data-open]');
  if (open) { panel = 'none'; await call('new_tab', { address: open.dataset.open }); render(); return; }
  const tab = target.closest<HTMLElement>('[data-tab]');
  if (tab) await call('activate_tab', { id: Number(tab.dataset.tab) });
});
document.addEventListener('mousedown', e => {
  if ((e.target as HTMLElement).closest('[data-drag]') && e.button === 0 && e.detail === 1) void call('window_action', { action: 'drag' });
});
document.addEventListener('dblclick', e => {
  if ((e.target as HTMLElement).closest('[data-drag]')) void call('window_action', { action: 'maximize' });
});
document.addEventListener('submit', async e => {
  if ((e.target as HTMLElement).id === 'workspace-form') {
    e.preventDefault();
    const name = document.querySelector<HTMLInputElement>('#workspace-name')?.value.trim();
    if (name) await createWorkspace(name);
    return;
  }
  if ((e.target as HTMLElement).id !== 'address-form') return;
  e.preventDefault(); await openAddress(document.querySelector<HTMLInputElement>('#address')!.value);
});
document.addEventListener('wheel', e => {
  const tabEl = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (!tabEl || e.ctrlKey) return;
  const t = state.tabs.find(v => v.id === Number(tabEl.dataset.tab));
  // Tabs that make no sound keep normal scrolling, so long tab lists still scroll.
  if (!t || t.url === 'jbrowser://home' || !(t.audible || t.muted || tabVolume(t) < 100 || (e.target as HTMLElement).closest('[data-mute]'))) return;
  e.preventDefault();
  wheelCarry += e.deltaY || e.deltaX;
  // One mouse-wheel notch (about 100 in WebView2) is 5%; touchpads add up smaller deltas.
  const steps = Math.trunc(wheelCarry / 100);
  if (!steps) return;
  wheelCarry -= steps * 100;
  setTabVolume(t, tabVolume(t) - steps * 5);
}, { passive: false });
document.addEventListener('input', e => {
  const target = e.target as HTMLInputElement;
  if (target.dataset.tabVolume) {
    const out = target.parentElement?.querySelector('[data-volume-output]');
    if (out) out.textContent = `${target.value}%`;
    return;
  }
  if (settingsSection === 'Appearance' && panel === 'settings') {
    const numeric: Record<string, string> = { transparency: '--glass-alpha', blur: '--glass-blur', reflection: '--glass-reflection', borderOpacity: '--border-opacity', shadowIntensity: '--shadow-opacity', cornerRadius: '--corner-radius', toolbarHeight: '--toolbar-height', tabHeight: '--tab-height', tabWidth: '--tab-max-width', iconSize: '--icon-size', sidebarWidth: '--sidebar-width', addressWidth: '--address-width', addressHeight: '--address-height', animationSpeed: '--motion-duration', fontSize: 'font-size' };
    const colors: Record<string, string> = { accent: '--accent', backgroundColor: '--surface', toolbarColor: '--toolbar-surface', activeTabColor: '--active-tab', inactiveTabColor: '--inactive-tab', textColor: '--text', glassTint: '--glass-tint' };
    if (colors[target.id]) document.documentElement.style.setProperty(colors[target.id], target.value);
    if (numeric[target.id]) {
      const n = Number(target.value); const key = numeric[target.id];
      const value = target.id === 'transparency' ? `${1 - n * ({ off: 0, low: .55, medium: 1, high: 1.3 }[state.preferences.glass]) / 100}` : target.id === 'blur' ? `${Math.round(n * ({ off: 0, low: .55, medium: 1, high: 1.3 }[state.preferences.glass]))}px` : target.id === 'reflection' || target.id === 'borderOpacity' ? `${n / 100}` : target.id === 'shadowIntensity' ? `${n / 250}` : target.id === 'animationSpeed' ? `${Math.round(14000 / n)}ms` : `${n}px`;
      if (key === 'font-size') document.documentElement.style.fontSize = value; else document.documentElement.style.setProperty(key, value);
      if (target.id === 'reflection') for (const [variable, factor] of [['--reflection-edge', .0045], ['--reflection-top', .0058], ['--reflection-tab', .0048], ['--reflection-address', .006], ['--reflection-popover', .0055]] as const) document.documentElement.style.setProperty(variable, `${n * factor}`);
      if (target.id === 'transparency') document.documentElement.style.setProperty('--popover-alpha', `${1 - n * ({ off: 0, low: .55, medium: 1, high: 1.3 }[state.preferences.glass]) / 320}`);
      if (target.id === 'shadowIntensity') document.documentElement.style.setProperty('--popover-shadow-opacity', `${n / 125}`);
      const unit = ['transparency','reflection','borderOpacity','shadowIntensity','animationSpeed'].includes(target.id) ? '%' : 'px';
      const label = document.querySelector<HTMLElement>(`[data-range-value="${target.id}"]`); if (label) label.textContent = `${n}${unit}`;
    }
    if (target.id === 'customCss') document.querySelector<HTMLStyleElement>('#interface-css')!.textContent = target.value;
  }
  if (target.id === 'palette-input') {
    paletteQuery = target.value;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    render();
    document.querySelector<HTMLInputElement>('#palette-input')?.setSelectionRange(start, end);
  }
  if (target.id === 'settings-search') {
    settingsQuery = target.value;
    const q = settingsQuery.trim().toLowerCase();
    const matches = sections.filter(s => !q || `${s} ${sectionTerms[s]}`.toLowerCase().includes(q));
    if (matches.length && !matches.includes(settingsSection)) settingsSection = matches[0];
    render();
    const input = document.querySelector<HTMLInputElement>('#settings-search');
    input?.focus(); input?.setSelectionRange(settingsQuery.length, settingsQuery.length);
  }
});
document.addEventListener('change', async e => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.tabVolume) {
    const t = state.tabs.find(v => v.id === Number(el.dataset.tabVolume));
    if (t) setTabVolume(t, Number(el.value), false);
    return;
  }
  if (el.dataset.extensionToggle) {
    const input = el as HTMLInputElement, extensionId = el.dataset.extensionToggle, enabled = input.checked;
    input.disabled = true;
    const name = installedExtensions?.find(v => v.id === extensionId)?.name || 'Extension';
    let ok = true;
    try { await invoke('set_extension_enabled', { extensionId, enabled }); }
    catch (error) { ok = false; announce(String(error)); }
    await refreshExtensions();
    // Built-in Microsoft components accept the request but stay on, so report the real state.
    const now = installedExtensions?.find(v => v.id === extensionId);
    if (ok) announce(now && now.enabled !== enabled ? `${name} is managed by WebView2 and stays ${now.enabled ? 'on' : 'off'}` : `${name} turned ${enabled ? 'on' : 'off'}`);
    return;
  }
  if (el.dataset.wsColor !== undefined || el.dataset.wsName !== undefined) {
    const id = Number(el.dataset.wsColor ?? el.dataset.wsName), w = state.workspaces.find(v => v.id === id);
    if (w) await call('update_workspace', { id, name: el.dataset.wsName !== undefined ? el.value.trim() || w.name : w.name, color: el.dataset.wsColor !== undefined ? el.value : w.color });
    return;
  }
  if (el.id === 'compactSidebar' || el.id === 'showFullUrl') { await updatePreference(el.id, (el as HTMLInputElement).checked); return; }
  if (el.id === 'pageInset' || el.id === 'suspendMinutes') { await updatePreference(el.id, Number(el.value)); return; }
  if (el.id === 'trackingPrevention') { await updatePreference('trackingPrevention', el.value as Preferences['trackingPrevention']); return; }
  if (el.dataset.toolbarVisible) { const id = el.dataset.toolbarVisible; await updatePreference('toolbarHidden', (el as HTMLInputElement).checked ? state.preferences.toolbarHidden.filter(v => v !== id) : [...state.preferences.toolbarHidden.filter(v => v !== id), id]); return; }
  if (el.dataset.toolbarZone) { await updatePreference('toolbarZones', { ...state.preferences.toolbarZones, [el.dataset.toolbarZone]: el.value as 'start' | 'end' }); return; }
  if (el.dataset.permission) {
    const tab = active(); const site = el.dataset.origin || origin(tab); const isPrivate = !el.dataset.origin && !!tab?.private;
    if (site) { await call('set_site_permission', { origin: site, kind: el.dataset.permission, value: el.value, private: isPrivate }); if (panel === 'site-info') sitePermissions[el.dataset.permission] = el.value; }
    return;
  }
  if (el.id === 'site-blocking') {
    const site = origin(active());
    if (site) await updatePreference('blockingExceptions', (el as HTMLInputElement).checked ? state.preferences.blockingExceptions.filter(v => v !== site) : [...state.preferences.blockingExceptions.filter(v => v !== site), site]);
    return;
  }
  if (el.id === 'theme') await call('set_theme', { theme: el.value });
  else if (el.id === 'material') await updatePreference('material', el.value as Preferences['material']);
  else if (el.id === 'layout') await updatePreference('layout', el.value as Preferences['layout']);
  else if (el.id === 'glass') await updatePreference('glass', el.value as Preferences['glass']);
  else if (el.id === 'density') await updatePreference('density', el.value as Preferences['density']);
  else if (el.id === 'engine') await updatePreference('searchEngine', el.value as Preferences['searchEngine']);
  else if (el.id === 'accent') await updatePreference('accent', el.value);
  else if (['backgroundColor','toolbarColor','activeTabColor','inactiveTabColor','textColor','glassTint'].includes(el.id)) await updatePreference(el.id as keyof Preferences, el.value as never);
  else if (['transparency','blur','reflection','borderOpacity','shadowIntensity','cornerRadius','toolbarHeight','tabHeight','tabWidth','fontSize','iconSize','animationSpeed','addressWidth','addressHeight'].includes(el.id)) await updatePreference(el.id as keyof Preferences, Number(el.value) as never);
  else if (el.id === 'fontFamily') await updatePreference('fontFamily', el.value);
  else if (el.id === 'sidebarWidth') await updatePreference('sidebarWidth', Number(el.value));
  else if (el.id === 'animation') await updatePreference('animation', (el as HTMLInputElement).checked);
  else if (el.id === 'showAddress') await updatePreference('showAddress', (el as HTMLInputElement).checked);
  else if (el.id === 'blockingEnabled') await updatePreference('blockingEnabled', (el as HTMLInputElement).checked);
  else if (el.id === 'import-file') {
    const file = (el as HTMLInputElement).files?.[0]; el.value = '';
    if (!file) return;
    if (file.size > 1_000_000) { announce('Settings file is too large'); return; }
    try { await invoke('import_preferences', { payload: JSON.parse(await file.text()) as unknown }); announce('Browser preferences imported'); }
    catch (error) { announce(`Import failed: ${String(error)}`); }
  }
});
document.addEventListener('dragstart', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (tab) { dragged = Number(tab.dataset.tab); e.dataTransfer?.setData('text/plain', String(dragged)); }
});
document.addEventListener('dragover', e => { if ((e.target as HTMLElement).closest('[data-tab]')) e.preventDefault(); });
document.addEventListener('drop', async e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (tab && dragged !== null) { e.preventDefault(); await call('move_tab', { id: dragged, to: state.tabs.findIndex(t => t.id === Number(tab.dataset.tab)) }); }
  dragged = null;
});
document.addEventListener('contextmenu', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (!tab) return;
  e.preventDefault();
  // The page WebView sits above browser chrome, so tab actions open in the reserved menu rail
  // rather than as a cursor popup that the page would cover.
  contextTab = Number(tab.dataset.tab);
  panel = 'tab-menu'; render();
});
document.addEventListener('keydown', async e => {
  if (capturingShortcut) {
    e.preventDefault();
    if (e.key === 'Escape') { capturingShortcut = null; render(); return; }
    const chord = keyChord(e);
    if (!chord) return;
    const conflict = Object.entries(state.preferences.shortcuts).find(([action, value]) => action !== capturingShortcut && value === chord);
    if (conflict) { announce(`${prettyShortcut(chord)} is assigned to ${shortcutLabels.find(([action]) => action === conflict[0])?.[1] || conflict[0]}`); return; }
    const next = { ...state.preferences.shortcuts, [capturingShortcut]: chord };
    capturingShortcut = null; await updatePreference('shortcuts', next); return;
  }
  if (e.key === 'Escape') { if (panel !== 'none') { e.preventDefault(); panel = 'none'; render(); } else await call('exit_fullscreen'); return; }
  if (panel === 'find' && e.key === 'Enter') {
    e.preventDefault(); findQuery = document.querySelector<HTMLInputElement>('#find-input')?.value || '';
    if (findQuery && state.active) { panel = 'none'; render(); await panelLayoutTask; await call('find_in_page', { id: state.active, query: findQuery }); }
    return;
  }
  if (panel === 'palette' && e.key === 'Enter') {
    e.preventDefault();
    const query = document.querySelector<HTMLInputElement>('#palette-input')?.value.trim();
    if (query) await openAddress(query);
    return;
  }
  const chord = keyChord(e);
  const action = chord && Object.entries(state.preferences.shortcuts).find(([, value]) => value === chord)?.[0];
  if (action) { e.preventDefault(); await runShortcut(action); }
});
async function runShortcut(action: string): Promise<void> {
  if (['address','palette','find','downloads','history','bookmarks','settings'].includes(action)) await call('exit_fullscreen');
  if (action === 'fullscreen' && panel !== 'none') { panel = 'none'; render(); await panelLayoutTask; }
  const id = state.active;
  if (action === 'new-tab') await call('new_tab');
  else if (action === 'private-tab') await call('new_tab', { private: true });
  else if (action === 'restore-tab') await call('reopen_closed');
  else if (action === 'close-tab' && id) await call('close_tab', { id });
  else if ((action === 'next-tab' || action === 'previous-tab') && visibleTabs().length > 1) {
    const tabs = visibleTabs();
    const index = tabs.findIndex(tab => tab.id === id);
    const offset = action === 'next-tab' ? 1 : -1;
    await call('activate_tab', { id: tabs[(index + offset + tabs.length) % tabs.length].id });
  }
  else if (action === 'split-view') await call('toggle_split', { partner: null });
  else if (action === 'toggle-sidebar') { if (state.preferences.layout === 'vertical') await updatePreference('compactSidebar', !state.preferences.compactSidebar); else announce('The compact sidebar is available in the vertical tab layout'); }
  else if (action === 'mute-tab') { const t = active(); if (t) await call('set_tab_muted', { id: t.id, muted: !t.muted }); }
  else if (action === 'next-workspace' || action === 'previous-workspace') await cycleWorkspace(action === 'next-workspace' ? 1 : -1);
  else if (action === 'address') { if (state.preferences.showAddress) document.querySelector<HTMLInputElement>('#address')?.select(); else { panel = 'palette'; paletteQuery = ''; render(); } }
  else if (action === 'palette') { panel = 'palette'; paletteQuery = ''; render(); }
  else if (action === 'find') { panel = 'find'; render(); }
  else if (action === 'downloads') { downloadItems = await invoke<DownloadItem[]>('list_downloads').catch(() => downloadItems); panel = 'downloads'; render(); }
  else if (action === 'history' || action === 'bookmarks') { panel = action; render(); }
  else if (action === 'settings') { panel = 'settings'; settingsSection = 'General'; render(); }
  else if (action === 'bookmark' && id) await call('toggle_bookmark', { id });
  else if (['reload', 'back', 'forward'].includes(action) && id) await call('page_action', { id, action });
  else if (action === 'fullscreen') await call('toggle_fullscreen');
  else if (action === 'exit-fullscreen') await call('exit_fullscreen');
  else if (action.startsWith('zoom-') && id) await call('set_tab_zoom', { id, delta: action === 'zoom-in' ? 0.1 : action === 'zoom-out' ? -0.1 : 0 });
}
await listen<string>('browser-shortcut', e => { void runShortcut(e.payload); });
await listen<State>('browser-state', e => {
  state = e.payload;
  for (const [id, volume] of pendingVolume) { const t = state.tabs.find(v => v.id === id); if (!t || (!volumeSending.has(id) && t.volume === volume)) pendingVolume.delete(id); }
  displayBlockedRequests = Math.max(displayBlockedRequests, state.blockedRequests); render(); });
await listen<string>('privacy-blocked', () => { displayBlockedRequests++; if (panel === 'settings' && settingsSection === 'Privacy and security') render(); });
window.addEventListener('resize', () => {
  if (panel === 'menu') render();
});
await listen<DownloadItem[]>('downloads-state', e => { downloadItems = e.payload; downloads = downloadItems.filter(v => v.status === 'active').length; document.querySelector('[data-action="downloads"]')?.classList.toggle('has-downloads', downloads > 0); if (panel === 'downloads') render(); });
state = await invoke<State>('snapshot').catch(() => state);
displayBlockedRequests = state.blockedRequests;
render();
