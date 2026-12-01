# JBrowser developer notes

- `src/main.ts` and `src/style.css` own the trusted browser chrome and settings. `src-tauri/src/lib.rs` owns tab state, navigation, persistence, WebView placement and Windows actions. `JammyOS/` is the original extension source inside this project; Vite copies its assets unchanged.
- The native undecorated window hosts one trusted `chrome` WebView and one child WebView per tab. Only `chrome` has Tauri capabilities. JammyOS and external pages have no commands. Never grant remote origins capabilities or inject privileged JavaScript into sites.
- Home, normal and private tabs use separate WebView2 profiles. Private tabs are incognito and excluded from JBrowser history and session persistence. New permission requests are denied. Preserve these boundaries when adding features.
- External website navigation is limited to HTTP(S) away from the Tauri origin and loopback. Local HTML/HTM is allowed only in a tab launched for a local file. Never disable certificate validation.
- `BrowserPreferences` is validated in Rust, stored in `browser.json`, and exported without cookies or tokens. Add a setting only with working behavior and persistence. `layout_views` controls the chrome, sidebar and page geometry.
- `src-tauri/installer-hooks.nsh` writes per-user HTTP, HTTPS, HTML and HTM handler keys. Windows 11 did not list JBrowser in Default Apps during live testing, so treat default-browser integration as unfinished. It never writes UserChoice. The single-instance plugin forwards validated launch arguments to the running window.
- Build: `npm install`, `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, `npm run tauri dev`, `npm run tauri build -- --bundles nsis`. Copy the NSIS bundle to `release/`. Keep the V1 installer in `release/backup/`.
- On this PC Cargo is at `C:\Users\jammy67\.cargo\bin`. Portable Git is in ignored `tools/MinGit/`. Do not commit browsing profiles, caches, secrets, or installer binaries.
