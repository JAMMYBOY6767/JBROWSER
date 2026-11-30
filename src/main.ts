import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import './style.css';

type Tab = { id: number; url: string; title: string; pinned: boolean; private: boolean; loading: boolean };
type Bookmark = { url: string; title: string };
type State = { tabs: Tab[]; active: number | null; nextId: number; bookmarks: Bookmark[]; history: Bookmark[]; theme: string };
const initial: State = { tabs: [], active: null, nextId: 1, bookmarks: [], history: [], theme: 'system' };
let state = initial;
let panel: 'none' | 'menu' | 'palette' | 'settings' | 'bookmarks' | 'history' = 'none';
let paletteQuery = '';
let dragged: number | null = null;
let notice = '';
let downloads = 0;
let panelWasOpen = false;

const glyph: Record<string, string> = {
  back: '<path d="m14.5 5-7 7 7 7"/>',
  forward: '<path d="m9.5 5 7 7-7 7"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.2 6.7"/><path d="M20 5v6h-6"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
  star: '<path d="m12 2 3 6.5 7 .9-5.2 5 1.3 7L12 18l-6.1 3.4 1.3-7L2 9.4l7-.9z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  pin: '<path d="M8 3h8l-1 6 3 3v2H6v-2l3-3zM12 14v7"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 8.4 8 11 4.6-2.6 8-6 8-11V5z"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>'
};
function icon(name: string, size = 17): string { return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyph[name]}</svg>`; }
function esc(s: string): string { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }
function active(): Tab | undefined { return state.tabs.find(t => t.id === state.active); }
function label(tab: Tab): string { try { return tab.title === tab.url ? new URL(tab.url).hostname : tab.title; } catch { return tab.title; } }
function host(tab?: Tab): string { if (!tab || tab.url === 'jbrowser://home') return ''; try { return new URL(tab.url).hostname; } catch { return ''; } }
function action(name: string, title: string, disabled = false): string { return `<button class="icon-button" data-action="${name}" title="${title}" aria-label="${title}" ${disabled ? 'disabled' : ''}>${icon(name)}</button>`; }

async function call<T>(name: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
  try { return await invoke<T>(name, args); } catch (error) { notice = String(error); render(); setTimeout(() => { notice = ''; render(); }, 3500); return undefined; }
}

function render(): void {
  const panelIsOpen = panel !== 'none';
  if (panelIsOpen !== panelWasOpen) { panelWasOpen = panelIsOpen; void call('set_panel_open', { open: panelIsOpen }); }
  document.documentElement.dataset.theme = state.theme;
  const tab = active();
  const starred = !!tab && state.bookmarks.some(b => b.url === tab.url);
  const app = document.querySelector<HTMLDivElement>('#app')!;
  app.innerHTML = `
    <div class="browser-chrome">
      <div class="tabline" role="tablist" aria-label="Browser tabs">
        <div class="brand" title="JBrowser">J<span class="brand-cut">B</span></div>
        <div class="tabs">${state.tabs.map(t => `<div class="tab ${t.id === state.active ? 'active' : ''} ${t.pinned ? 'pinned' : ''} ${t.private ? 'private' : ''}" role="tab" aria-selected="${t.id === state.active}" draggable="true" data-tab="${t.id}" title="${esc(t.title)}">
          <span class="tab-mark">${t.loading ? '<span class="spinner"></span>' : t.pinned ? icon('pin', 13) : t.private ? icon('shield', 13) : t.url === 'jbrowser://home' ? '<span class="home-mark"></span>' : '<span class="site-mark"></span>'}</span>
          <span class="tab-title">${esc(label(t))}</span><button class="tab-close" data-close="${t.id}" aria-label="Close ${esc(label(t))}">${icon('close', 12)}</button>
        </div>`).join('')}</div>
        ${action('plus', 'New tab (Ctrl+T)')}
      </div>
      <div class="toolbar">
        <div class="navigation">${action('back', 'Back (Alt+Left)', !tab || tab.url === 'jbrowser://home')}${action('forward', 'Forward (Alt+Right)', !tab || tab.url === 'jbrowser://home')}${action(tab?.loading ? 'stop' : 'reload', tab?.loading ? 'Stop loading' : 'Reload (Ctrl+R)', !tab)}${action('home', 'JammyOS home')}</div>
        <form id="address-form" class="address-wrap"><span class="address-icon">${tab?.url === 'jbrowser://home' ? icon('home', 14) : icon('search', 14)}</span><input id="address" aria-label="Address and search" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(tab?.url === 'jbrowser://home' ? '' : tab?.url || '')}" placeholder="Search or enter address"/><span class="address-host">${esc(host(tab))}</span></form>
        <div class="toolbar-end"><button class="icon-button ${starred ? 'is-starred' : ''}" data-action="star" title="${starred ? 'Remove bookmark' : 'Bookmark this page'}" aria-label="${starred ? 'Remove bookmark' : 'Bookmark this page'}" ${!tab || tab.url === 'jbrowser://home' ? 'disabled' : ''}>${icon('star')}</button>${action('menu', 'Browser menu')}${downloads ? `<span class="download-dot" title="${downloads} download event${downloads === 1 ? '' : 's'}">${downloads}</span>` : ''}</div>
      </div>
    </div>
    ${panel !== 'none' ? `<div class="scrim" data-action="dismiss"></div><section class="panel ${panel === 'palette' ? 'palette' : ''}" aria-label="${panel}">${panelContent()}</section>` : ''}
    ${notice ? `<div class="notice" role="status">${esc(notice)}</div>` : ''}
  `;
  if (panel === 'palette') {
    const input = document.querySelector<HTMLInputElement>('#palette-input');
    if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
  }
}

function panelContent(): string {
  if (panel === 'menu') return `<div class="menu-list"><button data-action="menu-new">New tab <kbd>Ctrl+T</kbd></button><button data-action="menu-private">New private tab <kbd>Ctrl+Shift+N</kbd></button><button data-action="menu-bookmarks">Bookmarks <kbd>Ctrl+B</kbd></button><button data-action="menu-history">History <kbd>Ctrl+H</kbd></button><button data-action="menu-settings">Settings</button></div>`;
  if (panel === 'palette') {
    const q = paletteQuery.trim().toLowerCase();
    const candidates = [
      ...state.tabs.map(t => ({ type: 'Tab', title: label(t), detail: t.url, action: `tab:${t.id}` })),
      ...state.bookmarks.map(b => ({ type: 'Bookmark', title: b.title, detail: b.url, action: `url:${b.url}` })),
      ...state.history.slice(0, 80).map(h => ({ type: 'History', title: h.title, detail: h.url, action: `url:${h.url}` }))
    ].filter(v => !q || `${v.title} ${v.detail}`.toLowerCase().includes(q)).slice(0, 12);
    return `<div class="palette-search">${icon('search', 19)}<input id="palette-input" aria-label="Search tabs, bookmarks and history" placeholder="Search tabs, bookmarks and history" value="${esc(paletteQuery)}"/></div><div class="results">${candidates.map(v => `<button class="result" data-result="${esc(v.action)}"><span><strong>${esc(v.title)}</strong><small>${esc(v.detail)}</small></span><em>${v.type}</em></button>`).join('') || '<p class="empty">No matches</p>'}</div>`;
  }
  if (panel === 'settings') return `<header class="panel-header"><h1>Settings</h1><button class="icon-button" data-action="dismiss" aria-label="Close settings">${icon('close')}</button></header><div class="setting-row"><div><strong>Appearance</strong><p>Choose the browser chrome theme.</p></div><select id="theme" aria-label="Appearance"><option value="system" ${state.theme === 'system' ? 'selected' : ''}>System</option><option value="light" ${state.theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${state.theme === 'dark' ? 'selected' : ''}>Dark</option></select></div><div class="setting-row"><div><strong>Browser preferences</strong><p>Save theme and bookmarks to a JSON file.</p></div><div class="settings-actions"><button data-action="export">Export</button><button data-action="import">Import</button><input id="import-file" type="file" accept="application/json,.json" hidden></div></div><p class="settings-note">JammyOS has its own configuration export in its Settings panel. JBrowser uses DuckDuckGo for address bar searches. Website permission requests are denied by default.</p>`;
  const list = panel === 'bookmarks' ? state.bookmarks : state.history;
  return `<header class="panel-header"><h1>${panel === 'bookmarks' ? 'Bookmarks' : 'History'}</h1><button class="icon-button" data-action="dismiss" aria-label="Close">${icon('close')}</button></header><div class="list">${list.slice(0, 100).map(v => `<button class="list-item" data-open="${esc(v.url)}"><strong>${esc(v.title)}</strong><small>${esc(v.url)}</small></button>`).join('') || `<p class="empty">${panel === 'bookmarks' ? 'Bookmark a page to keep it here.' : 'Pages you visit will appear here.'}</p>`}</div>`;
}

async function handle(name: string): Promise<void> {
  const tab = active();
  if (name === 'plus') await call('new_tab');
  else if (name === 'home') await call('new_tab');
  else if (name === 'back' || name === 'forward' || name === 'reload' || name === 'stop') { if (tab) await call('page_action', { id: tab.id, action: name }); }
  else if (name === 'star') { if (tab) await call('toggle_bookmark', { id: tab.id }); }
  else if (name === 'menu') { panel = panel === 'menu' ? 'none' : 'menu'; render(); }
  else if (name === 'menu-new') { panel = 'none'; await call('new_tab'); render(); }
  else if (name === 'menu-private') { panel = 'none'; await call('new_tab', { private: true }); render(); }
  else if (name === 'menu-bookmarks') { panel = 'bookmarks'; render(); }
  else if (name === 'menu-history') { panel = 'history'; render(); }
  else if (name === 'menu-settings') { panel = 'settings'; render(); }
  else if (name === 'export') {
    const data = await call<{ formatVersion: number; theme: string; bookmarks: Bookmark[] }>('export_preferences');
    if (data) {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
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
  const tab = target.closest<HTMLElement>('[data-tab]');
  if (tab) { await call('activate_tab', { id: Number(tab.dataset.tab) }); return; }
  const act = target.closest<HTMLElement>('[data-action]');
  if (act) { await handle(act.dataset.action!); return; }
  const result = target.closest<HTMLElement>('[data-result]');
  if (result) {
    const value = result.dataset.result!; panel = 'none'; paletteQuery = '';
    if (value.startsWith('tab:')) await call('activate_tab', { id: Number(value.slice(4)) });
    else await call('new_tab', { address: value.slice(4) });
    render(); return;
  }
  const open = target.closest<HTMLElement>('[data-open]');
  if (open) { panel = 'none'; await call('new_tab', { address: open.dataset.open }); render(); }
});

document.addEventListener('submit', async e => {
  if ((e.target as HTMLElement).id !== 'address-form') return;
  e.preventDefault();
  const input = document.querySelector<HTMLInputElement>('#address')!;
  const tab = active();
  if (tab) await call('navigate', { id: tab.id, address: input.value });
  else await call('new_tab', { address: input.value });
  input.blur();
});

document.addEventListener('input', e => {
  if ((e.target as HTMLElement).id === 'palette-input') { paletteQuery = (e.target as HTMLInputElement).value; render(); }
});
document.addEventListener('change', async e => {
  if ((e.target as HTMLElement).id === 'theme') await call('set_theme', { theme: (e.target as HTMLSelectElement).value });
  if ((e.target as HTMLElement).id === 'import-file') {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    if (file.size > 1_000_000) { notice = 'Settings file is too large'; render(); return; }
    try {
      const payload: unknown = JSON.parse(await file.text());
      await invoke('import_preferences', { payload });
      notice = 'Browser preferences imported'; render();
    } catch (error) { notice = `Import failed: ${String(error)}`; render(); }
  }
});
document.addEventListener('dragstart', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (tab) { dragged = Number(tab.dataset.tab); e.dataTransfer?.setData('text/plain', String(dragged)); }
});
document.addEventListener('dragover', e => { if ((e.target as HTMLElement).closest('[data-tab]')) e.preventDefault(); });
document.addEventListener('drop', async e => {
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (target && dragged != null) { e.preventDefault(); const to = state.tabs.findIndex(t => t.id === Number(target.dataset.tab)); await call('move_tab', { id: dragged, to }); }
  dragged = null;
});
document.addEventListener('contextmenu', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (!tab) return;
  e.preventDefault();
  const id = Number(tab.dataset.tab);
  const selected = state.tabs.find(t => t.id === id);
  if (!selected) return;
  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.style.left = `${Math.min(e.clientX, innerWidth - 190)}px`;
  menu.style.top = `${Math.min(e.clientY, innerHeight - 130)}px`;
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
  if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); panel = 'palette'; paletteQuery = ''; render(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); await call('new_tab'); }
  else if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); await call('new_tab', { private: true }); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); document.querySelector<HTMLInputElement>('#address')?.select(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'r') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'reload' }); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'w') { e.preventDefault(); if (state.active) await call('close_tab', { id: state.active }); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'b') { e.preventDefault(); panel = 'bookmarks'; render(); }
  else if (e.ctrlKey && e.key.toLowerCase() === 'h') { e.preventDefault(); panel = 'history'; render(); }
  else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'back' }); }
  else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); if (state.active) await call('page_action', { id: state.active, action: 'forward' }); }
});

await listen<State>('browser-state', e => { state = e.payload; render(); });
await listen<string>('download-started', () => { downloads++; notice = 'Download started'; render(); });
await listen<[string, boolean]>('download-finished', e => { notice = e.payload[1] ? 'Download finished' : 'Download failed'; render(); });
state = await invoke<State>('snapshot').catch(() => initial);
render();
