# JBrowser handover

## Current state

- Root: `C:\Users\jammy67\Desktop\JBROWSER`. Git history before V2 has `c86b412` and `caf326b`; no separate OpenCode/DeepSeek commit was present. The pre-existing uncommitted work added recently closed tabs, zoom, fullscreen and small documentation fixes, all retained. `JBrowser-V2.txt` is the user's brief and remains untracked.
- Tauri 2 + Rust + WebView2 browser with isolated trusted chrome, original JammyOS home, normal website tabs and private incognito tabs. Tabs, reorder, pin, duplicate, reopen, bookmarks, history, session restoration, page zoom and fullscreen work.
- V2: original `JammyOS/icon128.png` now generates the executable/installer icon set and appears in chrome and About. Custom undecorated title row integrates horizontal tabs with window controls. Vertical sidebar, compact navigation, floating search, full settings view, light/dark themes and persistent appearance/search/layout preferences are implemented.
- V2: command-line HTTP(S) URLs and local HTML/HTM files are routed through the Tauri single-instance plugin. The NSIS hook writes per-user handler and capabilities keys, but Windows 11 did not list JBrowser in Default Apps or the HTTP chooser during live testing. UserChoice remains untouched.
- Live development check: JammyOS rendered, horizontal and vertical layouts were inspected, `https://example.com/` opened in a real tab from floating navigation, settings and light/dark themes displayed correctly, and maximized/restored vertical windows kept the page aligned. A local `JammyOS/newtab.html` file rendered in a separate file-scoped tab after fixing navigation from a website tab. `npm run build` and `cargo check` passed before packaging.
- V2 development snapshot with one website tab: 8 related processes, 440.5 MB combined working set, and 0.0% of one CPU core over a 3-second idle sample. This is a snapshot of the debug build on this PC, not an optimized release benchmark.
- The installed UI was inspected: JammyOS home/new tab, example.com and IANA websites, JammyOS search opening Brave Search in a real tab, horizontal/vertical layouts, light/dark themes, back/forward, bookmarks, private navigation excluded from saved tabs/history, and settings JSON export/import. The test export was removed afterward. The user's prior light/vertical appearance was restored. The 0.2.2 app exposed a Ctrl+Shift+T bug: it opened a new home tab because the Ctrl+T branch matched first. V2.3 fixes the shortcut order; the installed 0.2.3 app was retested and restored the closed IANA page correctly.
- HKCU handler keys, installed executable and Start menu shortcut were checked. Windows Settings Default Apps search and the HTTP handler chooser omitted JBrowser. Automatic approval review blocked a `Start-Process` attempt to launch the installed binary with a URL, stating only “blocked by policy.” Installed-instance forwarding and OS file activation remain unverified.
- V1 installer is backed up byte-for-byte at `release/backup/JBrowser_0.1.0_x64-setup.exe` (SHA-256 `D618506820C6DB506812735DB0459A959C5CC93D18C509AECD49891EAC50A546`).
- Final V2.3 x64 installer: `release/JBrowser_0.2.3_x64-setup.exe` (300,433,689 bytes; SHA-256 `FEECDD838A278E13DC23C5BF109D32147782780900BC922387A0952283D9E16C`). Standalone executable: `release/JBrowser_0.2.3_x64.exe`. The installer embeds the WebView2 offline runtime. Silent per-user installation exited 0, the installed executable reported 0.2.3, and the Start menu shortcut was present. Earlier packages remain in `release/` and `release/backup/`.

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
6. Diagnose Windows 11 Default Apps discovery: `HKCU\Software\RegisteredApplications\JBrowser` points to valid capabilities, and HTTP/HTTPS/HTML/HTM ProgIDs, App Paths, OpenWithProgids and SHChangeNotify are present, yet Settings omits JBrowser. Compare with installed Brave/Helium entries, test on a fresh Windows account or after sign-out, and verify the exact registration requirement before promising default-browser support. Verify installed URL/file activation and single-instance forwarding when an authorized launch path is available. Never programmatically set UserChoice.
7. A diagnostic registry experiment created `HKCU\Software\JBrowser\Capabilities` and `JBrowser.HTML` values under HTTP/HTTPS `OpenWithProgids`; these are not referenced by the final installer. Automatic approval review rejected cleanup with only “blocked by policy,” so check and remove the exact diagnostic entries manually when allowed.

## Build and packaging

`npm install`, `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, `npm run tauri dev`, `npm run tauri build -- --bundles nsis`. The offline WebView2 runtime is bundled. Place final installer and executable in `release/`; keep old package in `release/backup/`. Portable Git at `tools/MinGit/` is ignored. No remote repository or publication has been created.
