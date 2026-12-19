# FGS Bullet Hell

A top-down survival bullet hell built with Cocos Creator 3.7.4. Survive 60 seconds against chasing and shooting enemies while your ship fires automatically.

## Run

Open the project in Cocos Creator 3.7.4 and preview `assets/scenes/boot.scene`. It loads `assets/scenes/game.scene`.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | W / A / S / D | Stick on the left half of the screen |
| Dash (invulnerable, 1 s cooldown) | Space | DASH button |
| Shoot | Automatic at the nearest enemy in range | Automatic |

Gold stars give a 5-second triple-shot boost.

## Tuning

Balance values live in `assets/resources/config`: `match.json`, `player.json` and `enemies.json`. Edit one and preview again.

## Tests

Requires Node.js 24 or newer.

```powershell
node --test tests/*.test.mjs
```

The runtime tests need the TypeScript compiler bundled with Cocos:

```powershell
$env:COCOS_TYPESCRIPT_PATH = '<Creator>/resources/app.asar.unpacked/node_modules/typescript'; node --test tests/runtime/*.test.cjs
```

## Build

```powershell
.\build.bat web
```

```powershell
.\build.bat android
```

`all` (the default) builds both. The APK needs an extra Gradle step; see [BUILDING.md](BUILDING.md).

## Project layout

- `assets/scripts`: gameplay (`player`, `enemy`, `combat`, `projectile`, `powerup`, `match`), plus `fx`, `ui`, `audio` and `config`
- `assets/framework/services`: shared services (assets, audio, events, pooling, scenes)
- `tests`: Node tests; `tools/build` and `tools/perf`: build checks and profiling

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): gameplay rules, code structure, config, effects, pooling, UI, audio and the manual check list
- [BUILDING.md](BUILDING.md): build details, the APK route and profiling
