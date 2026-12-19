import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { EnemySpawnModel } from '../assets/scripts/enemy/EnemySpawnModel.ts';
import { RandomEnemySpawnRule } from '../assets/scripts/enemy/EnemySpawnRule.ts';

const bounds = { left: -432, right: 432, bottom: -224, top: 224 };
const createSpawner = (limit = 20) => new EnemySpawnModel(bounds,
    new RandomEnemySpawnRule(() => 0.5), 1, limit);

test('random placement samples both axes across the full usable floor', () => {
    const samples = [0, 0.25, 0.5, 0.75, 1 - Number.EPSILON, 0];
    const rule = new RandomEnemySpawnRule(() => samples.shift());
    assert.deepEqual(rule.pickPosition(bounds), { x: -432, y: -112 });
    assert.deepEqual(rule.pickPosition(bounds), { x: 0, y: 112 });
    const position = rule.pickPosition(bounds);
    assert.ok(position.x > 431 && position.x <= bounds.right);
    assert.equal(position.y, bounds.bottom);
});

test('an enemy that exactly fits the floor spawns at its only valid center', () => {
    const rule = new RandomEnemySpawnRule(() => 0.8);
    assert.deepEqual(rule.pickPosition({ left: 5, right: 5, bottom: -2, top: -2 }), { x: 5, y: -2 });
});

test('spawning starts immediately and then waits for each interval', () => {
    const spawner = createSpawner();
    assert.deepEqual(spawner.update(0, 0), [{ x: 0, y: 0 }]);
    assert.deepEqual(spawner.update(0.25, 1), []);
    assert.deepEqual(spawner.update(0.5, 1), []);
    assert.equal(spawner.update(0.25, 1).length, 1);
});

test('spawn counts are independent of update frequency', () => {
    const spawner = createSpawner();
    let count = 0;
    for (let i = 0; i < 20; i++) count += spawner.update(0.25, count).length;
    assert.equal(count, createSpawner().update(5, 0).length);
    assert.equal(count, 6);
});

test('a large time step never creates more than the remaining population slots', () => {
    assert.equal(createSpawner().update(10000, 17).length, 3);
    assert.deepEqual(createSpawner(0).update(10000, 0), []);
});

test('time at capacity does not cause a burst when an enemy is removed', () => {
    const spawner = createSpawner(3);
    assert.equal(spawner.update(100, 0).length, 3);
    assert.deepEqual(spawner.update(100, 3), []);
    assert.deepEqual(spawner.update(0, 0), []);
    assert.equal(spawner.update(1, 0).length, 1);
});

test('a different rule supplies positions without changing spawn timing', () => {
    const spawner = new EnemySpawnModel(bounds, {
        pickPosition: area => ({ x: area.right, y: area.bottom }),
    }, 2, 10);
    assert.deepEqual(spawner.update(0, 0), [{ x: bounds.right, y: bounds.bottom }]);
    assert.deepEqual(spawner.update(1, 1), []);
    assert.deepEqual(spawner.update(1, 1), [{ x: bounds.right, y: bounds.bottom }]);
});

test('caller mutations cannot change the spawner bounds', () => {
    const supplied = { ...bounds };
    const spawner = new EnemySpawnModel(supplied, new RandomEnemySpawnRule(() => 0), 1, 20);
    supplied.left = 1000;
    assert.deepEqual(spawner.update(0, 0), [{ x: bounds.left, y: bounds.bottom }]);
});

test('invalid spawn configuration fails early', () => {
    const rule = new RandomEnemySpawnRule();
    for (const interval of [0, -1, NaN, Infinity]) {
        assert.throws(() => new EnemySpawnModel(bounds, rule, interval, 20), /interval/);
    }
    for (const limit of [-1, 1.5, NaN, Infinity]) {
        assert.throws(() => new EnemySpawnModel(bounds, rule, 1, limit), /limit/);
    }
    for (const invalid of [{ ...bounds, left: 1000 }, { ...bounds, top: NaN },
        { ...bounds, bottom: 1000 }, { ...bounds, right: Infinity }]) {
        assert.throws(() => new EnemySpawnModel(invalid, rule, 1, 20), /bounds/);
    }
});

test('negative or nonfinite delta time does not advance spawning', () => {
    const spawner = createSpawner();
    for (const delta of [-1, NaN, Infinity]) assert.deepEqual(spawner.update(delta, 0), []);
    assert.equal(spawner.update(0, 0).length, 1);
});

test('game scene enables the spawner on the floor and leaves its population limits to the gameplay config', () => {
    const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    const scene = readJson('../assets/scenes/game.scene');
    const floor = scene.find(entry => entry.__type__ === 'cc.Node' && entry._name === 'Floor');
    const meta = readJson('../assets/scripts/enemy/EnemySpawnController.ts.meta');
    const hex = meta.uuid.replaceAll('-', '');
    const type = hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
    const spawner = floor._components.map(ref => scene[ref.__id__]).find(entry => entry.__type__ === type);
    assert.ok(spawner?._enabled);
    assert.equal(scene[spawner.node.__id__], floor);
    assert.equal('intervalSeconds' in spawner || 'maxEnemies' in spawner, false);
});
