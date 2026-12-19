# Builds and profiling

## Builds

The release targets are web-desktop and an Android APK. `build.bat` at the repository root builds them with Cocos Creator 3.7.4:

```powershell
.\build.bat web
.\build.bat android
.\build.bat all
```

The default is `all`, which builds web, then Android, and stops at the first failure. The script looks for Creator at `COCOS_CREATOR`, falling back to `D:\Apps\cocos\editors\Creator\3.7.4\CocosCreator.exe`. Creator's command-line build exits with 36 on success; the script treats any other code as a failure. `node` must be on `PATH` for the checks in `tools/build`.

- **Web:** `build-config/web-desktop.json` builds `build/web-desktop`; serve it over HTTP. `build-templates/web-desktop` replaces Creator's page: a black page without the Cocos header, footer or frame border, with the 960×540 game centered.
- **Android:** `build-config/android.json` (package `com.fgs.bullethell`, landscape, `arm64-v8a`, debug keystore). The script copies it to `temp/build/android.json` and adds `ANDROID_SDK_ROOT` and `ANDROID_NDK_ROOT` when they are set, so the committed config has no machine paths; otherwise Creator's Program Manager paths apply. Gradle uses `JAVA_HOME`. The 3.7.4 Android project uses Gradle 6.5.1 and Android Gradle plugin 4.1.0; see **APK** below for the toolchain versions that build it.
- **`build-config/web-mobile.json`** is kept, but the script does not build it.

`native/engine` is the project-owned native template; Creator copies it into each Android build, so commit changes to it.

**Texture compression:** `Gameplay.pac` and `UI.pac` use the `atlas-astc-webp` preset (Project Settings → Texture Compression, stored in `settings/v2/packages/builder.json`). Web builds ship each atlas as WebP (quality 80) with the PNG as fallback. Android builds ship ASTC 4×4, then ETC2 RGBA, then PNG. At runtime the engine loads the first of these formats that the device supports. Sprites inside an atlas cannot use `repeat` wrap mode: the tiled floor and the sliced walls get their repetition from sprite geometry, so keep their textures at `clamp-to-edge`.

**Splash:** both configs set `"useSplashScreen": false`, which is the Build panel's Enable Splash checkbox, so builds show no Cocos splash. `build.bat` fails a web build whose settings still contain a splash.

**No spread copies in scripts:** builds compile project scripts in Babel's loose mode, which turns `[...x]` into `[].concat(x)`. That copies only arrays: a Set, Map or iterator becomes a one-element array holding `x` itself. The editor preview keeps native spread, so the bug only shows in builds (it once stopped every `EventService` listener, so the match never ended when the player died). Copy with `Array.from(x)` instead. `build.bat` fails a web or Android build whose scripts still contain `[].concat(`.

**Phone render scale:** phones render at 75% resolution, and the display scales the image up. Creator 3.7.4 has no public render-scale API, and shrinking the swapchain from a game script would leave touch positions at full size, so the scale is applied before the engine starts:

- The web template lowers `window.devicePixelRatio` on phones, capped at the engine's maximum of 2 before scaling. The engine sizes the canvas and maps pointers from that value, so both scale together.
- `AppActivity` in `native/engine/android` gives the game surface a fixed buffer at 75% of the view size, and scales touches by the same factor.

Both use a `PHONE_RENDER_SCALE` constant. Neither has been checked on a device yet.

**Editor preview:** `preview-template/index.ejs` replaces Creator's preview page. It keeps the preview toolbar, loading bar and error panel. Like the web template, it uses a black page and canvas with no frame border, and applies the same phone render scale. A copy of the render-scale script lives in each template, so change both together.

**APK:** the 3.7 command line only exports the Android project; it has no Make step, so `build.bat android` never compiles an APK. The working route:

1. Toolchain, outside the repository: JDK 11 (Temurin) and an Android SDK with `platforms;android-30`, `build-tools;30.0.3`, `ndk;21.4.7075529` and `cmake;3.10.2.4988404`. On the development machine they are in `D:\Apps\Java\jdk-11.0.33.1+1` and `D:\Apps\Android\Sdk`. Gradle 6.5.1 cannot run on JDK 17, and Android Gradle plugin 4.1 cannot use build-tools 31 or newer.
2. Write the config with this machine's paths:
   ```powershell
   $env:ANDROID_SDK_ROOT = 'D:\Apps\Android\Sdk'; $env:ANDROID_NDK_ROOT = 'D:\Apps\Android\Sdk\ndk\21.4.7075529'; node tools/build/android-config.cjs build-config/android.json temp/build/android.json
   ```
3. In the editor's Build panel, import `temp/build/android.json` and click **Build** (not Make, unless Creator was started with `JAVA_HOME` pointing at JDK 11).
4. Compile with Gradle in the generated `proj` folder (`build/<task output name>/proj`). Creator writes `PROP_BUILD_TOOLS_VERSION=28.0.0`, so override it:
   ```powershell
   $env:JAVA_HOME = 'D:\Apps\Java\jdk-11.0.33.1+1'; .\gradlew.bat assembleRelease -PPROP_BUILD_TOOLS_VERSION=30.0.3
   ```
   The APK is in `proj/build/fgs-bullet-hell/outputs/apk/release`, signed with Creator's debug keystore.

**Known issue:** on this machine the command-line Android build starts before Creator registers its `android` and `native` build plugins. It then packages assets into `build/android` but does not generate `build/android/proj`, and `build.bat` stops with a message.

## Profiling

**DEBUG button:** the game scene has a DEBUG button in the top-right corner, in every build. Each tap or click shows or hides the engine's stats panel at the bottom left: frame time, FPS, draw calls, triangles, logic and render time, and GPU memory. Use it in release builds, which is where timings mean something; a Debug build runs slower. The panel adds a few draw calls of its own, so compare runs that both have it on.

`tools/perf` measures a desktop web export in headless Edge, using only Node 24 built-ins. `run.cjs` serves the export on `127.0.0.1:8765` and drives Edge through its debugging port `9228`. It then runs `scenario.js` in the page and records engine CPU time (`Director.tick`), render CPU time, GPU time and draw calls per frame. Stress cases replace natural play with a fixed number of stationary, invulnerable enemies, plus injected player shots and explosions.

```powershell
node tools/perf/run.cjs --build build/web-desktop --out temp/perf/current --only stress-500,stress-150
node tools/perf/run.cjs --build build/web-desktop --out temp/perf/current --followup --only stress-150-mixed,normal-motion
node tools/perf/run.cjs --build build/web-desktop --out temp/perf/current --diagnostic
node tools/perf/analyze.cjs --out temp/perf/current
```

`--build` defaults to `build/web-desktop` and `--out` to `temp/perf`. `--only` picks cases by name from the selected set. `--diagnostic` adds CPU, heap and GC captures, and `analyze.cjs` ranks their CPU time and allocation sites. Heap sampling slows the page, so compare timings only between runs without `--diagnostic`. To compare two builds, copy each export to its own folder, then run the same cases on both under the same conditions. Throttled runs show up as a low frame count with one-second frame gaps (`intervalP99` near 1000); discard and repeat them. The `grid` and `squaredCollision` case options patch `ProjectileModel` in the page to try prototypes, so they depend on its private fields.
