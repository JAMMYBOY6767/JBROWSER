# JBrowser

Windows desktop browser using Tauri 2, Rust, TypeScript, Vite and the installed Microsoft WebView2 runtime. JammyOS is the home and new tab page.

## Develop

Requires Node.js, Rust/Cargo, Visual Studio C++ tools and WebView2 on Windows.

```powershell
npm install
npm run tauri dev
```

Build the frontend with `npm run build`. Build the x64 Windows installer with `npm run tauri build -- --bundles nsis`. The installer config embeds the WebView2 offline installer for destination PCs. Copy the resulting installer from `src-tauri/target/release/bundle/nsis/` into `release/` before distributing.

## Current controls

The toolbar supports tabs, drag reorder, pinning, duplication, address search, back/forward, refresh/stop and bookmarks. Right click a tab for tab actions. Ctrl+K searches tabs, bookmarks and history while the toolbar is focused. Ctrl+T, Ctrl+Shift+N, Ctrl+L, Ctrl+R, Ctrl+W, Ctrl+B and Ctrl+H work in the toolbar. JammyOS opens websites in real WebView2 tabs.

Browser metadata is stored in the Windows app data directory under `com.jammy.jbrowser/browser.json`. WebView2 stores browsing profiles separately. Private tabs are excluded from browser metadata persistence.

## Security and privacy

Only the `chrome` WebView can invoke Rust commands. External websites cannot access app commands or navigate to local app pages. Camera, microphone, location and other new permission requests are denied. Search uses DuckDuckGo. JBrowser does not add telemetry. WebView2 and Windows may communicate with Microsoft for runtime updates, network protection or diagnostics; these are not disabled or represented as blocked. There is no ad/tracker blocker, third-party cookie policy, or HTTPS upgrade guarantee yet. Do not assume those protections are active.

See `HANDOVER.md` for unfinished work and known limitations.
