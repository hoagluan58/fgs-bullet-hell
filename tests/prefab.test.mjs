import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const scriptType = path => {
    const hex = readJson(`../assets/scripts/${path}.ts.meta`).uuid.replaceAll('-', '');
    return hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
};
// The editor saves an unmodified prefab instance without a name, so find the node linked to Player.prefab.
const scenePlayer = scene => {
    const playerPrefabUuid = readJson('../assets/prefabs/Player.prefab.meta').uuid;
    return scene.find(entry => entry.__type__ === 'cc.Node'
        && scene[entry._prefab?.__id__]?.asset?.__uuid__ === playerPrefabUuid);
};

for (const [name, scripts, maxHealth] of [
    ['Player', ['player/PlayerController', 'player/PlayerView', 'combat/HealthController', 'combat/CombatBody', 'player/PlayerAutoShoot', 'player/abilities/PlayerDash'], 100],
    ['ChaserEnemy', ['enemy/EnemyController', 'combat/HealthController', 'combat/CombatBody', 'enemy/behaviors/ChaseMovement', 'enemy/behaviors/ContactDamage'], 30],
    ['ShooterEnemy', ['enemy/EnemyController', 'combat/HealthController', 'combat/CombatBody', 'enemy/behaviors/SingleShotAttack'], 30],
]) {
    test(`${name} prefab has its complete actor components and configured health`, () => {
        const prefab = readJson(`../assets/prefabs/${name}.prefab`);
        const root = prefab[prefab[0].data.__id__];
        assert.equal(prefab[0].__type__, 'cc.Prefab');
        assert.equal(root._name, name);
        assert.equal(root._active, true);
        assert.equal(root._parent, null);
        const components = root._components.map(ref => prefab[ref.__id__]);
        for (const type of ['cc.UITransform', ...scripts.map(scriptType)]) {
            assert.equal(components.filter(component => component.__type__ === type && component._enabled).length, 1);
        }
        assert.equal(components.find(component => component.__type__ === scriptType(scripts[0])).maxHealth, maxHealth);
        const info = prefab[root._prefab.__id__];
        assert.equal(prefab[info.root.__id__], root);
        assert.equal(prefab[info.asset.__id__], prefab[0]);
        for (const component of components) {
            assert.equal(prefab[component.node.__id__], root);
            assert.equal(prefab[component.__prefab.__id__].__type__, 'cc.CompPrefabInfo');
        }
    });
}

test('player prefab configures auto-shoot range and interval', () => {
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const autoShoot = prefab.find(entry => entry.__type__ === scriptType('player/PlayerAutoShoot'));
    assert.equal(autoShoot.rangePixels, 300);
    assert.equal(autoShoot.intervalSeconds, 0.5);
});

test('player prefab configures its dash ability and dash opacity', () => {
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const dash = prefab.find(entry => entry.__type__ === scriptType('player/abilities/PlayerDash'));
    const SPACE_KEY_CODE = 32;
    assert.equal(dash.key, SPACE_KEY_CODE);
    assert.equal(dash.speedPixelsPerSecond, 960);
    assert.equal(dash.durationSeconds, 0.15);
    assert.equal(dash.cooldownSeconds, 1);
    assert.equal(prefab.find(entry => entry.__type__ === scriptType('player/PlayerView')).dashOpacity, 128);
});

test('game scene links its player instance and enemy spawner to the actor prefabs', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const player = scenePlayer(scene);
    assert.ok(player);
    const info = scene[player._prefab.__id__];
    assert.equal(info.asset.__uuid__, readJson('../assets/prefabs/Player.prefab.meta').uuid);
    assert.equal(scene[info.root.__id__], player);
    assert.equal(scene[info.instance.__id__].__type__, 'cc.PrefabInstance');
    const sceneRoot = scene.find(entry => entry.__type__ === 'cc.Scene');
    const scenePrefabInfo = scene[sceneRoot._prefab?.__id__];
    assert.ok(scenePrefabInfo?.nestedPrefabInstanceRoots?.some(ref => scene[ref.__id__] === player),
        'Cocos scene loading must expand the linked player prefab before component initialization');
    const prefab = readJson('../assets/prefabs/Player.prefab');
    assert.equal(info.fileId, prefab[prefab[prefab[0].data.__id__]._prefab.__id__].fileId);
    const spawner = scene.find(entry => entry.__type__ === scriptType('enemy/EnemySpawnController'));
    assert.deepEqual(spawner.enemyPrefabs.map(ref => ref.__uuid__),
        ['ChaserEnemy', 'ShooterEnemy'].map(name => readJson(`../assets/prefabs/${name}.prefab.meta`).uuid));
    const combat = scene.find(entry => entry.__type__ === scriptType('combat/CombatController'));
    assert.equal(scene[combat.player.__id__], player);
    assert.equal(combat.bulletPrefab.__uuid__, readJson('../assets/prefabs/Bullet.prefab.meta').uuid);
    assert.equal(scene[combat.node.__id__], scene[spawner.node.__id__]);
});

test('game scene runs a 60-second match on World, wired to the floor combat and the player', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const matches = scene.filter(entry => entry.__type__ === scriptType('match/MatchController'));
    assert.equal(matches.length, 1);
    const [match] = matches;
    const world = scene[match.node.__id__];
    assert.equal(world._name, 'World');
    assert.ok(world._components.some(ref => scene[ref.__id__] === match));
    assert.equal(match._enabled, true);
    assert.equal(match.survivalSeconds, 60);
    assert.equal(scene[match.combat.__id__].__type__, scriptType('combat/CombatController'));
    const player = scenePlayer(scene);
    assert.ok(player);
    assert.equal(scene[match.player.__id__], player);
});

test('chaser prefab retains its red circle on a separate visual child', () => {
    const prefab = readJson('../assets/prefabs/ChaserEnemy.prefab');
    const root = prefab[prefab[0].data.__id__];
    const visual = prefab[root._children[0].__id__];
    assert.equal(visual._name, 'Visual');
    const components = visual._components.map(ref => prefab[ref.__id__]);
    assert.deepEqual(components.find(component => component.__type__ === 'cc.UITransform')._contentSize,
        { __type__: 'cc.Size', width: 32, height: 32 });
    assert.deepEqual(components.find(component => component.__type__ === 'cc.Graphics')._fillColor,
        { __type__: 'cc.Color', r: 220, g: 65, b: 65, a: 255 });
    assert.ok(components.some(component => component.__type__ === scriptType('enemy/EnemyView')));
    assert.ok(!root._components.some(ref => prefab[ref.__id__].__type__ === 'cc.Graphics'));
});

test('shooter has a distinct view and no movement or contact damage component', () => {
    const prefab = readJson('../assets/prefabs/ShooterEnemy.prefab');
    const root = prefab[prefab[0].data.__id__];
    const components = root._components.map(ref => prefab[ref.__id__]);
    for (const script of ['enemy/behaviors/ChaseMovement', 'enemy/behaviors/ContactDamage']) {
        assert.ok(!components.some(component => component.__type__ === scriptType(script)));
    }
    const visual = prefab[root._children[0].__id__];
    assert.ok(visual._components.some(ref => prefab[ref.__id__].__type__ === scriptType('enemy/ShooterView')));
});

test('bullet prefab contains its flight configuration and independent visual child', () => {
    const prefab = readJson('../assets/prefabs/Bullet.prefab');
    const root = prefab[prefab[0].data.__id__];
    const components = root._components.map(ref => prefab[ref.__id__]);
    const flight = components.find(component => component.__type__ === scriptType('projectile/ProjectileController'));
    assert.equal(flight.speedPixelsPerSecond, 240);
    assert.equal(flight.damage, 10);
    assert.equal(flight.lifetimeSeconds, 5);
    assert.equal(components.find(component => component.__type__ === scriptType('combat/CombatBody')).radiusPixels, 4);
    const visual = prefab[root._children[0].__id__];
    assert.ok(visual._components.some(ref => prefab[ref.__id__].__type__ === scriptType('projectile/ProjectileView')));
});
