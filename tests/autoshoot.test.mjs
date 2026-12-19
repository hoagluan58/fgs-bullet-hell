import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Cocos uses extensionless TypeScript imports; resolve them for Node's native TS runner.
registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
        const url = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
} });

const { NearestEnemySelector } = await import('../assets/scripts/combat/targeting/NearestEnemySelector.ts');
const { SingleShotPattern } = await import('../assets/scripts/combat/shooting/SingleShotPattern.ts');
const { SpreadShotPattern } = await import('../assets/scripts/combat/shooting/SpreadShotPattern.ts');
const { PlayerAutoShootModel } = await import('../assets/scripts/player/PlayerAutoShootModel.ts');
const origin = { x: 0, y: 0 };
const at = (x, y, radius = 16) => ({ position: { x, y }, radius });
const nearest = new NearestEnemySelector();

test('nearest selector returns null without candidates in range', () => {
    assert.equal(nearest.select(origin, 300, []), null);
    assert.equal(nearest.select(origin, 300, [at(300.001, 0)]), null);
});

test('nearest selector picks the closest center regardless of list order', () => {
    const close = at(-50, -50);
    const far = at(200, 0);
    assert.equal(nearest.select(origin, 300, [far, close]), close);
    assert.equal(nearest.select(origin, 300, [close, far]), close);
    assert.equal(nearest.select({ x: 190, y: 0 }, 300, [close, far]), far);
});

test('nearest selector includes the exact range and measures centers, not edges', () => {
    const edge = at(180, -240, 100);
    assert.equal(nearest.select(origin, 300, [edge]), edge);
    assert.equal(nearest.select(origin, 299.9, [edge]), null);
});

test('nearest selector keeps the first of equally distant candidates without mutating them', () => {
    const left = at(-100, 0);
    const right = at(100, 0);
    const candidates = [left, right];
    assert.equal(nearest.select(origin, 300, candidates), left);
    assert.equal(nearest.select(origin, 300, [right, left]), right);
    assert.deepEqual(candidates, [at(-100, 0), at(100, 0)]);
});

test('single shot aims one unit direction at the target and skips coincident centers', () => {
    const pattern = new SingleShotPattern();
    assert.deepEqual(pattern.directions(origin, { x: 0, y: -40 }), [{ x: 0, y: -1 }]);
    assert.deepEqual(pattern.directions({ x: 3, y: 4 }, { x: 3, y: 4 }), []);
});

// The shipped power-up: three shots 15° apart at twice the rate, for 5 seconds.
const BOOST = Object.freeze({ durationSeconds: 5, fireRateMultiplier: 2, pattern: new SpreadShotPattern(3, 15) });
const autoShoot = (interval = 0.5, range = 300, boost = BOOST) =>
    new PlayerAutoShootModel(range, interval, new NearestEnemySelector(), new SingleShotPattern(), boost);

test('auto-shoot waits a full interval, then fires at the nearest target in range', () => {
    const model = autoShoot();
    const targets = [at(0, 250), at(100, 0)];
    assert.deepEqual(model.update(0.25, origin, targets), []);
    assert.deepEqual(model.update(0.25, origin, targets), [{ x: 1, y: 0 }]);
    assert.deepEqual(model.update(0.25, origin, targets), []);
});

test('auto-shoot accepts fractional frames and fires at most once after a long frame', () => {
    const model = autoShoot(1);
    const targets = [at(100, 0)];
    for (let i = 0; i < 9; i++) assert.equal(model.update(0.1, origin, targets).length, 0);
    assert.equal(model.update(0.1, origin, targets).length, 1);
    assert.equal(model.update(10.25, origin, targets).length, 1);
    assert.equal(model.update(0.5, origin, targets).length, 0);
    assert.equal(model.update(0.25, origin, targets).length, 1);
});

test('switching targets keeps the cooldown and aims at the current nearest target', () => {
    const model = autoShoot();
    model.update(0.4, origin, [at(100, 0)]);
    assert.deepEqual(model.update(0.1, origin, [at(0, 50)]), [{ x: 0, y: 1 }]);
});

test('losing every target resets the delay until a target is reacquired', () => {
    const model = autoShoot();
    model.update(0.4, origin, [at(100, 0)]);
    assert.deepEqual(model.update(0.4, origin, [at(400, 0)]), []);
    assert.deepEqual(model.update(0.4, origin, [at(100, 0)]), []);
    assert.deepEqual(model.update(0.1, origin, [at(100, 0)]), [{ x: 1, y: 0 }]);
});

test('reset restarts the full delay', () => {
    const model = autoShoot();
    model.update(0.4, origin, [at(100, 0)]);
    model.reset();
    assert.deepEqual(model.update(0.4, origin, [at(100, 0)]), []);
    assert.equal(model.update(0.1, origin, [at(100, 0)]).length, 1);
});

test('a coincident target consumes the attack without producing a direction', () => {
    const model = autoShoot();
    assert.deepEqual(model.update(0.5, origin, [at(0, 0)]), []);
    assert.deepEqual(model.update(0.25, origin, [at(100, 0)]), []);
    assert.equal(model.update(0.25, origin, [at(100, 0)]).length, 1);
});

test('auto-shoot handles negative coordinates and ignores invalid frame times', () => {
    const model = autoShoot();
    const shooter = { x: -400, y: -200 };
    for (const dt of [-1, NaN, Infinity]) assert.deepEqual(model.update(dt, shooter, [at(-400, -100)]), []);
    assert.deepEqual(model.update(0.5, shooter, [at(-400, -100)]), [{ x: 0, y: 1 }]);
});

test('auto-shoot rejects invalid range and interval', () => {
    for (const range of [0, -1, NaN, Infinity]) assert.throws(() => autoShoot(0.5, range), /range/i);
    for (const interval of [0, -1, NaN, Infinity]) assert.throws(() => autoShoot(interval), /interval/i);
});

test('selector and pattern can be replaced independently', () => {
    const seen = [];
    const farthest = { select: (from, range, candidates) => { seen.push(range); return candidates.at(-1) ?? null; } };
    const spread = { directions: () => [{ x: 1, y: 0 }, { x: -1, y: 0 }] };
    const model = new PlayerAutoShootModel(120, 1, farthest, spread, BOOST);
    assert.deepEqual(model.update(1, origin, [at(10, 0), at(500, 0)]), [{ x: 1, y: 0 }, { x: -1, y: 0 }]);
    assert.deepEqual(seen, [120]);
    assert.deepEqual(new PlayerAutoShootModel(120, 1, farthest, new SingleShotPattern(), BOOST)
        .update(1, origin, [at(10, 0), at(0, -500)]), [{ x: 0, y: -1 }]);
});

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `expected ${actual} to be near ${expected}`);
const angleOf = ({ x, y }) => Math.atan2(y, x) * 180 / Math.PI;

test('a spread fans unit directions evenly around the aim, counterclockwise, with the middle shot exact', () => {
    const directions = new SpreadShotPattern(3, 15).directions(origin, { x: 0, y: 40 });
    assert.equal(directions.length, 3);
    directions.forEach((direction, i) => {
        near(Math.hypot(direction.x, direction.y), 1);
        near(angleOf(direction), 90 + (i - 1) * 15);
    });
    assert.deepEqual(directions[1], { x: 0, y: 1 });
});

test('a spread of one is the aim, and zero spacing gives parallel shots', () => {
    assert.deepEqual(new SpreadShotPattern(1, 15).directions(origin, { x: -5, y: 0 }), [{ x: -1, y: 0 }]);
    assert.deepEqual(new SpreadShotPattern(2, 0).directions(origin, { x: 3, y: 4 }),
        [{ x: 0.6, y: 0.8 }, { x: 0.6, y: 0.8 }]);
});

test('a spread with an even count straddles the aim', () => {
    const [right, left] = new SpreadShotPattern(2, 20).directions(origin, { x: 10, y: 0 });
    near(angleOf(right), -10);
    near(angleOf(left), 10);
});

test('a spread skips coincident centers and rejects an invalid count or spacing', () => {
    assert.deepEqual(new SpreadShotPattern(3, 15).directions({ x: 3, y: 4 }, { x: 3, y: 4 }), []);
    for (const count of [0, -1, 2.5, NaN, Infinity]) assert.throws(() => new SpreadShotPattern(count, 15), /count/);
    for (const spacing of [-1, 181, NaN, Infinity]) assert.throws(() => new SpreadShotPattern(3, spacing), /spacing/);
});

test('a boosted weapon fires the spread at the boosted rate', () => {
    const model = autoShoot();
    const targets = [at(100, 0)];
    assert.equal(model.update(0.5, origin, targets).length, 1);
    model.activateBoost();
    assert.deepEqual(model.update(0.125, origin, targets), []);
    const volley = model.update(0.125, origin, targets);
    assert.equal(volley.length, 3);
    assert.deepEqual(volley[1], { x: 1, y: 0 });
    assert.deepEqual(model.update(0.125, origin, targets), []);
    assert.equal(model.update(0.125, origin, targets).length, 3);
});

test('the boost ends after exactly its duration, counting down without a target', () => {
    const model = autoShoot();
    model.activateBoost();
    for (let i = 0; i < 49; i++) model.update(0.1, origin, []);
    assert.ok(model.boostRemainingSeconds > 0);
    model.update(0.1, origin, []);
    assert.equal(model.boostRemainingSeconds, 0);
    assert.equal(model.update(0.5, origin, [at(100, 0)]).length, 1);
});

test('the frame on which the boost runs out is still boosted', () => {
    const model = autoShoot();
    model.activateBoost();
    model.update(4.9, origin, []);
    assert.equal(model.update(0.25, origin, [at(100, 0)]).length, 3);
    assert.equal(model.boostRemainingSeconds, 0);
});

test('a second pickup refreshes the boost to its full duration without adding to it', () => {
    const model = autoShoot();
    model.activateBoost();
    model.update(3, origin, []);
    model.activateBoost();
    model.activateBoost();
    assert.equal(model.boostRemainingSeconds, 5);
});

test('the charge carries over when the boost starts', () => {
    const model = autoShoot();
    const targets = [at(100, 0)];
    model.update(0.25, origin, targets);
    model.activateBoost();
    assert.equal(model.update(0.125, origin, targets).length, 3);
});

test('the charge carries over when the boost ends', () => {
    const model = autoShoot();
    const targets = [at(100, 0)];
    model.activateBoost();
    model.update(4.875, origin, []);
    assert.deepEqual(model.update(0.125, origin, targets), []);
    assert.equal(model.boostRemainingSeconds, 0);
    assert.deepEqual(model.update(0.125, origin, targets), []);
    assert.deepEqual(model.update(0.125, origin, targets), [{ x: 1, y: 0 }]);
});

test('a long boosted frame fires one volley', () => {
    const model = autoShoot();
    model.activateBoost();
    assert.equal(model.update(10, origin, [at(100, 0)]).length, 3);
    assert.equal(model.boostRemainingSeconds, 0);
});

test('reset ends the boost and restarts the full delay', () => {
    const model = autoShoot();
    const targets = [at(100, 0)];
    model.update(0.25, origin, targets);
    model.activateBoost();
    model.reset();
    assert.equal(model.boostRemainingSeconds, 0);
    assert.deepEqual(model.update(0.25, origin, targets), []);
    assert.equal(model.update(0.25, origin, targets).length, 1);
});

test('invalid frame times neither count down the boost nor fire', () => {
    const model = autoShoot();
    model.activateBoost();
    for (const dt of [-1, NaN, Infinity]) assert.deepEqual(model.update(dt, origin, [at(100, 0)]), []);
    assert.equal(model.boostRemainingSeconds, 5);
});

test('auto-shoot rejects an invalid boost', () => {
    const pattern = new SingleShotPattern();
    for (const durationSeconds of [0, -1, NaN, Infinity]) {
        assert.throws(() => autoShoot(0.5, 300, { ...BOOST, durationSeconds }), /duration/);
    }
    for (const fireRateMultiplier of [0.5, 0, NaN, Infinity]) {
        assert.throws(() => autoShoot(0.5, 300, { ...BOOST, fireRateMultiplier, pattern }), /multiplier/);
    }
});
