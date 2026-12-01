import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './style.css';

type Tab = { id: number; url: string; title: string; pinned: boolean; private: boolean; loading: boolean; zoom: number };
type Bookmark = { url: string; title: string };
type ClosedTab = { url: string; title: string; pinned: boolean };
type Preferences = {
  layout: 'horizontal' | 'vertical';
  glass: 'off' | 'low' | 'medium' | 'high';
  accent: string;
  density: 'compact' | 'comfortable';
  showAddress: boolean;
  sidebarWidth: number;
  animation: boolean;
  searchEngine: 'duckduckgo' | 'google' | 'brave' | 'startpage';
};
type State = { tabs: Tab[]; active: number | null; nextId: number; bookmarks: Bookmark[]; history: Bookmark[]; recentlyClosed: ClosedTab[]; theme: string; preferences: Preferences };
type Panel = 'none' | 'menu' | 'palette' | 'settings' | 'bookmarks' | 'history';
const defaults: Preferences = { layout: 'horizontal', glass: 'medium', accent: '#637db0', density: 'compact', showAddress: true, sidebarWidth: 224, animation: true, searchEngine: 'duckduckgo' };
let state: State = { tabs: [], active: null, nextId: 1, bookmarks: [], history: [], recentlyClosed: [], theme: 'system', preferences: defaults };
let panel: Panel = 'none';
let settingsSection = 'General';
let settingsQuery = '';
let paletteQuery = '';
let dragged: number | null = null;
let notice = '';
let downloads = 0;
let panelWasOpen = false;
const sections = ['General', 'Appearance', 'Tabs and layouts', 'Privacy and security', 'Search engines', 'Website permissions', 'Productivity', 'Workspaces', 'Performance', 'Downloads', 'Keyboard shortcuts', 'JammyOS', 'Default browser', 'About'];
const sectionTerms: Record<string, string> = {
  General: 'search preferences import export', Appearance: 'theme colour accent glass blur transparency density animation',
  'Tabs and layouts': 'tabs horizontal vertical sidebar address width', 'Privacy and security': 'private https cookies blockers history',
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
};
function icon(name: string, size = 16): string { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`; }
function esc(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function active(): Tab | undefined { return state.tabs.find(t => t.id === state.active); }
function label(tab: Tab): string { try { return tab.title === tab.url ? new URL(tab.url).hostname : tab.title; } catch { return tab.title; } }
function host(tab?: Tab): string { try { return tab && tab.url !== 'jbrowser://home' ? new URL(tab.url).hostname : ''; } catch { return ''; } }
function button(name: string, title: string, disabled = false, extra = ''): string { return `<button class="icon-button ${extra}" data-action="${name}" title="${title}" aria-label="${title}" ${disabled ? 'disabled' : ''}>${icon(name)}</button>`; }
async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
  try { return await invoke<T>(name, args); } catch (error) { announce(String(error)); return undefined; }
}
function announce(message: string): void {
  notice = message; render();
  setTimeout(() => { if (notice === message) { notice = ''; render(); } }, 3400);
}
function tabMarkup(t: Tab): string {
  const mark = t.loading ? '<span class="spinner"></span>' : t.private ? icon('shield', 13) : t.pinned ? icon('pin', 13) : t.url === 'jbrowser://home' ? '<img src="/icon128.png" alt="">' : '<span class="site-dot"></span>';
  return `<div class="tab ${t.id === state.active ? 'active' : ''} ${t.pinned ? 'pinned' : ''}" role="tab" aria-selected="${t.id === state.active}" tabindex="${t.id === state.active ? 0 : -1}" draggable="true" data-tab="${t.id}" title="${esc(t.title)}"><span class="tab-mark">${mark}</span><span class="tab-title">${esc(label(t))}</span><button class="tab-close" data-close="${t.id}" aria-label="Close ${esc(label(t))}">${icon('close', 12)}</button></div>`;
}
function render(): void {
  const p = state.preferences || defaults;
  const panelIsOpen = panel !== 'none';
  if (panelIsOpen !== panelWasOpen) { panelWasOpen = panelIsOpen; void call('set_panel_open', { open: panelIsOpen }); }
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  root.dataset.layout = p.layout;
  root.dataset.glass = p.glass;
  root.dataset.density = p.density;
  root.dataset.motion = p.animation ? 'on' : 'off';
  root.style.setProperty('--accent', p.accent);
  root.style.setProperty('--sidebar-width', `${p.sidebarWidth}px`);
  const tab = active();
  const starred = !!tab && state.bookmarks.some(b => b.url === tab.url);
  document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
    <div class="browser-chrome">
      <header class="titlebar">
        <div class="identity" data-drag="true"><img src="/icon128.png" alt=""><span>JBrowser</span></div>
        ${p.layout === 'horizontal' ? `<div class="tabs" role="tablist" aria-label="Browser tabs">${state.tabs.map(tabMarkup).join('')}</div>${button('plus', 'New tab (Ctrl+T)', false, 'new-tab')}` : '<div class="title-drag" data-drag="true"></div>'}
        <div class="window-controls"><button data-action="win-minimize" aria-label="Minimize" title="Minimize">${icon('minimize', 15)}</button><button data-action="win-maximize" aria-label="Maximize or restore" title="Maximize or restore">${icon('maximize', 13)}</button><button class="window-close" data-action="win-close" aria-label="Close window" title="Close">${icon('close', 15)}</button></div>
      </header>
      <div class="toolbar">
        <div class="navigation">${button('back', 'Back (Alt+Left)', !tab || tab.url === 'jbrowser://home')}${button('forward', 'Forward (Alt+Right)', !tab || tab.url === 'jbrowser://home')}${button(tab?.loading ? 'stop' : 'reload', tab?.loading ? 'Stop loading' : 'Reload (Ctrl+R)', !tab)}</div>
        ${p.showAddress ? `<form id="address-form" class="address-wrap"><span class="address-symbol">${icon(tab?.url === 'jbrowser://home' ? 'search' : 'lock', 14)}</span><input id="address" aria-label="Address and search" autocomplete="off" spellcheck="false" value="${esc(tab?.url === 'jbrowser://home' ? '' : tab?.url || '')}" placeholder="Search or enter address"/><span class="address-host">${esc(host(tab))}</span></form>` : `<button class="floating-trigger" data-action="palette" aria-label="Open floating search"> ${icon('search', 15)} <span>${esc(host(tab) || 'Search or enter address')}</span><kbd>Ctrl K</kbd></button>`}
        <div class="toolbar-end"><button class="icon-button ${starred ? 'is-starred' : ''}" data-action="star" aria-label="${starred ? 'Remove bookmark' : 'Bookmark this page'}" title="Bookmark this page" ${!tab || tab.url === 'jbrowser://home' ? 'disabled' : ''}>${icon('star')}</button>${button('home', 'JammyOS home')}${button('menu', 'Browser menu')}${downloads ? `<span class="download-dot" title="${downloads} downloads">${downloads}</span>` : ''}</div>
      </div>
      ${p.layout === 'vertical' ? `<aside class="vertical-sidebar"><div class="sidebar-heading"><span>Tabs</span>${button('plus', 'New tab (Ctrl+T)')}</div><div class="vertical-tabs" role="tablist" aria-label="Browser tabs">${state.tabs.map(tabMarkup).join('')}</div><button class="sidebar-search" data-action="palette">${icon('search', 14)} Search tabs and history <kbd>Ctrl K</kbd></button></aside>` : ''}
    </div>
    ${panel !== 'none' ? panelMarkup() : ''}
    ${notice ? `<div class="notice" role="status">${esc(notice)}</div>` : ''}
  `;
  if (panel === 'palette') {
    const input = document.querySelector<HTMLInputElement>('#palette-input');
    input?.focus(); input?.setSelectionRange(input.value.length, input.value.length);
  }
}
function panelMarkup(): string {
  if (panel === 'settings') return settingsMarkup();
  if (panel === 'menu') return `<div class="scrim" data-action="dismiss"></div><section class="popover menu-popover" aria-label="Browser menu"><button data-action="menu-new">New tab <kbd>Ctrl T</kbd></button><button data-action="menu-private">New private tab <kbd>Ctrl Shift N</kbd></button><button data-action="menu-reopen" ${state.recentlyClosed.length ? '' : 'disabled'}>Reopen closed tab <kbd>Ctrl Shift T</kbd></button><div class="menu-rule"></div><button data-action="menu-bookmarks">Bookmarks <kbd>Ctrl B</kbd></button><button data-action="menu-history">History <kbd>Ctrl H</kbd></button><button data-action="menu-settings">Settings</button><div class="menu-rule"></div><div class="menu-zoom"><span>Zoom</span><button data-action="zoom-out" aria-label="Zoom out">−</button><strong>${Math.round((active()?.zoom || 1) * 100)}%</strong><button data-action="zoom-in" aria-label="Zoom in">+</button><button data-action="zoom-reset">Reset</button></div><button data-action="fullscreen">Fullscreen <kbd>F11</kbd></button></section>`;
  if (panel === 'palette') {
    const q = paletteQuery.trim().toLowerCase();
    const items = [...state.tabs.map(t => ({ kind: 'Tab', title: label(t), detail: t.url, value: `tab:${t.id}` })), ...state.bookmarks.map(b => ({ kind: 'Bookmark', title: b.title, detail: b.url, value: `url:${b.url}` })), ...state.history.slice(0, 80).map(h => ({ kind: 'History', title: h.title, detail: h.url, value: `url:${h.url}` }))].filter(v => !q || `${v.title} ${v.detail}`.toLowerCase().includes(q)).slice(0, 10);
    return `<div class="scrim" data-action="dismiss"></div><section class="popover palette" aria-label="Floating navigation"><div class="palette-search">${icon('search', 19)}<input id="palette-input" aria-label="Search or enter address" autocomplete="off" placeholder="Search, enter address, or find a tab" value="${esc(paletteQuery)}"/><kbd>Esc</kbd></div><div class="results">${items.map(v => `<button class="result" data-result="${esc(v.value)}"><span><strong>${esc(v.title)}</strong><small>${esc(v.detail)}</small></span><em>${v.kind}</em></button>`).join('') || '<p class="empty">Press Enter to search the web</p>'}</div><p class="palette-foot">Enter opens the address or search. Ctrl K opens this panel anywhere in browser chrome.</p></section>`;
  }
  const list = panel === 'bookmarks' ? state.bookmarks : state.history;
  return `<div class="scrim" data-action="dismiss"></div><section class="popover library" aria-label="${panel}"><header><h2>${panel === 'bookmarks' ? 'Bookmarks' : 'History'}</h2>${button('dismiss', 'Close')}</header><div class="results">${list.slice(0, 150).map(v => `<button class="result" data-open="${esc(v.url)}"><span><strong>${esc(v.title)}</strong><small>${esc(v.url)}</small></span></button>`).join('') || '<p class="empty">Nothing here yet.</p>'}</div></section>`;
}
function settingSelect(id: string, labelText: string, choices: [string, string][], value: string, detail = ''): string {
  return `<label class="setting-row" data-searchable="${esc(labelText + ' ' + detail)}"><span><strong>${labelText}</strong>${detail ? `<small>${detail}</small>` : ''}</span><select id="${id}" aria-label="${labelText}">${choices.map(([v, name]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
}
function settingCheck(id: string, labelText: string, value: boolean, detail = ''): string {
  return `<label class="setting-row" data-searchable="${esc(labelText + ' ' + detail)}"><span><strong>${labelText}</strong>${detail ? `<small>${detail}</small>` : ''}</span><input id="${id}" type="checkbox" ${value ? 'checked' : ''}></label>`;
}
function settingsContent(): string {
  const p = state.preferences || defaults;
  switch (settingsSection) {
    case 'General': return `<h1>General</h1><p class="section-intro">The essentials for your everyday browsing.</p>${settingSelect('engine', 'Address bar search', [['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']], p.searchEngine)}<div class="setting-row"><span><strong>Browser preferences</strong><small>Export appearance and bookmarks as JSON. Passwords and cookies are excluded.</small></span><span class="inline-actions"><button data-action="export">Export</button><button data-action="import">Import</button></span></div><input id="import-file" type="file" accept="application/json,.json" hidden>`;
    case 'Appearance': return `<h1>Appearance</h1><p class="section-intro">Make the browser feel at home on your desktop.</p>${settingSelect('theme','Colour scheme',[['system','Follow Windows'],['light','Light'],['dark','Dark']],state.theme)}${settingSelect('glass','Glass intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass,'Translucency and blur in browser chrome')}${settingSelect('density','Control spacing',[['compact','Compact'],['comfortable','Comfortable']],p.density)}<label class="setting-row"><span><strong>Accent colour</strong><small>Used for focus and selected controls.</small></span><input id="accent" type="color" value="${esc(p.accent)}"></label>${settingCheck('animation','Interface animation',p.animation,'Turns off transitions and loading motion when disabled.')}`;
    case 'Tabs and layouts': return `<h1>Tabs and layouts</h1><p class="section-intro">Keep the controls close, or give pages more room.</p>${settingSelect('layout','Tab layout',[['horizontal','Tabs in title bar'],['vertical','Vertical sidebar']],p.layout)}${settingCheck('showAddress','Show address bar',p.showAddress,'When hidden, use floating navigation with Ctrl K or the search button.')}${p.layout === 'vertical' ? `<label class="setting-row"><span><strong>Sidebar width</strong><small>${p.sidebarWidth} pixels</small></span><input id="sidebarWidth" type="range" min="180" max="320" step="8" value="${p.sidebarWidth}"></label>` : ''}`;
    case 'Privacy and security': return '<h1>Privacy and security</h1><p class="section-intro">Clear boundaries for every browsing context.</p><div class="info-row"><strong>Private tabs</strong><p>Private tabs use an incognito WebView2 profile and are excluded from JBrowser history and session storage.</p></div><div class="info-row"><strong>HTTPS-first address entry</strong><p>Addresses without a scheme open with HTTPS. Site-controlled redirects are handled by WebView2.</p></div><div class="info-row"><strong>Current limits</strong><p>Request blocking, third-party cookie controls and privacy statistics are not yet implemented. JBrowser does not claim to provide them.</p></div>';
    case 'Search engines': return `<h1>Search engines</h1><p class="section-intro">Choose where address bar searches go.</p>${settingSelect('engine','Default search engine',[['duckduckgo','DuckDuckGo'],['brave','Brave Search'],['startpage','Startpage'],['google','Google']],p.searchEngine)}`;
    case 'Website permissions': return '<h1>Website permissions</h1><p class="section-intro">Permission requests are denied by default.</p><div class="info-row"><strong>Camera, microphone and location</strong><p>JBrowser currently denies these requests. Per-site exceptions are not available in this version.</p></div>';
    case 'Productivity': return '<h1>Productivity</h1><p class="section-intro">Fast access without permanent clutter.</p><div class="info-row"><strong>Floating navigation</strong><p>Press Ctrl K to search open tabs, bookmarks and history or type a web address.</p></div><div class="info-row"><strong>Recently closed tabs</strong><p>Reopen a tab from the browser menu or with Ctrl Shift T.</p></div>';
    case 'Workspaces': return '<h1>Workspaces</h1><p class="section-intro">Workspace collections are planned but not available yet.</p>';
    case 'Performance': return `<h1>Performance</h1><p class="section-intro">Keep visual effects economical.</p>${settingSelect('glass','Glass intensity',[['off','Off'],['low','Subtle'],['medium','Balanced'],['high','Strong']],p.glass)}${settingCheck('animation','Interface animation',p.animation)}<div class="info-row"><strong>WebView lifecycle</strong><p>Each open tab currently retains a WebView. Tab suspension is not available yet.</p></div>`;
    case 'Downloads': return '<h1>Downloads</h1><p class="section-intro">WebView2 handles downloads with its default destination.</p><div class="info-row"><strong>Download status</strong><p>The toolbar reports start and finish events. Progress and destination controls are not available yet.</p></div>';
    case 'Keyboard shortcuts': return '<h1>Keyboard shortcuts</h1><p class="section-intro">Browser chrome shortcuts.</p><div class="shortcut-row"><span>Floating navigation</span><kbd>Ctrl K</kbd></div><div class="shortcut-row"><span>New tab</span><kbd>Ctrl T</kbd></div><div class="shortcut-row"><span>Private tab</span><kbd>Ctrl Shift N</kbd></div><div class="shortcut-row"><span>Reopen closed tab</span><kbd>Ctrl Shift T</kbd></div><div class="shortcut-row"><span>Focus address</span><kbd>Ctrl L</kbd></div><div class="shortcut-row"><span>Fullscreen</span><kbd>F11</kbd></div><p class="fine-print">Shortcuts currently work while browser chrome has focus. Web pages keep their own keyboard input.</p>';
    case 'JammyOS': return '<h1>JammyOS</h1><p class="section-intro">Your original desktop home screen.</p><div class="info-row"><strong>Home and new tabs</strong><p>JammyOS source and assets are bundled unchanged. Its links open real JBrowser tabs.</p></div><div class="info-row"><strong>Configuration</strong><p>JammyOS has its own export inside its Settings panel. Browser export does not include JammyOS local storage.</p></div>';
    case 'Default browser': return '<h1>Default browser</h1><p class="section-intro">Windows controls the final choice.</p><div class="setting-row"><span><strong>Default apps</strong><small>Open Windows settings to choose handlers for web links and HTML files.</small></span><button data-action="default-browser">Open Windows Settings</button></div><p class="fine-print">On this Windows installation, JBrowser has not yet appeared as an available default despite registration. Your existing defaults remain unchanged.</p>';
    default: return '<h1>About JBrowser</h1><div class="about-mark"><img src="/icon128.png" alt="Original JammyOS logo"><div><strong>JBrowser</strong><span>Version 0.2.3 · Tauri 2 and WebView2</span></div></div><p class="section-intro">A personal Windows browser built around JammyOS. No JBrowser analytics or telemetry.</p><div class="info-row"><strong>Browser engine</strong><p>Microsoft WebView2. Runtime services and diagnostics are subject to Microsoft and Windows settings.</p></div>';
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
  else if (name === 'menu-settings') { panel = 'settings'; settingsSection = 'General'; settingsQuery = ''; render(); }
  else if (name === 'zoom-out' || name === 'zoom-in' || name === 'zoom-reset') { if (tab) await call('set_tab_zoom', { id: tab.id, delta: name === 'zoom-out' ? -0.1 : name === 'zoom-in' ? 0.1 : 0 }); }
  else if (name === 'fullscreen') { panel = 'none'; await call('toggle_fullscreen'); render(); }
  else if (name === 'win-minimize' || name === 'win-maximize' || name === 'win-close') await call('window_action', { action: name.slice(4) });
  else if (name === 'default-browser') await call('open_default_apps');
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
  if (el.id === 'theme') await call('set_theme', { theme: el.value });
  else if (el.id === 'layout') await updatePreference('layout', el.value as Preferences['layout']);
  else if (el.id === 'glass') await updatePreference('glass', el.value as Preferences['glass']);
  else if (el.id === 'density') await updatePreference('density', el.value as Preferences['density']);
  else if (el.id === 'engine') await updatePreference('searchEngine', el.value as Preferences['searchEngine']);
  else if (el.id === 'accent') await updatePreference('accent', el.value);
  else if (el.id === 'sidebarWidth') await updatePreference('sidebarWidth', Number(el.value));
  else if (el.id === 'animation') await updatePreference('animation', (el as HTMLInputElement).checked);
  else if (el.id === 'showAddress') await updatePreference('showAddress', (el as HTMLInputElement).checked);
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
  if (e.key === 'Escape' && panel !== 'none') { panel = 'none'; render(); return; }
  if (panel === 'palette' && e.key === 'Enter') {
    e.preventDefault();
    const query = document.querySelector<HTMLInputElement>('#palette-input')?.value.trim();
    if (query) await openAddress(query);
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); panel = 'palette'; paletteQuery = ''; render(); }
  else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); await call('new_tab', { private: true }); }
  else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); await call('reopen_closed'); }
  else if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); await call('new_tab'); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); if (state.preferences.showAddress) document.querySelector<HTMLInputElement>('#address')?.select(); else { panel = 'palette'; paletteQuery = ''; render(); } }
  else if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'reload' }); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'w') { e.preventDefault(); if (state.active) await call('close_tab', { id: state.active }); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); panel = 'bookmarks'; render(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'h') { e.preventDefault(); panel = 'history'; render(); }
  else if (e.ctrlKey && (e.key === '+' || e.key === '=')) { e.preventDefault(); if (state.active) await call('set_tab_zoom', { id: state.active, delta: 0.1 }); }
  else if (e.ctrlKey && e.key === '-') { e.preventDefault(); if (state.active) await call('set_tab_zoom', { id: state.active, delta: -0.1 }); }
  else if (e.ctrlKey && e.key === '0') { e.preventDefault(); if (state.active) await call('set_tab_zoom', { id: state.active, delta: 0 }); }
  else if (e.key === 'F11') { e.preventDefault(); await call('toggle_fullscreen'); }
  else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'back' }); }
  else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'forward' }); }
});
await listen<State>('browser-state', e => { state = e.payload; render(); });
await listen<string>('download-started', () => { downloads++; announce('Download started'); });
await listen<[string, boolean]>('download-finished', e => { downloads = Math.max(0, downloads - 1); announce(e.payload[1] ? 'Download finished' : 'Download failed'); });
state = await invoke<State>('snapshot').catch(() => state);
render();
