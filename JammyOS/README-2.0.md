# JammyOS 2.0

Reload the extension in brave://extensions and open a fresh new tab.

## Multiple app windows

Click Terminal or Files again to open another independent window. Library apps also launch independently, including games, Calculator and Paint. Terminal windows share your persistent files but keep their own working directory, input, output and running command. Open three terminals and run tty-clock -s, cmatrix and neofetch separately.

Window title bars can be dragged. Drag to a left/right screen edge, or use the title-bar split buttons, to snap. The square restores normal sizing. Drag the bottom-right corner to resize. The small window buttons above the dock restore minimized windows. Green enters fullscreen; Escape restores it. Closing a terminal stops its process. Open windows are session-only and are not restored after reloading the new tab.

## Arcade and Paint

The library now includes 2048, Minesweeper and Pong alongside Snake, Memory and Tic-tac-toe.
- 2048: arrow keys or direction buttons slide and merge tiles.
- Minesweeper: first reveal is safe. Right-click to flag, or use Flag mode. Clear all non-mine squares.
- Pong: move your mouse/finger across the court to control the left paddle. First to five wins.
- Paint: brush colour/size, eraser, undo, clear and PNG export. Export before closing the window. Paint asks before discarding a changed canvas.

## Widgets and themes

Settings > Appearance > Themes & widgets provides Moonlight, Mint and Ember colour presets, a draggable sticky note and a draggable 25-minute focus timer. Themes preserve the wallpaper. Sticky-note content, visibility and widget positions save locally. The focus countdown is session-only. Appearance changes also apply to open app sessions.

## Spotify removed

The Spotify desktop card, dock button, settings category and web-player integration have been removed. The extension no longer requests scripting permission or Spotify host access. Native Spotify tracking is not included.

## Validation

All JavaScript files passed syntax checks. Existing shell and Snake logic regression tests passed. Browser checks covered three concurrent terminals (tty-clock, cmatrix, neofetch), split snapping, Paint launch, 2048 moves/merges, Minesweeper safe reveal, Pong start/pause, and theme/widget controls. Long game sessions and every fullscreen/browser combination have not been exhaustively tested.

Startup: icon128.png logo animation with a short synthesized four-note chime. Settings > Appearance > Startup has animation/sound toggles and Preview startup. The sound plays on the first interaction due to browser autoplay restrictions. The intro skips embedded app windows and repeats only for a new tab session. Click the intro or press Escape to skip.

Startup timing update: the chime is attempted after the animation fades away. If autoplay is blocked, the audio attempt expires without waiting for a later click. Skipping the animation is silent. Preview uses the same timing.
