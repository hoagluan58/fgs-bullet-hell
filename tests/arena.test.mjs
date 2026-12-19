import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const scene = readJson('../assets/scenes/game.scene');
const children = (node) => node._children.map((ref) => scene[ref.__id__]);
const component = (node, type) => node._components
    .map((ref) => scene[ref.__id__]).find((entry) => entry.__type__ === type);
const world = scene.find((entry) => entry.__type__ === 'cc.Node' && entry._name === 'World');
const arena = children(world).find((node) => node._name === 'Arena');

test('game scene contains the floor followed by exactly four arena walls', () => {
    assert.ok(arena, 'World must contain Arena');
    assert.deepEqual(children(arena).map((node) => node._name), [
        'Floor', 'WallTop', 'WallBottom', 'WallLeft', 'WallRight',
    ]);
});

test('walls enclose the floor without gaps and fit inside the design view', () => {
    assert.ok(arena);
    const [floor, ...walls] = children(arena);
    const { width, height } = component(floor, 'cc.UITransform')._contentSize;
    assert.ok(width > height, 'play area must be landscape rectangular');
    assert.deepEqual(floor._lpos, { __type__: 'cc.Vec3', x: 0, y: 0, z: 0 });
    const bounds = walls.map((wall) => {
        const size = component(wall, 'cc.UITransform')._contentSize;
        const angle = wall._euler.z * Math.PI / 180;
        const halfWidth = (Math.abs(Math.cos(angle)) * size.width
            + Math.abs(Math.sin(angle)) * size.height) / 2;
        const halfHeight = (Math.abs(Math.sin(angle)) * size.width
            + Math.abs(Math.cos(angle)) * size.height) / 2;
        const box = {
            left: wall._lpos.x - halfWidth, right: wall._lpos.x + halfWidth,
            bottom: wall._lpos.y - halfHeight, top: wall._lpos.y + halfHeight,
        };
        assert.ok(box.left >= -480 && box.right <= 480);
        assert.ok(box.bottom >= -270 && box.top <= 270);
        return box;
    });
    const [top, bottom, left, right] = bounds;
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6,
        `expected ${actual} to be near ${expected}`);
    near(top.bottom, height / 2);
    near(bottom.top, -height / 2);
    near(left.right, -width / 2);
    near(right.left, width / 2);
    for (const side of [left, right]) {
        near(side.top, top.bottom);
        near(side.bottom, bottom.top);
        assert.ok(top.left <= side.left && top.right >= side.right);
        assert.ok(bottom.left <= side.left && bottom.right >= side.right);
    }
});

// Boundaries are arithmetic (movement clamps, projectiles test the floor bounds), so the build ships no 2D physics.
test('walls are only drawn: no physics collider, and the 2D physics module is left out of the build', () => {
    assert.ok(arena);
    for (const wall of children(arena).slice(1)) {
        assert.ok(!wall._components.some((ref) => /Collider|RigidBody/.test(scene[ref.__id__].__type__)), wall._name);
    }
    const { modules } = readJson('../settings/v2/packages/engine.json');
    assert.equal(modules.cache['physics-2d']._value, false);
    assert.deepEqual(modules.includeModules.filter((name) => name.startsWith('physics')), []);
});

test('arena uses the existing floor and wall sprite frames with preserved texture detail', () => {
    assert.ok(arena);
    const [floor, ...walls] = children(arena);
    const floorMeta = readJson('../assets/textures/gameplay/arena/Floor.png.meta');
    const wallMeta = readJson('../assets/textures/gameplay/arena/Wall.png.meta');
    const floorSprite = component(floor, 'cc.Sprite');
    assert.equal(floorSprite._spriteFrame.__uuid__, floorMeta.subMetas.f9941.uuid);
    assert.equal(floorSprite._type, 2, 'floor must tile');
    for (const wall of walls) {
        const sprite = component(wall, 'cc.Sprite');
        assert.equal(sprite._spriteFrame.__uuid__, wallMeta.subMetas.f9941.uuid);
        assert.equal(sprite._type, 1, 'wall must preserve its end caps with slicing');
        assert.equal(sprite._sizeMode, 0, 'wall must retain its custom dimensions');
    }
    for (const edge of ['borderTop', 'borderBottom', 'borderLeft', 'borderRight']) {
        assert.ok(wallMeta.subMetas.f9941.userData[edge] > 0);
    }
});
