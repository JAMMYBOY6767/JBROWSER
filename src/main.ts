import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './style.css';

type Tab = { id: number; url: string; title: string; pinned: boolean; private: boolean; loading: boolean; zoom: number; favicon?: string };
type Bookmark = { url: string; title: string };
type ClosedTab = { url: string; title: string; pinned: boolean };
type DownloadItem = { id: number; tabId: number; url: string; path: string; filename: string; receivedBytes: number; totalBytes: number; speedBps: number; status: 'active' | 'completed' | 'failed' };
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
};
type State = { tabs: Tab[]; active: number | null; nextId: number; bookmarks: Bookmark[]; history: Bookmark[]; recentlyClosed: ClosedTab[]; theme: string; preferences: Preferences; blockedRequests: number; permissions: Record<string, Record<string, string>> };
type Panel = 'none' | 'menu' | 'palette' | 'settings' | 'bookmarks' | 'history' | 'find' | 'downloads' | 'site-info';
const defaults: Preferences = { layout: 'horizontal', glass: 'medium', accent: '#637db0', density: 'compact', showAddress: true, sidebarWidth: 224, animation: true, searchEngine: 'duckduckgo', blockingEnabled: true, blockingExceptions: [],
  material: 'liquid', backgroundColor: '', toolbarColor: '', activeTabColor: '', inactiveTabColor: '', textColor: '', glassTint: '#b9cbe4', transparency: 18, blur: 18, reflection: 35, borderOpacity: 40, shadowIntensity: 35, cornerRadius: 7, toolbarHeight: 38, tabHeight: 27, tabWidth: 190, fontFamily: 'Segoe UI Variable', fontSize: 13, iconSize: 16, animationSpeed: 100, addressWidth: 660, addressHeight: 27,
  toolbarButtons: ['back','forward','reload','star','downloads','home','menu'], toolbarHidden: [], toolbarZones: { back: 'start', forward: 'start', reload: 'start', star: 'end', downloads: 'end', home: 'end', menu: 'end' }, customCss: '',
  shortcuts: { 'new-tab':'ctrl+t','close-tab':'ctrl+w','restore-tab':'ctrl+shift+t','private-tab':'ctrl+shift+n','next-tab':'ctrl+tab','previous-tab':'ctrl+shift+tab','address':'ctrl+l','palette':'ctrl+k','find':'ctrl+f','downloads':'ctrl+j','history':'ctrl+h','bookmark':'ctrl+d','reload':'ctrl+r','bookmarks':'ctrl+b','fullscreen':'f11','back':'alt+left','forward':'alt+right','zoom-in':'ctrl+equal','zoom-out':'ctrl+minus','zoom-reset':'ctrl+0','settings':'ctrl+comma' } };
let state: State = { tabs: [], active: null, nextId: 1, bookmarks: [], history: [], recentlyClosed: [], theme: 'system', preferences: defaults, blockedRequests: 0, permissions: {} };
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
let panelLayoutMode: Panel = 'none';
let panelLayoutTask: Promise<void> = Promise.resolve();
const sections = ['General', 'Appearance', 'Tabs and layouts', 'Privacy and security', 'Search engines', 'Website permissions', 'Extensions', 'Productivity', 'Workspaces', 'Performance', 'Downloads', 'Keyboard shortcuts', 'JammyOS', 'Default browser', 'About'];
const sectionTerms: Record<string, string> = {
  General: 'search preferences import export', Appearance: 'theme colour accent glass blur transparency density animation',
  'Tabs and layouts': 'tabs horizontal vertical sidebar address width', 'Privacy and security': 'private https cookies blockers history',
  Extensions: 'load unpacked extension folder manifest permissions',
  'Search engines': 'duckduckgo brave startpage google', 'Website permissions': 'camera microphone location',
  Productivity: 'floating navigation palette reopen', Workspaces: 'tab collections', Performance: 'animation glass memory webview',
  Downloads: 'files destination progress', 'Keyboard shortcuts': 'ctrl keys hotkeys', JammyOS: 'home desktop export',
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
  ,downloads: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v3h16v-3"/>'
};
function icon(name: string, size = 16): string { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`; }
function esc(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function active(): Tab | undefined { return state.tabs.find(t => t.id === state.active); }
function label(tab: Tab): string { try { return tab.title === tab.url ? new URL(tab.url).hostname : tab.title; } catch { return tab.title; } }
function host(tab?: Tab): string { try { return tab && tab.url !== 'jbrowser://home' ? new URL(tab.url).hostname : ''; } catch { return ''; } }
function origin(tab?: Tab): string { try { return tab && tab.url !== 'jbrowser://home' ? new URL(tab.url).origin : ''; } catch { return ''; } }
function bytes(value: number): string { if (value < 0) return 'Size unknown'; if (value < 1024) return `${value} B`; if (value < 1048576) return `${(value / 1024).toFixed(1)} KB`; if (value < 1073741824) return `${(value / 1048576).toFixed(1)} MB`; return `${(value / 1073741824).toFixed(1)} GB`; }
const permissionKinds: [string, string][] = [['microphone','Microphone'],['camera','Camera'],['location','Location'],['notifications','Notifications'],['clipboard','Clipboard read'],['fonts','Local fonts'],['sensors','Sensors'],['midi','MIDI SysEx'],['automatic-downloads','Automatic downloads']];
const shortcutLabels: [string, string][] = [['new-tab','New tab'],['close-tab','Close tab'],['restore-tab','Restore closed tab'],['private-tab','New private tab'],['next-tab','Next tab'],['previous-tab','Previous tab'],['address','Focus address'],['palette','Command palette'],['find','Find in page'],['downloads','Downloads'],['history','History'],['bookmark','Bookmark page'],['reload','Reload'],['bookmarks','Bookmarks'],['fullscreen','Fullscreen'],['back','Back'],['forward','Forward'],['zoom-in','Zoom in'],['zoom-out','Zoom out'],['zoom-reset','Reset zoom'],['settings','Settings']];
function prettyShortcut(value: string): string { return value.split('+').map(part => ({ ctrl:'Ctrl', shift:'Shift', alt:'Alt', tab:'Tab', left:'Left', right:'Right', equal:'=', minus:'−', comma:',', f11:'F11' } as Record<string,string>)[part] || part.toUpperCase()).join(' + '); }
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
function tabMarkup(t: Tab): string {
  const favicon = t.favicon?.startsWith('data:image/png;base64,') && t.favicon.length < 90_000 ? `<img src="${esc(t.favicon)}" alt="">` : '';
  const mark = t.url === 'jbrowser://home' ? '<img src="/icon128.png" alt="">' : t.private ? icon('shield', 13) : t.pinned ? favicon || `<span class="tab-monogram">${esc((host(t) || label(t)).charAt(0).toUpperCase())}</span>` : t.loading ? '<span class="spinner"></span>' : favicon || '<span class="site-dot"></span>';
  return `<div class="tab ${t.id === state.active ? 'active' : ''} ${t.pinned ? 'pinned' : ''}" role="tab" aria-selected="${t.id === state.active}" tabindex="${t.id === state.active ? 0 : -1}" draggable="true" data-tab="${t.id}" title="${esc(t.title)}"><span class="tab-mark">${mark}</span><span class="tab-title">${esc(label(t))}</span><button class="tab-close" data-close="${t.id}" aria-label="Close ${esc(label(t))}">${icon('close', 12)}</button></div>`;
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
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--sidebar-width', `${p.sidebarWidth}px`);
  root.style.setProperty('--menu-width', `${Math.max(120, Math.min(270, (innerWidth - (p.layout === 'vertical' ? p.sidebarWidth : 0)) * .42 - 14))}px`);
  root.style.setProperty('--download-rail-width', `${Math.min(430, Math.max(0, innerWidth - (p.layout === 'vertical' ? p.sidebarWidth : 0)) * .55)}px`);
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
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <div class="browser-chrome">
      <header class="titlebar">
        <div class="identity" data-drag="true"><img src="/icon128.png" alt=""><span>JBrowser</span></div>
        ${p.layout === 'horizontal' ? `<div class="tabs" role="tablist" aria-label="Browser tabs">${state.tabs.filter(t => t.pinned).map(tabMarkup).join('')}${state.tabs.filter(t => !t.pinned).map(tabMarkup).join('')}</div>${button('plus', 'New tab (Ctrl+T)', false, 'new-tab')}` : '<div class="title-drag" data-drag="true"></div>'}
        ${!p.showAddress ? `<button class="compact-search icon-button" data-action="palette" aria-label="Open navigation and search" title="Navigation and search (Ctrl+L)">${icon('search', 16)}</button>${button('site-info', 'Site information', !origin(tab))}${visibleButtons.map(id => toolbarButton(id, tab, starred)).join('')}` : ''}
        <div class="window-controls"><button data-action="win-minimize" aria-label="Minimize" title="Minimize">${icon('minimize', 15)}</button><button data-action="win-maximize" aria-label="Maximize or restore" title="Maximize or restore">${icon('maximize', 13)}</button><button class="window-close" data-action="win-close" aria-label="Close window" title="Close">${icon('close', 15)}</button></div>
      </header>
      ${p.showAddress ? `<div class="toolbar">
        <div class="navigation">${startButtons}</div>
        <form id="address-form" class="address-wrap"><button type="button" class="address-symbol site-indicator" data-action="site-info" aria-label="Site information and permissions" title="Site information and permissions" ${!origin(tab) ? 'disabled' : ''}>${icon(tab?.url === 'jbrowser://home' ? 'search' : 'lock', 14)}</button><input id="address" aria-label="Address and search" autocomplete="off" spellcheck="false" value="${esc(tab?.url === 'jbrowser://home' ? '' : tab?.url || '')}" placeholder="Search or enter address"/><span class="address-host">${esc(host(tab))}</span></form>
        <div class="toolbar-end">${endButtons}</div>
      </div>` : ''}
      ${p.layout === 'vertical' ? `<aside class="vertical-sidebar"><div class="sidebar-heading"><span>Tabs</span>${button('plus', 'New tab (Ctrl+T)')}</div>${state.tabs.some(t => t.pinned) ? `<div class="pinned-strip" role="tablist" aria-label="Pinned tabs">${state.tabs.filter(t => t.pinned).map(tabMarkup).join('')}</div>` : ''}<div class="vertical-tabs" role="tablist" aria-label="Browser tabs">${state.tabs.filter(t => !t.pinned).map(tabMarkup).join('')}</div><button class="sidebar-search" data-action="palette">${icon('search', 14)} Search tabs and history <kbd>Ctrl K</kbd></button></aside>` : ''}
    </div>
    ${panel !== 'none' ? panelMarkup() : ''}
    ${notice ? `<div class="notice" role="status">${esc(notice)}</div>` : ''}
  `;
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
  if (panel === 'menu') return `<section class="popover menu-popover" aria-label="Browser menu"><header class="menu-heading"><span>Browser menu</span><button data-action="dismiss" aria-label="Close browser menu">${icon('close', 13)}</button></header><button data-action="menu-new">New tab <kbd>Ctrl T</kbd></button><button data-action="menu-private">New private tab <kbd>Ctrl Shift N</kbd></button><button data-action="menu-reopen" ${state.recentlyClosed.length ? '' : 'disabled'}>Reopen closed tab <kbd>Ctrl Shift T</kbd></button><div class="menu-rule"></div><button data-action="menu-bookmarks">Bookmarks <kbd>Ctrl B</kbd></button><button data-action="menu-history">History <kbd>Ctrl H</kbd></button><button data-action="menu-settings">Settings</button><div class="menu-rule"></div><div class="menu-zoom"><span>Zoom</span><button data-action="zoom-out" aria-label="Zoom out">−</button><strong>${Math.round((active()?.zoom || 1) * 100)}%</strong><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-reset">Reset</button></div><button data-action="fullscreen">Fullscreen <kbd>F11</kbd></button></section>`;
  if (panel === 'palette') {
    const q = paletteQuery.trim().toLowerCase();
    const items = [...[['Settings','settings'],['Downloads','downloads'],['New tab','new-tab'],['Find in page','find'],['History','history']].map(([title, action]) => ({ kind: 'Action', title, detail: '', value: `action:${action}` })), ...state.tabs.map(t => ({ kind: 'Tab', title: label(t), detail: t.url, value: `tab:${t.id}` })), ...state.bookmarks.map(b => ({ kind: 'Bookmark', title: b.title, detail: b.url, value: `url:${b.url}` })), ...state.history.slice(0, 80).map(h => ({ kind: 'History', title: h.title, detail: h.url, value: `url:${h.url}` }))].filter(v => !q || `${v.title} ${v.detail}`.toLowerCase().includes(q)).slice(0, 10);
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
function settingsContent(): string {
  const p = state.preferences || defaults;
  switch (settingsSection) {
    case 'General': return `<h1>General</h1><p class="section-intro">The essentials for your everyday browsing.</p>${settingSelect('engine', 'Address bar search', [['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']], p.searchEngine)}<div class="setting-row"><span><strong>Browser preferences</strong><small>Export appearance and bookmarks as JSON. Passwords and cookies are excluded.</small></span><span class="inline-actions"><button data-action="export">Export</button><button data-action="import">Import</button></span></div><input id="import-file" type="file" accept="application/json,.json" hidden>`;
    case 'Appearance': {
      const dark = state.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      return `<h1>Appearance</h1><p class="section-intro">Shape the browser without adding permanent chrome.</p><div class="material-preview" aria-label="Live browser material preview"><div class="preview-title"><span class="preview-mark"></span><span class="preview-tab">Preview tab</span><span class="preview-window">−　□　×</span></div><div class="preview-toolbar"><span>‹　›　↻</span><span class="preview-address">jbrowser://appearance</span><span>☆　↓　☰</span></div></div>
        <h2 class="settings-group-title">Presets</h2><div class="preset-actions"><button data-preset="day">Clear daylight</button><button data-preset="night">Midnight ink</button><button data-preset="warm">Warm paper</button><button data-preset="slate">Quiet slate</button></div>
        ${settingSelect('theme','Colour scheme',[['system','Follow Windows'],['light','Light'],['dark','Dark']],state.theme)}${settingSelect('material','Material',[['liquid','Liquid Glass'],['frosted','Frosted Glass'],['native','Native-inspired'],['minimal','Minimal Solid']],p.material)}${settingSelect('glass','Effects intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass)}${settingSelect('density','Interface density',[['compact','Compact'],['comfortable','Comfortable']],p.density)}
        <h2 class="settings-group-title">Colours</h2>${settingColor('accent','Accent colour',p.accent,'#637db0')}${settingColor('backgroundColor','Browser background',p.backgroundColor,dark ? '#202630' : '#edf1f6')}${settingColor('toolbarColor','Toolbar',p.toolbarColor,dark ? '#2a323f' : '#fafbfd')}${settingColor('activeTabColor','Active tab',p.activeTabColor,dark ? '#364254' : '#fafbfd')}${settingColor('inactiveTabColor','Inactive tab',p.inactiveTabColor,dark ? '#202630' : '#edf1f6')}${settingColor('textColor','Text',p.textColor,dark ? '#e7ebf2' : '#263247')}${settingColor('glassTint','Glass tint',p.glassTint,'#b9cbe4')}
        <h2 class="settings-group-title">Material</h2>${settingRange('transparency','Transparency',p.transparency,0,75,'%')}${settingRange('blur','Background diffusion',p.blur,0,36)}${settingRange('reflection','Edge reflection',p.reflection,0,100,'%')}${settingRange('borderOpacity','Border opacity',p.borderOpacity,0,100,'%')}${settingRange('shadowIntensity','Shadow depth',p.shadowIntensity,0,100,'%')}${settingRange('cornerRadius','Corner radius',p.cornerRadius,0,20)}
        <h2 class="settings-group-title">Dimensions</h2>${settingRange('toolbarHeight','Toolbar height',p.toolbarHeight,30,54)}${settingRange('tabHeight','Tab height',p.tabHeight,24,40)}${settingRange('tabWidth','Maximum tab width',p.tabWidth,90,260)}${settingRange('iconSize','Icon size',p.iconSize,14,22)}${settingRange('sidebarWidth','Sidebar width',p.sidebarWidth,180,320)}${settingRange('addressWidth','Address bar width',p.addressWidth,320,900)}${settingRange('addressHeight','Address bar height',p.addressHeight,24,40)}
        <h2 class="settings-group-title">Type and motion</h2>${settingSelect('fontFamily','Interface font',[['Segoe UI Variable','Segoe UI Variable'],['Segoe UI','Segoe UI'],['Arial','Arial'],['Calibri','Calibri'],['Verdana','Verdana'],['Georgia','Georgia']],p.fontFamily)}${settingRange('fontSize','Font size',p.fontSize,11,17)}${settingCheck('animation','Interface animation',p.animation)}${settingRange('animationSpeed','Animation speed',p.animationSpeed,50,200,'%')}
        <h2 class="settings-group-title">Toolbar editor</h2><p class="fine-print">Arrange buttons before or after the address field. Hidden buttons remain available through shortcuts or the command palette.</p>${toolbarEditor(p)}
        <h2 class="settings-group-title">Interface CSS</h2><p class="fine-print">Applies to JBrowser controls only. External sites never receive this stylesheet. Direct URL and import rules are rejected.</p><textarea id="customCss" spellcheck="false" aria-label="Custom browser interface CSS" placeholder="/* Browser chrome CSS */">${esc(p.customCss)}</textarea><div class="inline-actions css-actions"><button data-action="save-css">Save CSS</button><button data-action="reset-css">Clear CSS</button></div>`;
    }
    case 'Tabs and layouts': return `<h1>Tabs and layouts</h1><p class="section-intro">Keep the controls close, or give pages more room.</p>${settingSelect('layout','Tab layout',[['horizontal','Tabs in title bar'],['vertical','Vertical sidebar']],p.layout)}${settingCheck('showAddress','Show address bar',p.showAddress,'When hidden, use floating navigation with Ctrl K or the search button.')}${p.layout === 'vertical' ? `<label class="setting-row"><span><strong>Sidebar width</strong><small>${p.sidebarWidth} pixels</small></span><input id="sidebarWidth" type="range" min="180" max="320" step="8" value="${p.sidebarWidth}"></label>` : ''}`;
    case 'Privacy and security': return `<h1>Privacy and security</h1><p class="section-intro">Protection in the network path, with per-site control.</p>${settingCheck('blockingEnabled','Block ads and trackers',p.blockingEnabled,'Uses EasyList and EasyPrivacy to intercept WebView2 requests.')}
      <div class="setting-row"><span><strong>Filter lists</strong><small>Bundled EasyList and EasyPrivacy; update only when requested.</small></span><button data-action="update-filters">Update now</button></div><div class="info-row"><strong>Requests blocked</strong><p>${displayBlockedRequests} requests blocked by JBrowser. Counts increase only when a WebView2 request receives a blocking response.</p></div><div class="info-row"><strong>Private tabs</strong><p>Private tabs use an isolated incognito profile and are excluded from JBrowser history and session storage.</p></div><div class="info-row"><strong>HTTPS-first address entry</strong><p>Addresses without a scheme open with HTTPS. Site-controlled redirects are handled by WebView2.</p></div><div class="info-row"><strong>Limits</strong><p>Third-party cookie controls and cosmetic filtering are not yet available. WebView2 may make runtime network requests outside JBrowser's filter path.</p></div>`;
    case 'Search engines': return `<h1>Search engines</h1><p class="section-intro">Choose where address bar searches go.</p>${settingSelect('engine','Default search engine',[['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']],p.searchEngine)}`;
    case 'Website permissions': return `<h1>Website permissions</h1><p class="section-intro">Device access is blocked by default. Change an origin here or beside the address bar.</p>${Object.entries(state.permissions).map(([site, settings]) => `<div class="permission-site"><strong>${esc(site)}</strong>${permissionKinds.map(([kind, title]) => `<label><span>${title}</span><select data-permission="${kind}" data-origin="${esc(site)}" aria-label="${title} for ${esc(site)}"><option value="block" ${!settings[kind] || settings[kind] === 'block' ? 'selected' : ''}>Block</option><option value="ask" ${settings[kind] === 'ask' ? 'selected' : ''}>Ask</option><option value="allow" ${settings[kind] === 'allow' ? 'selected' : ''}>Allow</option></select></label>`).join('')}</div>`).join('') || '<p class="fine-print">No site exceptions yet. Open a site and use its information button to add one.</p>'}`;
    case 'Extensions': return '<h1>Extensions</h1><p class="section-intro">Load a compatible unpacked Chrome extension from a local folder.</p><div class="setting-row"><span><strong>Load unpacked extension</strong><small>Select a folder containing manifest.json. JBrowser previews its requested permissions before installation.</small></span><button data-action="load-unpacked">Load Unpacked Extension</button></div><p class="fine-print">Open a normal website tab first. Extensions stay in their original folders and persist in the normal WebView2 profile. They do not run in private tabs, JammyOS or JBrowser settings. WebView2 does not provide Chrome’s extension toolbar UI.</p>';
    case 'Productivity': return '<h1>Productivity</h1><p class="section-intro">Fast access without permanent clutter.</p><div class="info-row"><strong>Floating navigation</strong><p>Press Ctrl K to search open tabs, bookmarks and history or type a web address.</p></div><div class="info-row"><strong>Recently closed tabs</strong><p>Reopen a tab from the browser menu or with Ctrl Shift T.</p></div>';
    case 'Workspaces': return '<h1>Workspaces</h1><p class="section-intro">Workspace collections are planned but not available yet.</p>';
    case 'Performance': return `<h1>Performance</h1><p class="section-intro">Keep visual effects economical.</p>${settingSelect('glass','Glass intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass)}${settingCheck('animation','Interface animation',p.animation)}<div class="info-row"><strong>WebView lifecycle</strong><p>Each open tab currently retains a WebView. Tab suspension is not available yet.</p></div>`;
    case 'Downloads': return '<h1>Downloads</h1><p class="section-intro">Current and completed downloads are available from the toolbar or Ctrl J.</p><div class="info-row"><strong>Destination</strong><p>WebView2 chooses the default Windows download location. JBrowser can open completed files and their containing folder.</p></div><div class="info-row"><strong>History</strong><p>The download list stays in memory for this session and is not included in settings export.</p></div>';
    case 'Keyboard shortcuts': return `<h1>Keyboard shortcuts</h1><p class="section-intro">Select a command, then press its new combination. Conflicts are rejected. Escape always closes overlays or fullscreen.</p>${shortcutLabels.map(([action, title]) => `<div class="shortcut-row"><span>${title}</span><button data-shortcut="${action}" aria-label="Change shortcut for ${title}">${capturingShortcut === action ? 'Press shortcut…' : prettyShortcut(p.shortcuts[action])}</button></div>`).join('')}<button class="shortcut-reset" data-action="reset-shortcuts">Restore defaults</button>`;
    case 'JammyOS': return '<h1>JammyOS</h1><p class="section-intro">Your original desktop home screen.</p><div class="info-row"><strong>Home and new tabs</strong><p>JammyOS source and assets are bundled unchanged. Its links open real JBrowser tabs.</p></div><div class="info-row"><strong>Configuration</strong><p>JammyOS has its own export inside its Settings panel. Browser export does not include JammyOS local storage.</p></div>';
    case 'Default browser': return '<h1>Default browser</h1><p class="section-intro">Windows controls the final choice.</p><div class="setting-row"><span><strong>Default apps</strong><small>Open Windows settings to choose handlers for web links and HTML files.</small></span><button data-action="default-browser">Open Windows Settings</button></div><p class="fine-print">On this Windows installation, JBrowser has not yet appeared as an available default despite registration. Your existing defaults remain unchanged.</p>';
    default: return '<h1>About JBrowser</h1><div class="about-mark"><img src="/icon128.png" alt="Original JammyOS logo"><div><strong>JBrowser</strong><span>Version 0.3.5 · Tauri 2 and WebView2</span></div></div><p class="section-intro">A personal Windows browser built around JammyOS. No JBrowser analytics or telemetry.</p><div class="info-row"><strong>Browser engine</strong><p>Microsoft WebView2. Runtime services and diagnostics are subject to Microsoft and Windows settings.</p></div>';
  }
}
function settingsMarkup(): string {
  const q = settingsQuery.trim().toLowerCase();
  const matches = sections.filter(s => !q || `${s} ${sectionTerms[s]}`.toLowerCase().includes(q));
  return `<div class="settings-page" role="main"><header class="settings-top"><div class="settings-brand"><img src="/icon128.png" alt=""> JBrowser <span>Settings</span></div><button class="icon-button" data-action="dismiss" aria-label="Close settings">${icon('close')}</button></header><div class="settings-layout"><nav class="settings-sidebar" aria-label="Settings sections"><div class="settings-search">${icon('search', 15)}<input id="settings-search" aria-label="Search settings" placeholder="Search settings" value="${esc(settingsQuery)}"></div><div class="settings-links">${matches.map(s => `<button data-section="${s}" class="${settingsSection === s ? 'selected' : ''}">${s}</button>`).join('') || '<p class="empty">No matching sections</p>'}</div></nav><main class="settings-main" id="settings-content">${settingsContent()}</main></div></div>`;
}
async function updatePreference<K extends keyof Preferences>(key: K, value: Preferences[K]): Promise<void> {
  const preferences = { ...state.preferences, [key]: value };
  await call('set_preferences', { preferences });
}
async function openAddress(address: string): Promise<void> {
  panel = 'none'; paletteQuery = '';
  const tab = active();
  if (tab) await call('navigate', { id: tab.id, address });
  else await call('new_tab', { address });
  render();
}
async function handle(name: string): Promise<void> {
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
    if (id) announce(`${preview.name} installed (${id})`);
  }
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
    };
    const { theme, ...appearance } = looks[preset.dataset.preset!] || looks.day;
    await call('set_theme', { theme }); await call('set_preferences', { preferences: { ...state.preferences, ...appearance } }); return;
  }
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
  if (section) { settingsSection = section.dataset.section!; render(); return; }
  const act = target.closest<HTMLElement>('[data-action]');
  if (act) { await handle(act.dataset.action!); return; }
  const result = target.closest<HTMLElement>('[data-result]');
  if (result) {
    const value = result.dataset.result!;
    if (value.startsWith('tab:')) { panel = 'none'; await call('activate_tab', { id: Number(value.slice(4)) }); render(); }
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
  if ((e.target as HTMLElement).id !== 'address-form') return;
  e.preventDefault(); await openAddress(document.querySelector<HTMLInputElement>('#address')!.value);
});
document.addEventListener('input', e => {
  const target = e.target as HTMLInputElement;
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
  const id = Number(tab.dataset.tab), selected = state.tabs.find(t => t.id === id);
  if (!selected) return;
  document.querySelector('.context-menu')?.remove();
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.style.left = `${Math.min(e.clientX, innerWidth - 190)}px`;
  menu.style.top = `${Math.min(e.clientY, innerHeight - 140)}px`;
  menu.innerHTML = `<button data-context="pin">${selected.pinned ? 'Unpin' : 'Pin'} tab</button><button data-context="duplicate">Duplicate tab</button><button data-context="close">Close tab</button>`;
  document.body.append(menu);
  const dismiss = () => { menu.remove(); document.removeEventListener('click', dismiss); };
  setTimeout(() => document.addEventListener('click', dismiss), 0);
  menu.addEventListener('click', async event => {
    const action = (event.target as HTMLElement).getAttribute('data-context');
    if (action === 'pin') await call('pin_tab', { id });
    if (action === 'duplicate') await call('new_tab', { address: selected.url });
    if (action === 'close') await call('close_tab', { id });
  });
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
  else if ((action === 'next-tab' || action === 'previous-tab') && state.tabs.length > 1) {
    const index = state.tabs.findIndex(tab => tab.id === id);
    const offset = action === 'next-tab' ? 1 : -1;
    await call('activate_tab', { id: state.tabs[(index + offset + state.tabs.length) % state.tabs.length].id });
  }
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
await listen<State>('browser-state', e => { state = e.payload; displayBlockedRequests = Math.max(displayBlockedRequests, state.blockedRequests); render(); });
await listen<string>('privacy-blocked', () => { displayBlockedRequests++; if (panel === 'settings' && settingsSection === 'Privacy and security') render(); });
window.addEventListener('resize', () => {
  if (panel === 'menu') render();
});
await listen<DownloadItem[]>('downloads-state', e => { downloadItems = e.payload; downloads = downloadItems.filter(v => v.status === 'active').length; document.querySelector('[data-action="downloads"]')?.classList.toggle('has-downloads', downloads > 0); if (panel === 'downloads') render(); });
state = await invoke<State>('snapshot').catch(() => state);
displayBlockedRequests = state.blockedRequests;
render();
