@echo off
rem Builds the game with Cocos Creator 3.7.4 from the command line.
rem Usage: build.bat [web ^| android ^| all]   (default: all)
rem   COCOS_CREATOR     path to CocosCreator.exe (default: the 3.7.4 install below)
rem   ANDROID_SDK_ROOT  Android SDK for the APK (default: Creator's Program Manager setting)
rem   ANDROID_NDK_ROOT  Android NDK for the APK (default: Creator's Program Manager setting)
rem   JAVA_HOME         JDK used by Gradle for the APK
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
set "DEFAULT_CREATOR=D:\Apps\cocos\editors\Creator\3.7.4\CocosCreator.exe"
rem Creator's command-line build exits with 36 on success, 32 on invalid options, 34 on build errors.
set "CREATOR_BUILD_SUCCESS=36"

set "TARGET=%~1"
if "%TARGET%"=="" set "TARGET=all"
if /i not "%TARGET%"=="web" if /i not "%TARGET%"=="android" if /i not "%TARGET%"=="all" (
    echo Unknown target "%TARGET%". Expected web, android or all.
    echo Usage: build.bat [web^|android^|all]
    exit /b 2
)

set "CREATOR=%COCOS_CREATOR%"
if "%CREATOR%"=="" set "CREATOR=%DEFAULT_CREATOR%"
if not exist "%CREATOR%" (
    echo Cocos Creator not found at "%CREATOR%".
    echo Set COCOS_CREATOR to CocosCreator.exe ^(default: %DEFAULT_CREATOR%^).
    exit /b 1
)

where node >nul 2>nul || (
    echo node was not found on PATH; it runs the build checks in tools\build.
    exit /b 1
)

if /i "%TARGET%"=="android" goto android

:web
echo === Building web-desktop ===
call :creator_build "%ROOT%\build-config\web-desktop.json" || exit /b 1
node "%ROOT%\tools\build\splash-check.cjs" "%ROOT%\build\web-desktop\src\settings.json" || exit /b 1
node "%ROOT%\tools\build\spread-check.cjs" "%ROOT%\build\web-desktop\assets\main\index.js" || exit /b 1
echo Web build: %ROOT%\build\web-desktop
if /i "%TARGET%"=="web" exit /b 0

:android
echo === Building Android ===
set "ANDROID_CONFIG=%ROOT%\temp\build\android.json"
node "%ROOT%\tools\build\android-config.cjs" "%ROOT%\build-config\android.json" "%ANDROID_CONFIG%" || exit /b 1
call :creator_build "%ANDROID_CONFIG%" || exit /b 1
node "%ROOT%\tools\build\spread-check.cjs" "%ROOT%\build\android\assets\main\index.js" || exit /b 1
rem The 3.7 command line has no Make step, so it never compiles an APK. Any APK under build\android
rem is from an earlier editor Make, so the script does not report one as this run's result.
if not exist "%ROOT%\build\android\proj" (
    echo The Android native project was not generated in build\android\proj.
    echo Build Android from the editor's Build panel: import build-config\android.json, Build, then Make.
    exit /b 1
)
echo Android project exported to build\android. Compile the APK with Make in the editor's Build panel.
exit /b 0

rem Runs one Creator build from a config file and fails unless Creator reports success.
:creator_build
"%CREATOR%" --project "%ROOT%" --build "configPath=%~1"
set "CREATOR_EXIT=%ERRORLEVEL%"
if not "%CREATOR_EXIT%"=="%CREATOR_BUILD_SUCCESS%" (
    echo Creator build failed for %~1 with exit code %CREATOR_EXIT%.
    exit /b 1
)
exit /b 0
