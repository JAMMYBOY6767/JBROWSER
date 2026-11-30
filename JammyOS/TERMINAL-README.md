# browOS terminal

Open using the >_ taskbar button, Terminal in the desktop/menu context menu, or Ctrl+Alt+T.

Try:

    help
    mkdir -p projects/demo
    echo "hello browOS" > projects/demo/hello.txt
    cat projects/demo/hello.txt | grep hello
    ls projects/demo
    download projects/demo/hello.txt
    tabs
    open github.com
    neofetch
    cowsay I live in your browser
    Cmatrix

The terminal supports command history, Tab completion, quoted paths, pipes, output redirection, a draggable window and maximize/restore. Ctrl+C or Escape stops Matrix. Escape again closes the terminal.

This is a working JavaScript shell with a virtual filesystem stored separately in your browser profile. It cannot run installed Linux/Windows executables, apt, SSH or native system commands. Files are not host computer files. Download exports individual files. Existing desktop settings export/reset does not include terminal data. Browser storage removal removes terminal files. Avoid editing terminal files in multiple new-tab windows simultaneously: the last saved terminal workspace wins.

To install the updated copy: open chrome://extensions (or your Chromium browser's extensions page), enable Developer mode, and use Load unpacked to select this JammyOS folder. If updating the existing extension folder, click its Reload button, then open a fresh new tab.

Validation: JavaScript syntax checks and automated shell tests cover file creation/copy/move/removal, saved-state reload, quotes, pipes, redirects, invalid commands, protected directories and the Cmatrix alias. Browser UI and extension APIs still need a live browser smoke test.

## Desktop update

Centered Settings now uses category navigation and macOS-style traffic-light controls. Files and the text editor use the same window styling. Terminal includes a custom J ASCII logo in neofetch.

Click the blue folder in the dock to open Files. Use + Text file, enter a name, and type in the editor. Save changes (or Ctrl+S) stores the file. Folders, rename, delete, folder search and text-file export are supported. Files and Terminal share /home/jammy; try cat filename.txt. Red closes, yellow minimizes, and green toggles maximize. Reopen minimized apps from the dock; reopen the editor by opening its file. Saved files survive new tabs and browser restarts in the same profile.

Validation for this update: browser preview verified Settings category navigation, file creation, text editing/saving, terminal access to the saved file, and the custom J logo. Automated shell regression tests also passed.

## Live clock and per-app appearance

Run tty-clock for a centered digital clock, or tty-clock -s -12 -C 5 for seconds, 12-hour time and purple digits. -C accepts colours 0–7. Use tty-clock --help for options. Press q while the command input is focused, Escape, or Ctrl+C to stop. Closing/minimizing Terminal also stops the animation.

Each window title bar has a sliders button that opens its appearance settings. Files and its text editor share their appearance. The taskbar has its own sliders button and a right-click shortcut. Opacity, background blur and corner roundness are stored separately for Settings, Terminal, Files and Taskbar. Low opacity and zero blur reveal your wallpaper clearly while keeping foreground text opaque. These appearance settings are stored separately from the existing desktop backup/reset.

Validated in the browser preview: live seconds and custom colour, q exit restoring shell output, appearance changes and persistence across reload. Existing shell regression tests passed.

Appearance controls are now in Settings > Appearance. Choose Settings, Terminal, Files & text editor, or Taskbar. The separate appearance pop-up and sliders buttons have been removed; saved preferences are preserved.

Settings > Clock now includes a big-clock colour picker, font weight (100–900), a tty-clock colour picker, and wallpaper-inspired palette presets. Default colours are sunset peach and lavender. Clock styles are saved with desktop settings and included in its export/import. tty-clock uses your saved colour unless -C overrides it for that run.

## Desktop shortcuts and fullscreen

Right-click the taskbar background or built-in app icons for a custom menu: launch Files/Terminal, open Clock or Taskbar settings, toggle the desktop clock, launch tty-clock/Matrix, and Show desktop. Website pins retain their existing edit/unpin menu.

Ctrl+Space opens a searchable launcher for apps, settings and built-in actions. Arrow keys navigate; Enter opens the selected action.

The green window control enters browser fullscreen, hiding the app title bar and dock. Escape or the subtle upper-right Exit fullscreen button restores the window. If the browser refuses fullscreen, the app fills the available viewport instead.

cmatrix now uses a transparent canvas with fading trails and a transparent terminal surface. It resizes with the window. Ctrl+C or Escape stops it; in fullscreen, Escape restores the window first. Normal terminal transparency returns when Matrix stops.

Browser checks passed for custom taskbar menu, transparent Matrix styles, fullscreen/restore, launcher search, and navigation to Taskbar appearance. Shell regression tests passed.

App Library: open the grid icon in the dock, the taskbar menu, or Ctrl+Space. Includes existing apps, Calculator, Memory and two-player Tic-tac-toe. Add web app saves an http(s) website/game launcher that opens in a new tab. Custom launchers persist in browser storage. This is a local app library, not a marketplace or arbitrary extension installer. Library browsing and calculator arithmetic were verified in the browser preview; games and custom-launcher persistence need further play-testing.

Snake is available in App Library > Games. Arrow keys/WASD steer, Space pauses, R restarts. The game pauses when hidden or the browser loses focus; best scores save locally. Launcher now uses a four-tile SVG icon. Automated movement/collision tests and browser start/pause checks passed.
