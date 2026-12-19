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

const { PowerUpSpawnModel } = await import('../assets/scripts/powerup/PowerUpSpawnModel.ts');
const { PowerUpPickupModel } = await import('../assets/scripts/powerup/PowerUpPickupModel.ts');
const { PlayerClearanceSpawnRule, RandomEnemySpawnRule } = await import('../assets/scripts/enemy/EnemySpawnRule.ts');

const bounds = { left: -436, right: 436, bottom: -228, top: 228 };
// Places pickups along the x axis, one after another, so each spawn is told apart.
const counting = () => {
    let next = 0;
    return { pickPosition: () => ({ x: next++, y: 0 }) };
};
const spawner = (limit = 1, interval = 10, rule = counting()) => new PowerUpSpawnModel(bounds, rule, interval, limit);

test('nothing appears before the first full interval, then one appears', () => {
    const model = spawner();
    assert.equal(model.update(9.9, 0), null);
    assert.deepEqual(model.update(0.1, 0), { x: 0, y: 0 });
});

test('one pickup appears per interval while there is room, never two in one long frame', () => {
    const model = spawner(3);
    assert.deepEqual(model.update(10, 0), { x: 0, y: 0 });
    assert.deepEqual(model.update(35, 1), { x: 1, y: 0 });
    // The long frame's last partial interval (5 s) still counts.
    assert.equal(model.update(0, 2), null);
    assert.equal(model.update(4.9, 2), null);
    assert.deepEqual(model.update(0.1, 2), { x: 2, y: 0 });
});

test('a full floor restarts the wait, so a full interval follows once a pickup is gone', () => {
    const model = spawner();
    model.update(10, 0);
    assert.equal(model.update(30, 1), null);
    assert.equal(model.update(9.9, 0), null);
    assert.deepEqual(model.update(0.1, 0), { x: 1, y: 0 });
});

test('a limit of zero never spawns', () => {
    const model = spawner(0);
    assert.equal(model.update(100, 0), null);
});

test('invalid frame times spawn nothing and lose no waiting time', () => {
    const model = spawner();
    model.update(9, 0);
    for (const dt of [-1, NaN, Infinity]) assert.equal(model.update(dt, 0), null);
    assert.deepEqual(model.update(1, 0), { x: 0, y: 0 });
});

test('the spawn model rejects invalid bounds, interval and limit', () => {
    const rule = counting();
    for (const interval of [0, -1, NaN, Infinity]) assert.throws(() => spawner(1, interval), /interval/);
    for (const limit of [-1, 1.5, NaN]) assert.throws(() => spawner(limit), /limit/);
    for (const invalid of [{ ...bounds, left: NaN }, { ...bounds, left: 500 }, { ...bounds, top: -500 }]) {
        assert.throws(() => new PowerUpSpawnModel(invalid, rule, 10, 1), /bounds/);
    }
});

test('placement with the enemy rules stays inside the bounds and away from the player', () => {
    const player = { x: 0, y: 0 };
    let seed = 1;
    // A fixed linear congruential sequence, so the picks are spread out but repeatable.
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const rule = new PlayerClearanceSpawnRule(new RandomEnemySpawnRule(random), 120, () => player);
    const model = new PowerUpSpawnModel(bounds, rule, 1, 1);
    for (let i = 0; i < 200; i++) {
        const position = model.update(1, 0);
        assert.ok(position.x >= bounds.left && position.x <= bounds.right, `x ${position.x}`);
        assert.ok(position.y >= bounds.bottom && position.y <= bounds.top, `y ${position.y}`);
        assert.ok(Math.hypot(position.x - player.x, position.y - player.y) >= 120, `distance at ${position.x}, ${position.y}`);
    }
});

const circle = (x, y, radius) => ({ position: { x, y }, radius });
const pickupAt = circle(0, 0, 12);

test('a pickup waits while the player is apart, and is collected on overlap', () => {
    const model = new PowerUpPickupModel(8);
    assert.equal(model.update(1, pickupAt, circle(36.01, 0, 24)), 'waiting');
    assert.equal(model.update(1, pickupAt, circle(20, 0, 24)), 'collected');
});

test('touching edges collect a pickup', () => {
    assert.equal(new PowerUpPickupModel(8).update(0.1, pickupAt, circle(0, -36, 24)), 'collected');
});

test('an untouched pickup expires at exactly its lifetime', () => {
    const model = new PowerUpPickupModel(8);
    for (let i = 0; i < 79; i++) assert.equal(model.update(0.1, pickupAt, null), 'waiting');
    assert.equal(model.update(0.1, pickupAt, null), 'expired');
});

test('a touch on the frame a pickup would expire still collects it', () => {
    const model = new PowerUpPickupModel(8);
    model.update(7.9, pickupAt, null);
    assert.equal(model.update(0.5, pickupAt, circle(0, 0, 24)), 'collected');
});

test('a collected or expired pickup keeps its state', () => {
    const collected = new PowerUpPickupModel(8);
    collected.update(0, pickupAt, circle(0, 0, 24));
    assert.equal(collected.update(10, pickupAt, null), 'collected');
    const expired = new PowerUpPickupModel(8);
    expired.update(8, pickupAt, null);
    assert.equal(expired.update(0, pickupAt, circle(0, 0, 24)), 'expired');
});

test('invalid frame times do not age a pickup', () => {
    const model = new PowerUpPickupModel(8);
    for (const dt of [-1, NaN, Infinity]) assert.equal(model.update(dt, pickupAt, null), 'waiting');
    assert.equal(model.update(7.9, pickupAt, null), 'waiting');
});

test('the pickup model rejects an invalid lifetime', () => {
    for (const lifetime of [0, -1, NaN, Infinity]) assert.throws(() => new PowerUpPickupModel(lifetime), /lifetime/);
});
