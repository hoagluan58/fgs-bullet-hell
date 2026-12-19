import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PlayerModel } from '../assets/scripts/player/PlayerModel.ts';

const bounds = { left: -424, right: 424, bottom: -216, top: 216 };
const createPlayer = () => new PlayerModel(0, 0, 240, bounds);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6,
    `expected ${actual} to be near ${expected}`);

test('movement supports all four directions in pixels per second', () => {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const player = createPlayer();
        player.move(x, y, 0.5);
        near(player.x, x * 120);
        near(player.y, y * 120);
    }
});

test('diagonals travel at the same speed as cardinal directions', () => {
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const player = createPlayer();
        player.move(x, y, 0.5);
        near(Math.hypot(player.x, player.y), 120);
        assert.equal(Math.sign(player.x), x);
        assert.equal(Math.sign(player.y), y);
    }
});

test('movement is independent of frame rate', () => {
    const player = createPlayer();
    const other = createPlayer();
    player.move(1, 1, 0.5);
    for (let i = 0; i < 30; i++) other.move(1, 1, 1 / 60);
    near(player.x, other.x);
    near(player.y, other.y);
});

test('idle and nonpositive time leave position unchanged', () => {
    const player = createPlayer();
    player.move(0, 0, 1);
    player.move(1, 1, 0);
    player.move(1, 1, -1);
    assert.equal(player.x, 0);
    assert.equal(player.y, 0);
});

test('large steps cannot cross any wall and movement can leave the wall', () => {
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const player = createPlayer();
        player.move(x, y, 100);
        assert.equal(player.x, x > 0 ? bounds.right : bounds.left);
        assert.equal(player.y, y > 0 ? bounds.top : bounds.bottom);
        player.move(-x, -y, 0.1);
        assert.ok(player.x > bounds.left && player.x < bounds.right);
        assert.ok(player.y > bounds.bottom && player.y < bounds.top);
    }
});

test('player slides along a wall while holding a diagonal', () => {
    const player = new PlayerModel(bounds.right, 0, 240, bounds);
    player.move(1, 1, 0.5);
    assert.equal(player.x, bounds.right);
    near(player.y, 120 / Math.SQRT2);
});

test('spawn is clamped and caller changes cannot alter player bounds', () => {
    const suppliedBounds = { ...bounds };
    const player = new PlayerModel(1000, -1000, 240, suppliedBounds);
    suppliedBounds.right = 1000;
    player.move(1, 0, 1);
    assert.equal(player.x, bounds.right);
    assert.equal(player.y, bounds.bottom);
});

test('game scene wires a visible player and movement controller to the floor', () => {
    const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    const scene = readJson('../assets/scenes/game.scene');
    // The editor saves an unmodified prefab instance without a name, so find the node linked to Player.prefab.
    const playerPrefabUuid = readJson('../assets/prefabs/Player.prefab.meta').uuid;
    const player = scene.find(entry => entry.__type__ === 'cc.Node'
        && scene[entry._prefab?.__id__]?.asset?.__uuid__ === playerPrefabUuid);
    assert.ok(player);
    const floor = scene[player._parent.__id__];
    assert.equal(floor._name, 'Floor');
    assert.ok(floor._children.some(ref => scene[ref.__id__] === player));
    // A linked scene instance gets its actor components from the prefab asset.
    const prefab = readJson('../assets/prefabs/Player.prefab');
    const root = prefab[prefab[0].data.__id__];
    assert.ok(root._active);
    const components = root._components.map(ref => prefab[ref.__id__]);
    const sprite = components.find(entry => entry.__type__ === 'cc.Sprite');
    assert.equal(sprite._spriteFrame.__uuid__,
        readJson('../assets/textures/gameplay/player/Player.png.meta').subMetas.f9941.uuid);
    const size = components.find(entry => entry.__type__ === 'cc.UITransform')._contentSize;
    assert.deepEqual(size, { __type__: 'cc.Size', width: 48, height: 48 });
    const compressUuid = (uuid) => {
        const hex = uuid.replaceAll('-', '');
        return hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
    };
    for (const name of ['PlayerView', 'PlayerController']) {
        const meta = readJson(`../assets/scripts/player/${name}.ts.meta`);
        assert.ok(components.some(entry => entry.__type__ === compressUuid(meta.uuid) && entry._enabled));
    }
});
