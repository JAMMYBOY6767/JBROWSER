# Desktop companion and hidden extras

Reload the extension, then open a new JammyOS tab.

## Companion

Settings → Appearance → Desktop companion. Enable the pixel cat, give it a name, and use Feed, Play or Nap. Choose fur colour, four sizes, a scarf or crown, roaming or perching, and Relaxed/Curious/Zoomies walking speeds. It trots through free desktop space, blinks, and breathes while napping. Play or Feed wakes it. Movement and reactions can be disabled together. Reduced motion also stops movement.

Walking routes avoid shortcuts, search, widgets, taskbar and open windows. If no space is safe, the pet hides. It never captures desktop clicks. Movement pauses while the tab is hidden and is cancelled when window positions change, before a fresh safe route is chosen.

## Terminal Easter eggs

- `xyzzy`: a clue to the hidden room and celebrations.
- `jammylab` or `lab`: open the research room.
- `lab reset`: remove all desktop experiments.
- `lab close`: close the room and reset its effects.
- `party on`: a bounded 20-second party. `party off` stops it; `party status` reports its state.
- `confetti`: one short blue-purple burst.
- `achievements`: list local discoveries.

Party Mode and JammyLab have no Settings, Spotlight, library or taskbar launch entries. Fortune can reveal a clue. A running lab appears in Task Manager like other windows. Lab switches operate only after the room is opened through the terminal.

Experiments are decorative overlays, never edits to saved themes, wallpaper, files or window positions. Close/minimize the lab or reset to remove them. Parties expire, stop when the tab is hidden, and stop with Escape or terminal Ctrl+C. Reduced motion replaces Party Mode with a static glow and suppresses confetti. Pet preferences and earned discoveries persist; parties and experiments do not.

## Verification

Applied frontend-design to the pixel specimen and native glass laboratory; UI/UX Pro Max to reversible effects and unobstructed controls; Web Interface Guidelines to focus, labels, contrast and overlay handling; relevant Vercel performance guidance to one desktop controller, bounded particles and listener/timer cleanup. This extension uses vanilla JavaScript, not React.

Automated checks cover validation, command errors, repeated-party limits, particle cleanup, reduced motion, hidden-tab cleanup, lab open/close, resets, achievements, persistence and Settings secrecy. Existing shell/filesystem, game outcomes, startup and screensaver regressions pass. No permissions, dependencies, remote fonts or services added.

Browser tools were unavailable during this update. Visual appearance, actual screen-reader output, pointer placement during live window dragging and installed-extension performance have not been verified in a browser.

Review source: https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md
