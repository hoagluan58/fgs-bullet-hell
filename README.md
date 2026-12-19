# FGS Bullet Hell

Open the project in Cocos Creator 3.7.4. Preview `assets/scenes/boot.scene` to exercise startup. Its controller loads `assets/scenes/game.scene` through the framework.

The game uses a 960×540 landscape design resolution. Fitting both axes preserves the full view on screens with different aspect ratios. The game scene uses an orthographic camera with `World` for arena and gameplay nodes and `HUD` for overlays and touch controls. The built-in 2D collision backend supports overlap detection. Gameplay code will enforce arena boundaries.

`World/Arena` contains a centered 896×480 playable floor using `textures/arena/Floor.png`, enclosed by four 16-pixel walls using `textures/arena/Wall.png`. The floor tiles at its native resolution; sliced walls preserve the texture's borders. Each wall has a matching `BoxCollider2D` for boundary overlap detection. The playable bounds in arena-local coordinates are x = −448…448 and y = −240…240; movement should account for the actor's radius inside those limits.

The player spawns at the center of the floor using `textures/player/Player.png`. Hold **W/A/S/D** to move up/left/down/right at 240 pixels per second. Diagonals keep the same speed, opposite keys cancel, and movement stops at the walls with the full 48×48 sprite inside the floor. Losing keyboard focus or disabling the player clears held input.

Player code lives in `assets/scripts/player`: `PlayerModel` owns position, movement and bounds without Cocos dependencies; `PlayerView` displays position; `PlayerController` connects the existing `InputService`, model and view. The player is a child of the floor so bounds come from its parent's `UITransform`, inset by the player's dimensions. Keep these transforms unscaled and unrotated. Change `speedPixelsPerSecond` on the controller in the Inspector to tune movement. Future input devices can supply model axes without changing movement rules, and visual changes belong in the view.

Run the movement and scene checks with Node.js 24 or newer: `node --test tests/*.test.mjs`. Preview `boot` and hold WASD, including diagonals and opposite keys, to check movement. Move against each wall and switch focus while holding a key to check stopping and input cleanup.

## Web builds

Import `build-config/web-desktop.json` or `build-config/web-mobile.json` in Cocos Creator's Build panel. Both profiles start in `boot`. The desktop profile uses a 960×540 embed, and the mobile profile requests landscape orientation.

To build from PowerShell, set `$creator` to the path to the Cocos Creator 3.7.4 executable and run the desired command from the repository root.

```powershell
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-desktop.json"
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-mobile.json"
```

Serve the generated `build/web-desktop` or `build/web-mobile` directory over HTTP.
