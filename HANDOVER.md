# JBrowser handover

## Current state

- Root: `C:\Users\jammy67\Desktop\JBROWSER`. Git history before V2 has `c86b412` and `caf326b`; no separate OpenCode/DeepSeek commit was present. The pre-existing uncommitted work added recently closed tabs, zoom, fullscreen and small documentation fixes, all retained. `JBrowser-V2.txt` is the user's brief and remains untracked.
- Tauri 2 + Rust + WebView2 browser with isolated trusted chrome, original JammyOS home, normal website tabs and private incognito tabs. Tabs, reorder, pin, duplicate, reopen, bookmarks, history, session restoration, page zoom and fullscreen work.
- V2: original `JammyOS/icon128.png` now generates the executable/installer icon set and appears in chrome and About. Custom undecorated title row integrates horizontal tabs with window controls. Vertical sidebar, compact navigation, floating search, full settings view, light/dark themes and persistent appearance/search/layout preferences are implemented.
- V2: command-line HTTP(S) URLs and local HTML/HTM files open in the running instance via the Tauri single-instance plugin. The NSIS hook registers JBrowser as a Windows Default Apps candidate; it leaves Windows UserChoice to the user.
- Live development check: JammyOS rendered, horizontal and vertical layouts were inspected, `https://example.com/` opened in a real tab from floating navigation, settings and light/dark themes displayed correctly, and maximized/restored vertical windows kept the page aligned. `npm run build` and `cargo check` passed before packaging.
- V1 installer is backed up byte-for-byte at `release/backup/JBrowser_0.1.0_x64-setup.exe` (SHA-256 `D618506820C6DB506812735DB0459A959C5CC93D18C509AECD49891EAC50A546`).

## Security boundaries

- Only `chrome` has Tauri capabilities. Home and external tabs have none. External pages cannot navigate to app origins. Local file navigation is limited to file-launched tabs and HTML/HTM. Keep WebView2's certificate validation enabled.
- Private tabs use an incognito WebView2 profile, are excluded from JBrowser history/session persistence, and now keep privacy when opening popups or navigating away from private home. New website permission requests are denied.
- JBrowser adds no telemetry. WebView2/Windows runtime and diagnostic communications remain outside JBrowser's control.

## Known limits and exact next steps

1. No verified ad/tracker blocking, third-party cookie restrictions, per-site exceptions, data deletion controls or privacy statistics. Implement with WebView2 request interception and maintained filter lists only after a security review; do not display unverified counters.
2. Menu and palette expansion hide the active child WebView because it overlaps the trusted chrome WebView; the empty background is visible. Design a secure overlay arrangement without giving untrusted pages app capabilities.
3. Downloads report start/finish with the default WebView2 destination, not progress or destination choice. Use scoped native WebView2 download APIs for progress.
4. Keyboard shortcuts apply while browser chrome has focus. Add native accelerators that do not interfere with page text input. Browser page find, favicons, tab suspension, workspaces, groups, split view and picture-in-picture are unfinished.
5. The settings navigation lists planned sections with truthful status text. Add working controls only when each feature persists. Browser export includes appearance and bookmarks, while JammyOS retains a separate export; workspaces and JammyOS data are not in the browser bundle.
6. Verify the installed NSIS package on this PC: registry Default Apps entries, HTTP(S) and HTML/HTM activation, forwarding to an existing process, Start menu shortcut and original icon. Do not programmatically set UserChoice.

## Build and packaging

`npm install`, `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, `npm run tauri dev`, `npm run tauri build -- --bundles nsis`. The offline WebView2 runtime is bundled. Place final installer and executable in `release/`; keep old package in `release/backup/`. Portable Git at `tools/MinGit/` is ignored. No remote repository or publication has been created.
