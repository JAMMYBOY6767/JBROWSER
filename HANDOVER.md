# JBrowser handover

## Completed

- Project root resolved to `C:\Users\jammy67\Desktop\JBROWSER`; original JammyOS source is inside it.
- Tauri 2 multi-WebView architecture with separate toolbar, JammyOS and website contexts.
- Browser tabs, navigation, address search, reorder, pin, duplicate, bookmarks, history and session persistence.
- JammyOS assets reused as home page. Home search and website links are intercepted into real browser tabs.
- Private WebViews use incognito storage and do not enter history or session state. New website permission requests are denied.
- Light/dark/system toolbar appearance and basic command palette.

## Next work, in priority order

1. Finish build, run and test on Windows. Fix any Tauri compile or runtime errors. Create a stable Git checkpoint.
2. Verify JammyOS apps and storage in the built WebView. Adapt extension-only tab/terminal commands through a narrow home-only bridge if needed.
3. Implement reliable downloads with progress and destination selection; recently closed tabs; multiple windows; native keyboard accelerators while pages are focused.
4. Add actual request blocking through maintained filter lists and WebView2 request interception, with real counters. Add per-site controls and cookie management.
5. Expand settings only as each feature works. Add portable export/import excluding cookies, tokens and passwords.
6. Add workspace/tab group and suspension features, then installer and performance measurements.

## Known limitations

- The browser is an early functional milestone, not a full privacy browser. No verified ad/tracker blocking, third-party cookie restrictions, GPC or automatic data deletion.
- Website permission requests are denied without a management UI; some sites will lack camera, microphone or location.
- Toolbar shortcuts only work while the toolbar WebView has focus. External page keyboard integration needs native handling.
- Downloads currently emit start/finish events, with WebView2 default destination; there is no progress UI.
- JammyOS Chrome extension APIs such as `chrome.tabs` in its terminal are not yet bridged. Most JammyOS storage uses its localStorage fallback.
- Navigation, popups and external links need live verification. WebView2 and Windows runtime traffic remains outside JBrowser control.
