import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readJson = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const scriptType = path => {
    const hex = readJson(`../assets/scripts/${path}.ts.meta`).uuid.replaceAll('-', '');
    return hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
};

for (const [name, scripts, maxHealth] of [
    ['Player', ['player/PlayerController', 'player/PlayerView', 'combat/HealthController'], 100],
    ['Enemy', ['enemy/EnemyController', 'enemy/EnemyView', 'combat/HealthController'], 30],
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

test('game scene links its player instance and enemy spawner to the actor prefabs', () => {
    const scene = readJson('../assets/scenes/game.scene');
    const player = scene.find(entry => entry.__type__ === 'cc.Node' && entry._name === 'Player');
    const info = scene[player._prefab.__id__];
    assert.equal(info.asset.__uuid__, readJson('../assets/prefabs/Player.prefab.meta').uuid);
    assert.equal(scene[info.root.__id__], player);
    assert.equal(scene[info.instance.__id__].__type__, 'cc.PrefabInstance');
    const prefab = readJson('../assets/prefabs/Player.prefab');
    assert.equal(info.fileId, prefab[prefab[prefab[0].data.__id__]._prefab.__id__].fileId);
    const spawner = scene.find(entry => entry.__type__ === scriptType('enemy/EnemySpawnController'));
    assert.equal(spawner.enemyPrefab.__uuid__, readJson('../assets/prefabs/Enemy.prefab.meta').uuid);
});

test('enemy prefab retains the 32-pixel red circle appearance', () => {
    const prefab = readJson('../assets/prefabs/Enemy.prefab');
    const root = prefab[prefab[0].data.__id__];
    const components = root._components.map(ref => prefab[ref.__id__]);
    assert.deepEqual(components.find(component => component.__type__ === 'cc.UITransform')._contentSize,
        { __type__: 'cc.Size', width: 32, height: 32 });
    assert.deepEqual(components.find(component => component.__type__ === 'cc.Graphics')._fillColor,
        { __type__: 'cc.Color', r: 220, g: 65, b: 65, a: 255 });
});
