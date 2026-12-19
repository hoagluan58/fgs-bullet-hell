// Fails when a build's game scripts contain a loosely compiled spread, so it cannot ship unnoticed.
// Creator 3.7.4 builds compile project scripts in Babel's loose mode, which turns [...x] into [].concat(x).
// That copies only arrays: a Set, Map or iterator becomes a one-element array holding x itself. The editor
// preview keeps native spread, so only builds break. Scripts copy with Array.from(x) instead.
// Babel's own [this].concat(args) in component constructors copies an array and is not matched.
// Usage: node spread-check.cjs <bundle index.js>...
const fs = require('node:fs');

const LOOSE_SPREAD = '[].concat(';
const CONTEXT_CHARS = 60;

const bundles = process.argv.slice(2);
if (bundles.length === 0) {
  throw Error('Usage: node spread-check.cjs <bundle index.js>...');
}

let found = 0;
for (const bundle of bundles) {
  const code = fs.readFileSync(bundle, 'utf8');
  for (let at = code.indexOf(LOOSE_SPREAD); at !== -1; at = code.indexOf(LOOSE_SPREAD, at + 1)) {
    found++;
    console.error(`${bundle}: ...${code.slice(Math.max(0, at - CONTEXT_CHARS), at + CONTEXT_CHARS)}...`);
  }
}
if (found > 0) {
  console.error(`Found ${found} loosely compiled spread(s). Expected none: replace [...x] in assets/ scripts with Array.from(x).`);
  process.exit(1);
}
console.log('Spread: none');
