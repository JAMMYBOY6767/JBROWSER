# JBrowser developer notes

- Root is this folder. `JammyOS/` is the original extension source inside this project; Vite copies its assets unchanged into `dist/`.
- `src/` is the TypeScript browser toolbar. `src-tauri/src/lib.rs` owns tabs, navigation, local persistence and WebViews. Keep privileged browser commands in Rust.
- The native `main` window hosts `chrome` plus one child WebView per tab. Only `chrome` has a Tauri capability. JammyOS and external pages have no commands. External navigation cannot reach the Tauri app origin. Keep this boundary when adding features.
- Home WebViews use a distinct profile and intercept external navigation into browser tabs. External pages use a shared normal profile. Private tabs use an incognito profile and are excluded from session/history persistence.
- Never grant remote origins Tauri capabilities, disable certificate validation, or inject privileged JavaScript into sites. Keep any WebView2 API access scoped to a specific external WebView.
- Build: `npm install`, `npm run build`, `cargo check --manifest-path src-tauri/Cargo.toml`, `npm run tauri dev`, `npm run tauri build -- --bundles nsis`.
- On this PC Cargo lives at `C:\Users\jammy67\.cargo\bin\cargo.exe` and may need its full path. Keep generated profiles, caches and installer outputs out of Git.
