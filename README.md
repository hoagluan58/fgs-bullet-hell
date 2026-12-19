# FGS Bullet Hell

Open the project in Cocos Creator 3.7.4. Preview `assets/scenes/boot.scene` to exercise startup. Its controller loads `assets/scenes/game.scene` through the framework.

The game uses a 960×540 landscape design resolution. Fitting both axes preserves the full view on screens with different aspect ratios. The game scene uses an orthographic camera with `World` for arena and gameplay nodes and `HUD` for overlays and touch controls. The built-in 2D collision backend supports overlap detection. Gameplay code will enforce arena boundaries.

## Web builds

Import `build-config/web-desktop.json` or `build-config/web-mobile.json` in Cocos Creator's Build panel. Both profiles start in `boot`. The desktop profile uses a 960×540 embed, and the mobile profile requests landscape orientation.

To build from PowerShell, set `$creator` to the path to the Cocos Creator 3.7.4 executable and run the desired command from the repository root.

```powershell
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-desktop.json"
& $creator --project $PWD.Path --build "configPath=$($PWD.Path)/build-config/web-mobile.json"
```

Serve the generated `build/web-desktop` or `build/web-mobile` directory over HTTP.
