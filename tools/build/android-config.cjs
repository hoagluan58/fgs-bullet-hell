// Writes the Android build config with this machine's SDK and NDK paths, so the committed
// build-config/android.json holds no machine-specific paths.
// Usage: node android-config.cjs <source.json> <output.json>
// Reads ANDROID_SDK_ROOT and ANDROID_NDK_ROOT; when unset, Creator's Program Manager paths apply.
const fs = require('node:fs');
const path = require('node:path');

const [source, output] = process.argv.slice(2);
if (!source || !output) {
  throw Error('Usage: node android-config.cjs <source.json> <output.json>');
}

const config = JSON.parse(fs.readFileSync(source, 'utf8'));
const android = config.packages?.android;
if (!android) {
  throw Error(`${source} has no packages.android section; expected an Android build config.`);
}

const sdkPath = process.env.ANDROID_SDK_ROOT;
const ndkPath = process.env.ANDROID_NDK_ROOT;
if (sdkPath) android.sdkPath = sdkPath;
if (ndkPath) android.ndkPath = ndkPath;

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(config, null, 2));
console.log(`Android SDK: ${android.sdkPath ?? '(Creator preference)'}`);
console.log(`Android NDK: ${android.ndkPath ?? '(Creator preference)'}`);
