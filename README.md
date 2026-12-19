# FGS Bullet Hell

Open the project in Cocos Creator 3.7.4. Preview `assets/scenes/boot.scene` to exercise startup. Its controller loads `assets/scenes/game.scene` through the framework.

The game uses a 960×540 landscape design resolution. Fitting both axes preserves the full view on screens with different aspect ratios. The game scene uses an orthographic camera with `World` for arena and gameplay nodes and `HUD` for overlays and touch controls. The built-in 2D collision backend supports overlap detection. Gameplay code will enforce arena boundaries.

`World/Arena` contains a centered 896×480 playable floor using `textures/arena/Floor.png`, enclosed by four 16-pixel walls using `textures/arena/Wall.png`. The floor tiles at its native resolution; sliced walls preserve the texture's borders. Each wall has a matching `BoxCollider2D` for boundary overlap detection. The playable bounds in arena-local coordinates are x = −448…448 and y = −240…240; movement should account for the actor's radius inside those limits.

The player spawns at the center of the floor using `textures/player/Player.png`. Hold **W/A/S/D** to move up/left/down/right at 240 pixels per second. Diagonals keep the same speed, opposite keys cancel, and movement stops at the walls with the full 48×48 sprite inside the floor. Losing keyboard focus or disabling the player clears held input.

Player code lives in `assets/scripts/player`: `PlayerModel` owns position, movement and bounds without Cocos dependencies; `PlayerView` displays position; `PlayerController` connects the existing `InputService`, model and view. The scene's player is a linked instance of `assets/prefabs/Player.prefab`, with its sprite, UITransform, PlayerView, PlayerController and HealthController attached. The player is a child of the floor so bounds come from its parent's `UITransform`, inset by the player's dimensions. Keep these transforms unscaled and unrotated. Change `speedPixelsPerSecond` on the prefab's controller in the Inspector to tune movement. Future input devices can supply model axes without changing movement rules, and visual changes belong in the view.

Enemies appear as stationary red circles (32 pixels across), starting immediately and spawning once per second at random positions across the floor, up to 20 enemies. Their full bodies stay inside the walls. They have no movement, attacks or collisions yet; placements may overlap other enemies or the player. Tune `intervalSeconds` and `maxEnemies` on the floor's `EnemySpawnController` in the Inspector before previewing. Disabling the controller pauses spawning; re-enabling it resumes without clearing enemies.

Enemy spawning lives in `assets/scripts/enemy`. `EnemySpawnModel` owns timing and the population limit, `EnemySpawnRule` defines the placement contract, and `RandomEnemySpawnRule` samples uniformly inside floor bounds inset by the enemy prefab's dimensions and anchor. To add another placement rule, implement `pickPosition(bounds)` and pass it to the model where the controller creates it. `EnemySpawnController.enemyPrefab` references `assets/prefabs/Enemy.prefab` and instantiates it for each spawn. The prefab has UITransform, Graphics, EnemyView, EnemyController and HealthController attached. `EnemyView` draws the placeholder circle using the prefab's dimensions and Graphics fill color, including in the editor. Randomness is injected into the random rule for deterministic tests. Like the player, the enemy prefab root and spawner use unscaled, unrotated floor-local coordinates.

Run the movement, spawn and scene checks with Node.js 24 or newer: `node --test tests/*.test.mjs`. Preview `boot` and hold WASD, including diagonals and opposite keys, to check movement. Move against each wall and switch focus while holding a key to check stopping and input cleanup. Check that red enemies appear throughout the floor, stay still, and stop spawning at 20; restart the preview to see a new random layout.

The player starts with 100 HP and enemies with 30 HP. Tune `maxHealth` on each prefab's PlayerController or EnemyController in the Inspector before previewing. Each actor initializes its attached `HealthController` during setup; actor components are configured in the prefabs rather than added at runtime. Future attacks can call `targetNode.getComponent(HealthController).takeDamage(amount)` after the target has loaded, and read `currentHealth`, `maxHealth` and `isDead`. Maximum HP must be a positive safe integer; damage must be a nonnegative safe integer. Invalid values throw, zero damage does nothing, and overkill clamps HP to zero. Damage returns `{ damageApplied, died }`, where `died` is true only for the lethal hit. Dead actors cannot take further damage or revive.

`assets/scripts/combat/HealthModel` owns HP without Cocos dependencies. `HealthController` exposes that model to node components and emits `HealthController.DIED` on its node once after lethal damage. It does not decide what death does: `PlayerController` deactivates the player and clears input; `EnemyController` deactivates, detaches and destroys the enemy, immediately freeing its spawn slot. Both remove their death listeners on destruction. The movement model stays independent of health; the player controller stops movement updates after death. New enemy behaviors can share the same health component without duplicating damage rules. Attacks, contact damage, health UI and restart behavior are not implemented yet.

## Web builds

Import `build-config/web-desktop.json` or `build-config/web-mobile.json` in Cocos Creator's Build panel. Both profiles start in `boot`. The desktop profile uses a 960×540 embed, and the mobile profile requests landscape orientation.

To build from PowerShell, set `$creator` to the path to the Cocos Creator 3.7.4 executable and run the desired command from the repository root.

```powershell
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-desktop.json"
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-mobile.json"
```

Serve the generated `build/web-desktop` or `build/web-mobile` directory over HTTP.
