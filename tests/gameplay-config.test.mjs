import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ConfigSection } from '../assets/framework/services/config/ConfigSection.ts';
import { readGameplayConfig } from '../assets/scripts/config/GameplayConfig.ts';

const FILE_NAMES = ['match', 'player', 'enemies'];
/** The shipped files' data, keyed by file name. */
const shipped = () => Object.fromEntries(FILE_NAMES.map(name =>
    [name, JSON.parse(readFileSync(new URL(`../assets/resources/config/${name}.json`, import.meta.url), 'utf8'))]));
const silent = () => {};
const sections = (data, report = silent) => Object.fromEntries(Object.entries(data).map(([name, json]) =>
    [name, new ConfigSection(json, name, report)]));
const read = (data, report) => readGameplayConfig(sections(data, report));

/** Every required value, as a path that starts with its file's name. */
const REQUIRED_PATHS = [
    'match.survivalSeconds', 'match.enemySpawner.intervalSeconds', 'match.enemySpawner.maxEnemies',
    'match.enemySpawner.minPlayerDistancePixels',
    'match.powerUpSpawner.intervalSeconds', 'match.powerUpSpawner.maxOnField', 'match.powerUpSpawner.lifetimeSeconds',
    'match.powerUpSpawner.minPlayerDistancePixels',
    'player.speedPixelsPerSecond', 'player.maxHealth',
    'player.autoShoot.rangePixels', 'player.autoShoot.intervalSeconds',
    'player.autoShoot.projectile.speedPixelsPerSecond', 'player.autoShoot.projectile.damage',
    'player.autoShoot.projectile.lifetimeSeconds',
    'player.autoShoot.boost.durationSeconds', 'player.autoShoot.boost.fireRateMultiplier',
    'player.autoShoot.boost.shotCount', 'player.autoShoot.boost.spacingDegrees',
    'player.dash.speedPixelsPerSecond', 'player.dash.durationSeconds', 'player.dash.cooldownSeconds',
    'enemies.prefabs.ChaserEnemy.maxHealth', 'enemies.prefabs.ChaserEnemy.chase.speedPixelsPerSecond',
    'enemies.prefabs.ChaserEnemy.contactDamage.damage', 'enemies.prefabs.ChaserEnemy.contactDamage.intervalSeconds',
    'enemies.prefabs.ShooterEnemy.maxHealth', 'enemies.prefabs.ShooterEnemy.singleShot.intervalSeconds',
    'enemies.prefabs.ShooterEnemy.singleShot.projectile.speedPixelsPerSecond',
    'enemies.prefabs.ShooterEnemy.singleShot.projectile.damage',
    'enemies.prefabs.ShooterEnemy.singleShot.projectile.lifetimeSeconds',
];

/** The shipped data with the value at path, whose first key is a file name, replaced or (for undefined) removed. */
const withValue = (path, value) => {
    const data = shipped();
    const keys = path.split('.');
    const parent = keys.slice(0, -1).reduce((section, key) => section[key], data);
    if (value === undefined) delete parent[keys.at(-1)];
    else parent[keys.at(-1)] = value;
    return data;
};

test('the shipped files read into the values the game was tuned with', () => {
    const projectile = { speedPixelsPerSecond: 240, damage: 10, lifetimeSeconds: 5 };
    assert.deepEqual(read(shipped()), {
        match: { survivalSeconds: 60 },
        enemySpawner: { intervalSeconds: 1.33, maxEnemies: 15, minPlayerDistancePixels: 150 },
        powerUpSpawner: { intervalSeconds: 10, maxOnField: 1, lifetimeSeconds: 8, minPlayerDistancePixels: 120 },
        player: {
            speedPixelsPerSecond: 240,
            maxHealth: 100,
            autoShoot: {
                rangePixels: 300, intervalSeconds: 0.5, projectile,
                boost: { durationSeconds: 5, fireRateMultiplier: 2, shotCount: 3, spacingDegrees: 15 },
            },
            dash: { speedPixelsPerSecond: 960, durationSeconds: 0.15, cooldownSeconds: 1 },
        },
        enemies: new Map([
            ['ChaserEnemy', {
                name: 'ChaserEnemy', maxHealth: 30, singleShot: null,
                chase: { speedPixelsPerSecond: 100 }, contactDamage: { damage: 10, intervalSeconds: 1 },
            }],
            ['ShooterEnemy', {
                name: 'ShooterEnemy', maxHealth: 30, chase: null, contactDamage: null,
                singleShot: { intervalSeconds: 2, projectile },
            }],
        ]),
    });
});

test('the shipped files read without any report', () => {
    const reports = [];
    read(shipped(), message => reports.push(message));
    assert.deepEqual(reports, []);
});

for (const path of REQUIRED_PATHS) {
    test(`a missing ${path} throws naming its path`, () => {
        assert.throws(() => read(withValue(path, undefined)), { message: `${path} is missing or invalid.` });
    });
}

for (const [path, value] of [
    ['match.survivalSeconds', 0],
    ['match.enemySpawner.maxEnemies', -1],
    ['match.enemySpawner.maxEnemies', 2.5],
    ['match.enemySpawner.minPlayerDistancePixels', -1],
    ['match.powerUpSpawner.intervalSeconds', 0],
    ['match.powerUpSpawner.maxOnField', -1],
    ['match.powerUpSpawner.maxOnField', 1.5],
    ['match.powerUpSpawner.lifetimeSeconds', 0],
    ['match.powerUpSpawner.minPlayerDistancePixels', -1],
    ['player.autoShoot.boost.durationSeconds', 0],
    ['player.autoShoot.boost.fireRateMultiplier', 0.5],
    ['player.autoShoot.boost.shotCount', 0],
    ['player.autoShoot.boost.shotCount', 2.5],
    ['player.autoShoot.boost.spacingDegrees', -1],
    ['player.autoShoot.boost.spacingDegrees', 181],
    ['player.maxHealth', 0],
    ['player.speedPixelsPerSecond', -1],
    ['player.autoShoot.projectile.damage', 1.5],
    ['player.dash.durationSeconds', '0.15'],
    ['enemies.prefabs.ChaserEnemy.contactDamage.damage', -1],
]) {
    test(`an invalid ${path} of ${JSON.stringify(value)} is reported and throws naming its path`, () => {
        const reports = [];
        assert.throws(() => read(withValue(path, value), message => reports.push(message)),
            { message: `${path} is missing or invalid.` });
        assert.equal(reports.length, 1);
        assert.match(reports[0], new RegExp(`^${path.replaceAll('.', '\\.')}: expected `));
    });
}

for (const name of FILE_NAMES) {
    test(`a missing or different version in ${name}.json throws naming the file`, () => {
        assert.throws(() => read(withValue(`${name}.version`, undefined)),
            { message: `${name}.version must be 1; received a missing or invalid value.` });
        assert.throws(() => read(withValue(`${name}.version`, 2)), { message: `${name}.version must be 1; received 2.` });
    });
}

test('an enemy without behaviour sections reads them as null', () => {
    const config = read(withValue('enemies.prefabs', { Dummy: { maxHealth: 5 } }));
    assert.deepEqual(config.enemies.get('Dummy'), { name: 'Dummy', maxHealth: 5, chase: null, contactDamage: null, singleShot: null });
});

test('an enemy behaviour section set to null reads as absent', () => {
    const config = read(withValue('enemies.prefabs.ChaserEnemy.chase', null));
    assert.equal(config.enemies.get('ChaserEnemy').chase, null);
});

test('the result and its sections are frozen', () => {
    const config = read(shipped());
    for (const section of [config, config.match, config.enemySpawner, config.powerUpSpawner, config.player,
        config.player.autoShoot, config.player.autoShoot.projectile, config.player.autoShoot.boost, config.player.dash,
        config.enemies.get('ChaserEnemy'),
        config.enemies.get('ChaserEnemy').chase, config.enemies.get('ShooterEnemy').singleShot]) {
        assert.equal(Object.isFrozen(section), true);
    }
});
