# JBrowser handover

## Completed

- Project root resolved to `C:\Users\jammy67\Desktop\JBROWSER`; original JammyOS source is inside it.
- Tauri 2 multi-WebView architecture with separate toolbar, JammyOS and website contexts.
- Browser tabs, navigation, address search, reorder, pin, duplicate, bookmarks, history and session persistence.
- JammyOS assets reused as home page. Home search and website links are intercepted into real browser tabs.
- Private WebViews use incognito storage and do not enter history or session state. New website permission requests are denied.
- Light/dark/system toolbar appearance and basic command palette.
- Browser theme and bookmark JSON export/import. JammyOS retains its separate desktop configuration export/import.
- Live Windows check: JammyOS search opened `https://example.com/` in a separate WebView2 tab. Bookmark and session restoration passed. The menu and settings panel were visually checked. Browser settings export and import both passed with a JSON test file.
- Optimized x64 NSIS installer built at `release/JBrowser_0.1.0_x64-setup.exe` with the WebView2 offline installer. SHA-256: `D618506820C6DB506812735DB0459A959C5CC93D18C509AECD49891EAC50A546`.
- Release executable opened without Vite, restored tabs, and displayed packaged JammyOS assets. Startup to first native window: 1.47 seconds on this PC.

## Next work, in priority order

1. Verify JammyOS apps and storage in the built WebView. Adapt extension-only tab/terminal commands through a narrow home-only bridge if needed.
2. Implement reliable downloads with progress and destination selection; recently closed tabs; multiple windows; native keyboard accelerators while pages are focused.
3. Add actual request blocking through maintained filter lists and WebView2 request interception, with real counters. Add per-site controls and cookie management.
4. Expand settings only as each feature works. Combine the two existing preference exports if a narrow home-only bridge can be designed and verified.
5. Add workspace/tab group and suspension features, then reduce WebView2 process and memory use without weakening isolation.

## Known limitations

- The browser is an early functional milestone, not a full privacy browser. No verified ad/tracker blocking, third-party cookie restrictions, GPC or automatic data deletion.
- Website permission requests are denied without a management UI; some sites will lack camera, microphone or location.
- Toolbar shortcuts only work while the toolbar WebView has focus. External page keyboard integration needs native handling.
- Downloads currently emit start/finish events, with WebView2 default destination; there is no progress UI.
- JammyOS has a separate export; notes and terminal files are not part of JBrowser's browser preference export. The import confirmation remains visible until another state update.
- Opening menus hides the active page while the trusted toolbar WebView expands to display the panel. This is functional but visually abrupt.
- JammyOS Chrome extension APIs such as `chrome.tabs` in its terminal are not yet bridged. Most JammyOS storage uses its localStorage fallback.
- Navigation, popups and external links need live verification. WebView2 and Windows runtime traffic remains outside JBrowser control.
- Practical release baseline with one home tab and one website tab on this PC: 10 related processes, 564 MB combined working set, 248.9 MB combined private memory, and 9.9% of one CPU core over a 3-second sample. First native window appeared after 1.47 seconds. These are snapshots, not typical or optimized results.
