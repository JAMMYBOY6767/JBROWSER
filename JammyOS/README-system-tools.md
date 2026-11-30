# Spotlight, Task Manager and screensaver

## Spotlight
- Open with the dock search icon, Ctrl+K, Alt+Space, or the existing Ctrl+Space shortcut.
- Search built-in apps and saved web apps, plus file and folder names/paths in the shared virtual filesystem.
- Enter opens the selected result. Arrow keys select results. Escape or an outside click closes Spotlight.
- Basic arithmetic is evaluated directly in the result list: parentheses, +, -, *, /, %, ^ and **. No JavaScript is executed.
- Spotlight replaces the old fixed search bar. Terminal's `search` command still opens a web search.

## Task Manager
- Launch from App Library, Spotlight, or the terminal commands `htop` and `top`.
- CPU/RAM graphs, PIDs and memory figures are simulated and labeled accordingly.
- The app/window list is real, including minimized session windows.
- End Task uses the window's existing close action, including unsaved-work prompts. Cancelling a prompt keeps the app open. Closing a window does not delete its saved files.

## Screensaver
- Starts after 120 seconds of inactivity while the desktop tab is visible.
- Pointer, keyboard and wheel activity in app frames resets the timer too.
- Run `screensaver` in Terminal, or search for Screensaver in Spotlight, for an immediate preview.
- A glowing blue/purple browOS logo bounces across the full browser surface and changes hue on edge collisions.
- Mouse movement, a keypress or a click dismisses it. Hidden tabs do not start a screensaver.

## Theme
The interface uses dark translucent panels with blue/purple gradients, borders and hover states. Clock/accent colour inputs accept shades in this family; out-of-family colours fall back to matching blue/purple defaults. Wallpaper, window opacity, snapping, filesystem storage and app-session behaviour are retained.

## Validation
JavaScript syntax checks, shell/Snake regressions, arithmetic parser tests, and idle-timer tests passed. Browser checks covered Spotlight calculations, file search/opening, in-app keyboard shortcut, outside-click dismissal, htop launch, real End Task closure, and screensaver launch/dismissal. The idle tests exercise the exact 120-second timer, reset logic, edge bounce, hue changes and hidden-tab suspension with a controlled clock.

The automatic idle activation was also observed in the browser.
