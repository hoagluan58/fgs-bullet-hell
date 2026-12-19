// Fails when a build shows the Cocos splash screen, so it cannot come back unnoticed.
// Usage: node splash-check.cjs <build settings.json>
const fs = require('node:fs');

const settingsFile = process.argv[2];
if (!settingsFile) {
  throw Error('Usage: node splash-check.cjs <build settings.json>');
}

const splash = JSON.parse(fs.readFileSync(settingsFile, 'utf8')).splashScreen;
// The engine skips the splash when its time is 0 or it has no logo (cocos/game/splash-screen.ts).
const shown = Boolean(splash) && splash.totalTime > 0 && Boolean(splash.base64src);
if (shown) {
  console.error(`The Cocos splash shows for ${splash.totalTime} ms in ${settingsFile}.`);
  console.error('Expected "useSplashScreen": false in the build config (Build panel: untick Enable Splash).');
  process.exit(1);
}
console.log('Splash: off');
