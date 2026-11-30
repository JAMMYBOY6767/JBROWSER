# JBrowser

Windows desktop browser using Tauri 2, Rust, TypeScript, Vite and the installed Microsoft WebView2 runtime. JammyOS is the home and new tab page.

## Develop

Requires Node.js, Rust/Cargo, Visual Studio C++ tools and WebView2 on Windows.

```powershell
npm install
$env:PATH = 'C:\Users\jammy67\.cargo\bin;' + $env:PATH # only if Cargo is not on PATH
npm run tauri dev
```

Build the frontend with `npm run build`. Build the x64 Windows installer with `npm run tauri build -- --bundles nsis`. The installer config embeds the WebView2 offline installer for destination PCs. The built installer is in `release/JBrowser_0.1.0_x64-setup.exe`. Rust, Cargo, Node.js and Visual Studio are not required on the destination PC.

## Current controls

The toolbar supports tabs, drag reorder, pinning, duplication, address search, back/forward, refresh/stop and bookmarks. Right click a tab for tab actions. Ctrl+K searches tabs, bookmarks and history while the toolbar is focused. Ctrl+T, Ctrl+Shift+N, Ctrl+L, Ctrl+R, Ctrl+W, Ctrl+B and Ctrl+H work in the toolbar. JammyOS opens websites in real WebView2 tabs.

Browser metadata is stored in the Windows app data directory under `com.jammy.jbrowser/browser.json`. WebView2 stores browsing profiles separately. Private tabs are excluded from browser metadata persistence.

JBrowser Settings exports and imports the browser theme and bookmarks as JSON. JammyOS has its own Export and Import controls in its Settings panel for its desktop configuration. Keep both files when moving PCs. These exports intentionally exclude cookies, passwords and authentication data. JammyOS's export can include a chosen wallpaper and desktop shortcuts, so keep the file private.

## Security and privacy

Only the `chrome` WebView can invoke Rust commands. External websites cannot access app commands or navigate to local app pages. Camera, microphone, location and other new permission requests are denied. Search uses DuckDuckGo. JBrowser does not add telemetry. WebView2 and Windows may communicate with Microsoft for runtime updates, network protection or diagnostics; these are not disabled or represented as blocked. There is no ad/tracker blocker, third-party cookie policy, or HTTPS upgrade guarantee yet. Do not assume those protections are active.

JammyOS uses local letter icons for shortcuts in JBrowser to avoid contacting Google's favicon service when the home page opens. Its Chrome extension behavior remains unchanged.

See `HANDOVER.md` for unfinished work and known limitations.
