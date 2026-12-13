# JBrowser

JBrowser is a personal Windows browser built with Tauri 2, Rust, TypeScript, Vite and Microsoft WebView2. The original JammyOS extension is its home and new tab screen.

## Install and develop

See [INSTALL.md](INSTALL.md) for the full step-by-step installation guide.

Run the x64 installer in `release/`. It includes the WebView2 offline installer, so the destination PC does not need Rust, Node.js or Visual Studio. The previous V1 installer is kept in `release/backup/`.

For development on Windows, install Node.js, Rust/Cargo, Visual Studio C++ tools and WebView2, then run:

```powershell
npm install
npm run tauri dev
```

Check the frontend with `npm run build` and Rust with `cargo test --manifest-path src-tauri/Cargo.toml --lib`. Build the installer with `npm run tauri build -- --bundles nsis`; copy the bundle from `src-tauri/target/release/bundle/nsis/` into `release/`.

## Browser controls

Tabs can be reordered, pinned, duplicated and reopened after closing. Pinned tabs appear as square site icons in the titlebar or at the top of the vertical sidebar; WebView2 supplies favicons where available. Choose titlebar tabs or a vertical sidebar in Settings → Tabs and layouts. F11 gives the website the whole screen, hiding tabs and the top bar; F11 or Escape restores the browser. The native-style window controls, back/forward, reload/stop, address search, bookmarks, history and zoom work in trusted chrome. JammyOS links open real WebView2 tabs.

Ctrl+K opens floating navigation to find tabs, bookmarks and history or enter a URL/search. The address bar can be hidden and its native area is reclaimed. Native WebView2 accelerators handle Ctrl+T/W/Shift+T, Ctrl+Tab, Ctrl+L/K/F/J/H/D/R, F11 and Escape even when an external page has focus. Settings → Keyboard shortcuts changes supported bindings and rejects conflicts.

The three-line browser menu reserves a narrow right area while open so the website remains visible. Its close button or Escape dismisses it.

Settings provides light, dark and Windows themes, four material presets, adjustable colours, glass tint, blur, reflection, opacity, density, dimensions, font, animations, toolbar button order and visibility, tab layout, sidebar width and four search engines. Appearance changes preview live. These choices persist in the Windows app data directory under `com.jammy.jbrowser/browser.json`. WebView2 browsing profiles live separately.

Settings → General exports/imports browser appearance and bookmarks as JSON. JammyOS has its own configuration export in its Settings panel. Keep both files when moving PCs. Exports exclude passwords, cookies and authentication data; JammyOS exports may contain wallpaper and shortcut data, so keep them private.

## Windows defaults

The installer writes per-user HTTP, HTTPS, HTML and HTM handler registration. Settings → Default browser opens Windows Default Apps. On the tested Windows 11 installation, JBrowser did **not** appear in the Default Apps list or HTTP chooser despite those registry entries; making it the Windows default remains unresolved. JBrowser does not silently change Windows defaults. URLs and local HTML/HTM paths passed on the command line are handled by the app's single-instance path in development; installed activation has not been verified.

## Security and current limits

Only the trusted `chrome` WebView can invoke Rust commands. JammyOS and websites cannot. Private tabs use an incognito profile and are excluded from JBrowser history and session metadata. Private permission choices are temporary. Addresses without a scheme start with HTTPS. JBrowser adds no analytics or telemetry.

Network-level ad/tracker blocking uses Brave's `adblock-rust` with bundled EasyList and EasyPrivacy rules, attached to external WebView2 request interception. Statistics count actual blocked requests. Per-site exceptions and per-origin WebView2 permissions are configurable; private permissions are isolated. Downloads show progress, speed where available, cancel, and open file/folder. Cosmetic filtering and third-party cookie restrictions remain unimplemented. WebView2 and Windows can make runtime, security or diagnostic connections that JBrowser does not control. The chrome CSS material cannot blur the separate native page WebView. See `THIRD_PARTY_NOTICES.md` for licenses and `HANDOVER.md` for remaining work.

Settings → Extensions lists the installed extensions in the normal browsing profile, including their names, IDs and enabled states. It also has a **Load Unpacked Extension** button. Select a folder containing `manifest.json`; JBrowser shows its requested permissions and asks before using WebView2's native AddBrowserExtension API. Open a normal website tab first. WebView2 retains installed extensions in the normal profile across restarts and reads their original source folder, so keep that folder in place. Private tabs, JammyOS and browser settings use different profiles. Direct Chrome Web Store/CRX installation and extension action popups are unsupported. The native blocker remains available until uBlock Origin Lite is verified to block requests here. See `HANDOVER.md` for test status and limits.
