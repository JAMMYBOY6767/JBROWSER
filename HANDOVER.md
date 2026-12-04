# JBrowser handover

## Current build: 0.4.0 (branch `feature/v2-redesign`)

- Root: `C:\Users\jammy67\Desktop\JBROWSER`. Tauri 2, Rust, TypeScript, Vite and native WebView2. `JammyOS/` is the extension source copied into the project. Do not edit the original in `Documents\JammyOS`.
- Only the trusted `chrome` WebView has Tauri capabilities. External sites and JammyOS run in separate, unprivileged WebViews. Private tabs use incognito profiles and stay out of persistence. Keep this boundary.
- The user's pre-0.4 `browser.json` was backed up to `%APPDATA%\com.jammy.jbrowser\browser.before-0.4.json` before testing. 0.4 adds fields and shortcuts; 0.3.5 would refuse to save preferences from a 0.4 file (its shortcut count check), so do not downgrade without restoring that backup.

## What 0.4.0 added (V2 completion)

- **Extension switches (fixed).** The earlier DeepSeek toggle double-fired, sent snake_case arguments Tauri rejected, and returned before WebView2 finished. Now each extension has a Safari-style switch; Rust waits for the Enable/Remove completion handler. Verified live: uBlock Origin Lite turned off and back on. Microsoft's built-in Clipboard and PDF components accept the call but stay on; the UI now says so instead of claiming success.
- **Workspaces (Zen-style).** Tabs belong to a workspace; pinned tabs are shared. Switch from the sidebar dots, the title-bar chip, the palette, or Ctrl Alt Left/Right. Create/rename/recolour/delete in Settings → Workspaces; delete moves tabs, never closes them. Verified live.
- **Split view.** Ctrl Shift S or tab menu → Open beside current tab. Native layout places two tab WebViews side by side. Verified live.
- **Tab audio.** WebView2 `IsDocumentPlayingAudio` drives a speaker button per tab; click or Ctrl Shift M mutes. Compiles and is wired; not yet tested with a playing page.
- **Tab volume (after 0.4.0 install, dev only so far).** Scroll the mouse wheel over a tab that is playing, muted or below 100% to change its volume in 5% steps (one notch). A badge shows the level; pinned tiles and the compact rail show a toast instead. The tab menu also has a slider. Silent tabs keep normal scrolling. WebView2 has no volume API, so `VOLUME_JS` scales media elements and Web Audio inside the page (see `AGENTS.md` for its limits). Volume is per session; restored tabs start at 100%.
- **Tab sleeping.** Hidden tabs are suspended with `TrySuspend` after a configurable delay (default 30 min, Performance settings). One thread sleeps until the next deadline (no polling). Audible and JammyOS tabs never sleep. Not yet observed reaching the deadline live.
- **WebView2 tracking prevention** (Off/Basic/Balanced/Strict, default Balanced) in Privacy. Restricts known trackers' cookies/storage; there is still no general third-party cookie switch in WebView2.
- **Default browser.** Root cause of the missing Default Apps entry: on this PC none of the installer's registry keys existed. Rust now writes the same per-user keys (`register_browser`) from "Make default…" and repairs them on startup in release builds. Settings shows registered/default status. UserChoice is never written. Not yet verified with the installed 0.4 build.
- **Redesign.** Neutral Helium-like materials, Safari-style pill tabs and centered host-only address field (full URL on focus, optional), Zen-style vertical sidebar (pinned tiles, workspace heading, workspace dots, compact 56 px rail via Ctrl Shift E), optional floating page frame, Safari switches throughout, refreshed settings. Checked in dark and light, horizontal and vertical, compact rail, split view.
- **Fixes found while testing.** Tab context menu now opens in the reserved right rail (the old cursor popup was hidden behind the page). Panels move keyboard focus to chrome. Re-renders keep text being typed. A reloaded chrome view re-syncs panel state. Commands that can open tabs are async (sync commands run on the main thread and deadlocked when creating a WebView).

## Remaining work

1. Install 0.4.0, click Settings → Default browser → Make default…, and confirm JBrowser appears in Windows Default Apps; test link activation and single-instance forwarding.
2. Live-test tab audio/mute with a playing page and tab sleeping with a short delay (5 min).
3. Earlier unverified items still stand: tab drag reordering, permission Ask/Allow/Block enforcement, downloads after restart, ad-blocking coverage on d3ward/EFF.
4. Picture-in-picture is WebView2's own video context menu; there is no JBrowser PiP button.

## Build and conventions

`npm install`, `npm run build`, `cargo test --manifest-path src-tauri/Cargo.toml --lib` (3 tests), `npm run tauri dev`, `npm run tauri build -- --bundles nsis`. Copy the NSIS bundle into `release/`; keep older installers. Cargo is at `C:\Users\jammy67\.cargo\bin`; portable Git is in ignored `tools/MinGit/`. When editing JSON/TOML from Windows PowerShell 5.1, write UTF-8 without BOM. Do not commit profiles, caches, installers or `JBrowser-V2.txt`. Nothing has been published online.
