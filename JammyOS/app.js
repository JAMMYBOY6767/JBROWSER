(() => {
  'use strict';

  const KEY = 'glassDesktopState';
  const inJBrowser = location.protocol === 'tauri:' || location.hostname === 'tauri.localhost' || (location.hostname === '127.0.0.1' && location.port === '1420');
  const GRID_W = 100, GRID_H = 110, PAD = 24, BOTTOM_RESERVE = 110;

  const GRADIENTS = {
    aurora:   'linear-gradient(135deg,#0f2027,#203a43 45%,#2c5364)',
    sunset:   'linear-gradient(135deg,#42275a,#734b6d 50%,#f2994a)',
    midnight: 'linear-gradient(160deg,#0b0b1f,#1b1b3a 55%,#3a1c71)',
    forest:   'linear-gradient(135deg,#0b3d2e,#1f6f4a 55%,#9bc53d)',
    rose:     'linear-gradient(135deg,#3a1c3f,#8e3b6f 55%,#f093a8)',
    mono:     'linear-gradient(135deg,#111,#2b2b2b 55%,#555)'
  };

  const defaults = () => ({
    settings: {
      showClock: true, showDate: true, hour24: false, seconds: false,
      bigClockColor: '#efc1b5', bigClockWeight: 250, ttyClockColor: '#c5b5e8',
      showSearch: true, engine: inJBrowser ? 'ddg' : 'brave',
      accent: '#7c9cff', radius: 24, blur: 18, glass: 45, icon: 60, showLabels: true,
      bgColor: '#101820', dim: 25, bgBlur: 0
    },
    bg: { type: 'gradient', gradient: 'aurora', image: '' },
    desktop: [
      { id: uid(), name: 'YouTube', url: 'https://www.youtube.com/', col: 0, row: 0 },
    ],
    pins: [
      { id: uid(), name: 'Gmail',   url: 'https://mail.google.com/' },
      { id: uid(), name: 'YouTube', url: 'https://www.youtube.com/' },
    ]
  });

  let state = defaults();
  let dragMoved = false;

  const $ = (s) => document.querySelector(s);
  function uid() { return Math.random().toString(36).slice(2, 9); }

  /* ---------------- storage ---------------- */
  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  async function load() {
    try {
      let saved;
      if (hasChrome) saved = (await chrome.storage.local.get(KEY))[KEY];
      else saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) merge(saved);
    } catch (e) { console.warn('load failed', e); }
  }
  function merge(saved) {
    const d = defaults();
    state = {
      settings: Object.assign(d.settings, saved.settings || {}),
      bg: Object.assign(d.bg, saved.bg || {}),
      desktop: Array.isArray(saved.desktop) ? saved.desktop : d.desktop,
      pins: Array.isArray(saved.pins) ? saved.pins : d.pins
    };
  }
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        if (hasChrome) chrome.storage.local.set({ [KEY]: state });
        else localStorage.setItem(KEY, JSON.stringify(state));
      } catch (e) { console.warn('save failed', e); }
    }, 150);
  }

  /* ---------------- helpers ---------------- */
  function normUrl(u) {
    u = (u || '').trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    try {
      const p = new URL(u);
      return (p.protocol === 'http:' || p.protocol === 'https:') ? p.href : '';
    } catch { return ''; }
  }
  function hostOf(url) { try { return new URL(url).hostname; } catch { return ''; } }
  function faviconUrl(url) {
    return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(hostOf(url)) + '&sz=128';
  }
  function iconInto(parent, item, letterClass) {
    if (inJBrowser) {
      const letter = document.createElement('span');
      letter.className = letterClass;
      letter.textContent = (item.name || hostOf(item.url) || '?').trim().charAt(0);
      parent.append(letter);
      return;
    }
    const img = document.createElement('img');
    img.src = faviconUrl(item.url);
    img.alt = '';
    img.draggable = false;
    img.addEventListener('error', () => {
      const l = document.createElement('span');
      l.className = letterClass;
      l.textContent = (item.name || hostOf(item.url) || '?').trim().charAt(0);
      img.replaceWith(l);
    });
    parent.append(img);
  }

  /* ---------------- theme + background ---------------- */
  // Keep interface colours within the requested blue/purple family.
  function systemColour(hex, fallback) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return fallback;
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),delta=max-min;
    let hue=delta===0?245:60*(max===rgb[0]?((rgb[1]-rgb[2])/delta)%6:max===rgb[1]?(rgb[2]-rgb[0])/delta+2:(rgb[0]-rgb[1])/delta+4);
    if(hue<0)hue+=360;if(hue<210||hue>285)return fallback;return hex;
  }
  function applyTheme() {
    const s = state.settings, r = document.documentElement.style;
    s.accent=systemColour(s.accent,'#7c9cff');s.bigClockColor=systemColour(s.bigClockColor,'#a5b8ff');s.ttyClockColor=systemColour(s.ttyClockColor,'#b7a0ff');
    for(const key of ['accent','bigClockColor','ttyClockColor']){const control=document.querySelector('[data-key='+key+']');if(control)control.value=s[key];}
    r.setProperty('--accent', s.accent);
    const clockColor = /^#[0-9a-f]{6}$/i.test(s.bigClockColor) ? s.bigClockColor : '#efc1b5';
    const ttyColor = /^#[0-9a-f]{6}$/i.test(s.ttyClockColor) ? s.ttyClockColor : '#c5b5e8';
    const clockWeight = Math.max(100, Math.min(900, Number(s.bigClockWeight) || 250));
    r.setProperty('--big-clock-color', clockColor);
    r.setProperty('--big-clock-weight', clockWeight);
    r.setProperty('--tty-clock-color', ttyColor);
    const weightLabel = document.querySelector('#clockWeightValue');
    if (weightLabel) weightLabel.textContent = clockWeight;
    r.setProperty('--radius', s.radius + 'px');
    r.setProperty('--blur', s.blur + 'px');
    r.setProperty('--glass', (s.glass / 100).toString());
    r.setProperty('--icon', s.icon + 'px');
    document.body.classList.toggle('no-labels', !s.showLabels);
    $('#bigClock').hidden = !s.showClock;
    $('#bigDate').hidden = !s.showDate;
    $('#tbDate').hidden = !s.showDate;
    $('#searchForm').hidden = !s.showSearch;

    tick();
  }

  function renderBg() {
    const b = state.bg, s = state.settings, el = $('#bg');
    if (b.type === 'image' && b.image) {
      el.style.backgroundColor = '#000';
      el.style.backgroundImage = 'url("' + b.image.replace(/"/g, '%22') + '")';
    } else if (b.type === 'color') {
      el.style.backgroundImage = 'none';
      el.style.backgroundColor = s.bgColor;
    } else {
      el.style.backgroundColor = '#000';
      el.style.backgroundImage = GRADIENTS[b.gradient] || GRADIENTS.aurora;
    }
    el.style.filter = 'blur(' + s.bgBlur + 'px)';
    $('#dim').style.opacity = (s.dim / 100).toString();
    document.querySelectorAll('.preset').forEach((p) => {
      p.classList.toggle('sel', b.type === 'gradient' && p.dataset.name === b.gradient);
    });
  }

  /* ---------------- clock ---------------- */
  function tick() {
    const s = state.settings, now = new Date();
    const opts = { hour: '2-digit', minute: '2-digit', hour12: !s.hour24 };
    if (s.seconds) opts.second = '2-digit';
    const time = now.toLocaleTimeString([], opts);
    const date = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
    const short = now.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
    $('#bigTime').textContent = time;
    $('#bigDate').textContent = date;
    $('#tbTime').textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: !s.hour24 });
    $('#tbDate').textContent = short;
    document.title = 'JammyOS';
  }
  setInterval(tick, 1000);

  /* ---------------- desktop ---------------- */
  function maxCols() { return Math.max(1, Math.floor((innerWidth - PAD * 2) / GRID_W)); }
  function maxRows() { return Math.max(1, Math.floor((innerHeight - PAD - BOTTOM_RESERVE) / GRID_H)); }
  function occupied(col, row, exceptId) {
    return state.desktop.some((i) => i.id !== exceptId && i.col === col && i.row === row);
  }
  function freeCell() {
    const rows = maxRows(), cols = maxCols();
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (!occupied(c, r)) return { col: c, row: r };
    return { col: 0, row: 0 };
  }
  function place(el, item) {
    el.style.left = PAD + Math.min(item.col, maxCols() - 1) * GRID_W + 'px';
    el.style.top = PAD + Math.min(item.row, maxRows() - 1) * GRID_H + 'px';
  }

  function renderDesktop() {
    const d = $('#desktop');
    d.textContent = '';
    state.desktop.forEach((item) => {
      const a = document.createElement('a');
      a.className = 'icon';
      a.href = item.url;
      a.draggable = false;
      const tile = document.createElement('div');
      tile.className = 'tile';
      iconInto(tile, item, 'letter');
      const label = document.createElement('span');
      label.textContent = item.name;
      a.append(tile, label);
      place(a, item);
      d.append(a);

      a.addEventListener('click', (e) => { if (dragMoved) e.preventDefault(); });
      a.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        showMenu(e.clientX, e.clientY, [
          { label: 'Open in new tab', fn: () => window.open(item.url, '_blank', 'noopener') },
          { label: 'Edit', fn: () => siteDialog('Edit shortcut', item, (v) => { Object.assign(item, v); save(); renderDesktop(); }) },
          { label: 'Pin to taskbar', fn: () => { state.pins.push({ id: uid(), name: item.name, url: item.url }); save(); renderPins(); } },
          { hr: true },
          { label: 'Remove', danger: true, fn: () => { state.desktop = state.desktop.filter((i) => i.id !== item.id); save(); renderDesktop(); } }
        ]);
      });
      enableIconDrag(a, item);
    });
  }

  function enableIconDrag(el, item) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX, sy = e.clientY;
      const ox = parseFloat(el.style.left), oy = parseFloat(el.style.top);
      let moved = false;
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        if (!moved) { moved = true; el.classList.add('dragging'); }
        el.style.left = ox + dx + 'px';
        el.style.top = oy + dy + 'px';
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        if (!moved) return;
        el.classList.remove('dragging');
        dragMoved = true;
        setTimeout(() => { dragMoved = false; }, 0);
        const x = parseFloat(el.style.left), y = parseFloat(el.style.top);
        const col = Math.max(0, Math.min(maxCols() - 1, Math.round((x - PAD) / GRID_W)));
        const row = Math.max(0, Math.min(maxRows() - 1, Math.round((y - PAD) / GRID_H)));
        if (!occupied(col, row, item.id)) { item.col = col; item.row = row; save(); }
        place(el, item);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up, { once: true });
    });
  }

  /* ---------------- taskbar pins ---------------- */
  function renderPins() {
    const wrap = $('#pins');
    wrap.textContent = '';
    state.pins.forEach((pin, idx) => {
      const a = document.createElement('a');
      a.className = 'pin';
      a.href = pin.url;
      a.title = pin.name;
      a.draggable = true;
      iconInto(a, pin, 'letter');
      wrap.append(a);

      a.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        showMenu(e.clientX, e.clientY, [
          { label: 'Open in new tab', fn: () => window.open(pin.url, '_blank', 'noopener') },
          { label: 'Edit', fn: () => siteDialog('Edit pin', pin, (v) => { Object.assign(pin, v); save(); renderPins(); }) },
          { label: 'Add to desktop', fn: () => { const c = freeCell(); state.desktop.push({ id: uid(), name: pin.name, url: pin.url, col: c.col, row: c.row }); save(); renderDesktop(); } },
          { hr: true },
          { label: 'Unpin', danger: true, fn: () => { state.pins = state.pins.filter((p) => p.id !== pin.id); save(); renderPins(); } }
        ]);
      });

      // reorder by dragging
      a.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(idx)); e.dataTransfer.effectAllowed = 'move'; });
      a.addEventListener('dragover', (e) => { e.preventDefault(); a.classList.add('drag-over'); });
      a.addEventListener('dragleave', () => a.classList.remove('drag-over'));
      a.addEventListener('drop', (e) => {
        e.preventDefault();
        a.classList.remove('drag-over');
        const from = parseInt(e.dataTransfer.getData('text/plain'), 10);
        if (Number.isNaN(from) || from === idx) return;
        const [moved] = state.pins.splice(from, 1);
        state.pins.splice(idx, 0, moved);
        save(); renderPins();
      });
    });
  }

  /* ---------------- context menu ---------------- */
  const menu = $('#menu');
  function showMenu(x, y, items) {
    menu.textContent = '';
    items.forEach((it) => {
      if (it.hr) { menu.append(document.createElement('hr')); return; }
      const b = document.createElement('button');
      b.textContent = it.label;
      if (it.danger) b.className = 'danger';
      b.addEventListener('click', () => { hideMenu(); it.fn(); });
      menu.append(b);
    });
    menu.hidden = false;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  }
  function hideMenu() { menu.hidden = true; }
  document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target)) hideMenu(); });
  window.addEventListener('blur', hideMenu);

  const generalMenu = () => [
    { label: 'Files', fn: () => document.dispatchEvent(new Event('browos:files')) },
    { label: 'Terminal', fn: () => document.dispatchEvent(new Event('browos:terminal')) },
    { label: 'Add website to desktop', fn: () => addToDesktop() },
    { label: 'Add pin to taskbar', fn: () => addPin() },
    { hr: true },

    { label: 'Settings & background', fn: () => toggleSettings(true) }
  ];
  $('#desktop').addEventListener('contextmenu', (e) => {
    if (e.target !== $('#desktop')) return;
    e.preventDefault();
    showMenu(e.clientX, e.clientY, generalMenu());
  });
  $('#startBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    showMenu(r.left, innerHeight, generalMenu());
  });

  /* ---------------- add / edit dialog ---------------- */
  const dlg = $('#siteDialog');
  let dlgCb = null;
  function siteDialog(title, item, cb) {
    $('#siteTitle').textContent = title;
    $('#siteName').value = item ? item.name : '';
    $('#siteUrl').value = item ? item.url : '';
    $('#siteErr').hidden = true;
    dlgCb = cb;
    dlg.showModal();
    $('#siteUrl').focus();
  }
  $('#siteCancel').addEventListener('click', () => dlg.close());
  $('#siteForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = normUrl($('#siteUrl').value);
    if (!url) { $('#siteErr').hidden = false; return; }
    const name = $('#siteName').value.trim() || hostOf(url).replace(/^www\./, '');
    dlg.close();
    if (dlgCb) dlgCb({ name, url });
  });
  function addToDesktop() {
    siteDialog('Add to desktop', null, (v) => {
      const c = freeCell();
      state.desktop.push({ id: uid(), name: v.name, url: v.url, col: c.col, row: c.row });
      save(); renderDesktop();
    });
  }
  function addPin() {
    siteDialog('Add pin', null, (v) => { state.pins.push({ id: uid(), name: v.name, url: v.url }); save(); renderPins(); });
  }
  $('#addPinBtn').addEventListener('click', addPin);

  /* ---------------- settings panel ---------------- */
  const panel = $('#settings');
  function toggleSettings(force) {
    panel.hidden = typeof force === 'boolean' ? !force : !panel.hidden;
    if (!panel.hidden) syncControls();
  }
  $('#setBtn').addEventListener('click', () => toggleSettings());
  $('#setClose').addEventListener('click', () => toggleSettings(false));

  function syncControls() {
    panel.querySelectorAll('[data-key]').forEach((el) => {
      const v = state.settings[el.dataset.key];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
    });
    $('#bgColor').value = state.settings.bgColor;
    renderBg();
  }
  panel.querySelectorAll('[data-key]').forEach((el) => {
    el.addEventListener('input', () => {
      const k = el.dataset.key;
      state.settings[k] = el.type === 'checkbox' ? el.checked : (el.type === 'range' ? Number(el.value) : el.value);
      save(); applyTheme(); renderBg();
    });
  });

  document.querySelectorAll('[data-clock-preset]').forEach(button => {
    button.addEventListener('click', () => {
      const [big, tty] = button.dataset.clockPreset.split(',');
      state.settings.bigClockColor = big; state.settings.ttyClockColor = tty;
      save(); applyTheme(); syncControls();
    });
  });
  // presets
  Object.keys(GRADIENTS).forEach((name) => {
    const b = document.createElement('button');
    b.className = 'preset';
    b.dataset.name = name;
    b.title = name;
    b.style.backgroundImage = GRADIENTS[name];
    b.addEventListener('click', () => { state.bg.type = 'gradient'; state.bg.gradient = name; save(); renderBg(); });
    $('#presets').append(b);
  });
  $('#bgColor').addEventListener('input', (e) => {
    state.settings.bgColor = e.target.value; state.bg.type = 'color'; save(); renderBg();
  });

  // image upload (downscaled so storage stays small)
  $('#uploadBtn').addEventListener('click', () => $('#bgFile').click());
  $('#bgFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 2560, scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        state.bg.type = 'image'; state.bg.image = c.toDataURL('image/jpeg', 0.88);
        save(); renderBg();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $('#bgUrlForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const url = normUrl($('#bgUrl').value);
    if (!url) return;
    state.bg.type = 'image'; state.bg.image = url;
    $('#bgUrl').value = '';
    save(); renderBg();
  });
  $('#clearImgBtn').addEventListener('click', () => {
    state.bg.image = ''; state.bg.type = 'gradient'; save(); renderBg();
  });

  // data
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'glass-desktop-backup.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { merge(JSON.parse(await f.text())); save(); renderAll(); syncControls(); }
    catch { alert('That file could not be imported.'); }
  });
  $('#resetBtn').addEventListener('click', () => {
    if (!confirm('Reset everything to defaults?')) return;
    state = defaults(); save(); renderAll(); syncControls();
  });

  /* ---------------- search ---------------- */
  const ENGINES = {
    brave:  'https://search.brave.com/search?q=',
    google: 'https://www.google.com/search?q=',
    ddg:    'https://duckduckgo.com/?q=',
    bing:   'https://www.bing.com/search?q='
  };
  const qInput = $('#q');
  qInput.removeAttribute('autofocus');
  const appSession = new URLSearchParams(location.search).has('app');
  if (appSession) { qInput.removeAttribute('autofocus'); qInput.disabled = true; }
  function looksLikeUrl(text) {
    if (/^https?:\/\//i.test(text)) return true;
    if (/\s/.test(text)) return false;
    return /^[\w-]+(\.[\w-]+)+(:\d+)?(\/.*)?$/.test(text) || /^localhost(:\d+)?(\/.*)?$/i.test(text);
  }
  function focusSearch() {
    if (document.querySelector('dialog[open]')) return;
    if (appSession || document.querySelector('.session-window:not([hidden])')) return;
    if (state.settings.showSearch && !qInput.closest('[hidden]') &&
        (!document.activeElement || document.activeElement === document.body)) qInput.focus();
  }
  $('#searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = qInput.value.trim();
    if (!text) return;
    if (looksLikeUrl(text)) {
      location.href = /^https?:\/\//i.test(text) ? text : 'https://' + text;
    } else {
      location.href = (ENGINES[state.settings.engine] || ENGINES.brave) + encodeURIComponent(text);
    }
  });
  // keep the cursor in the search box, and let typing anywhere start a search
  window.addEventListener('load', focusSearch);
  window.addEventListener('focus', focusSearch);
  setTimeout(focusSearch, 50);
  setTimeout(focusSearch, 250);
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    if (document.activeElement === document.body) focusSearch();
  });

  /* ---------------- misc ---------------- */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { hideMenu(); if (!panel.hidden) toggleSettings(false); }
  });
  window.addEventListener('resize', () => { renderDesktop(); });

  function renderAll() {
    applyTheme(); renderBg(); renderDesktop(); renderPins();
  }

  load().then(() => { renderAll(); focusSearch(); });
})();

