# JBrowser

JBrowser is a personal Windows browser built with Tauri 2, Rust, TypeScript, Vite and Microsoft WebView2. The original JammyOS extension is its home and new tab screen.

## Install and develop

Run the x64 installer in `release/`. It includes the WebView2 offline installer, so the destination PC does not need Rust, Node.js or Visual Studio. The previous V1 installer is kept in `release/backup/`.

For development on Windows, install Node.js, Rust/Cargo, Visual Studio C++ tools and WebView2, then run:

```powershell
npm install
npm run tauri dev
```

Check the frontend with `npm run build` and Rust with `cargo check --manifest-path src-tauri/Cargo.toml`. Build the installer with `npm run tauri build -- --bundles nsis`; copy the bundle from `src-tauri/target/release/bundle/nsis/` into `release/`.

## Browser controls

Tabs can be reordered, pinned, duplicated and reopened after closing. Choose titlebar tabs or a vertical sidebar in Settings → Tabs and layouts. The native-style window controls, back/forward, reload/stop, address search, bookmarks, history, zoom and fullscreen work in the trusted browser chrome. JammyOS links open real WebView2 tabs.

Ctrl+K opens floating navigation to find tabs, bookmarks and history or enter a URL/search. The address bar can be hidden. Shortcuts currently work while browser chrome has focus; external sites keep their own keyboard input. The menu also has new private tab, reopen closed tab, bookmarks, history, zoom and fullscreen.

Settings provides light, dark and Windows themes, adjustable chrome glass intensity, accent colour, density, animation, tab layout, sidebar width and four search engines. These choices persist in the Windows app data directory under `com.jammy.jbrowser/browser.json`. WebView2 browsing profiles live separately.

Settings → General exports/imports browser appearance and bookmarks as JSON. JammyOS has its own configuration export in its Settings panel. Keep both files when moving PCs. Exports exclude passwords, cookies and authentication data; JammyOS exports may contain wallpaper and shortcut data, so keep them private.

## Windows defaults

The installer writes per-user HTTP, HTTPS, HTML and HTM handler registration. Settings → Default browser opens Windows Default Apps. On the tested Windows 11 installation, JBrowser did **not** appear in the Default Apps list or HTTP chooser despite those registry entries; making it the Windows default remains unresolved. JBrowser does not silently change Windows defaults. URLs and local HTML/HTM paths passed on the command line are handled by the app's single-instance path in development; installed activation has not been verified.

## Security and current limits

Only the trusted `chrome` WebView can invoke Rust commands. JammyOS and websites cannot. Private tabs use an incognito profile and are excluded from JBrowser history and session metadata. New website permission requests are denied. Addresses without a scheme start with HTTPS. JBrowser adds no analytics or telemetry.

Ad/tracker blocking, third-party cookie restrictions, per-site permission exceptions and privacy statistics are **not implemented**. The settings pages disclose these limits instead of showing inactive controls. WebView2 and Windows can make runtime, security or diagnostic connections that JBrowser does not control. Downloads use WebView2's default destination and currently report start/finish only. See `HANDOVER.md` for remaining work.
