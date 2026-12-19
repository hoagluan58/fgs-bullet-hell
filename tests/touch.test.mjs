import assert from 'node:assert/strict';
import test from 'node:test';
import { readStick } from '../assets/scripts/ui/touch/TouchStickModel.ts';

const RADIUS = 64;
const DEAD_ZONE = 16;
const read = (x, y) => readStick(x, y, RADIUS, DEAD_ZONE);
const direction = (x, y) => { const { horizontal, vertical } = read(x, y); return [horizontal, vertical]; };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${actual} to be near ${expected}`);

test('a thumb inside the dead zone, its edge included, points nowhere', () => {
    for (const [x, y] of [[0, 0], [DEAD_ZONE, 0], [0, -DEAD_ZONE], [10, 10]]) {
        assert.deepEqual(direction(x, y), [0, 0], `offset ${x}, ${y}`);
    }
});

test('a thumb past the dead zone points along the nearest of the four axes', () => {
    assert.deepEqual(direction(40, 0), [1, 0]);
    assert.deepEqual(direction(-40, 0), [-1, 0]);
    assert.deepEqual(direction(0, 40), [0, 1]);
    assert.deepEqual(direction(0, -40), [0, -1]);
    assert.deepEqual(direction(40, 10), [1, 0], 'about 14° off the x axis still points right');
});

test('a thumb near a diagonal points diagonally, as two held keys do', () => {
    assert.deepEqual(direction(30, 30), [1, 1]);
    assert.deepEqual(direction(-30, 30), [-1, 1]);
    assert.deepEqual(direction(-30, -30), [-1, -1]);
    assert.deepEqual(direction(30, -30), [1, -1]);
    assert.deepEqual(direction(40, 25), [1, 1], 'about 32° is nearer the diagonal than the axis');
});

test('the knob follows the thumb inside the radius', () => {
    const reading = read(20, -30);
    assert.equal(reading.knobX, 20);
    assert.equal(reading.knobY, -30);
    assert.deepEqual([read(5, 5).knobX, read(5, 5).knobY], [5, 5], 'the knob moves inside the dead zone too');
});

test('the knob stops at the radius in the thumb\'s direction, while the direction still reads', () => {
    const reading = read(300, 400);
    near(reading.knobX, RADIUS * 0.6);
    near(reading.knobY, RADIUS * 0.8);
    assert.deepEqual([reading.horizontal, reading.vertical], [1, 1]);
});

test('a stick without a dead zone points as soon as the thumb moves', () => {
    const reading = readStick(0.5, 0, RADIUS, 0);
    assert.deepEqual([reading.horizontal, reading.vertical], [1, 0]);
    assert.deepEqual([readStick(0, 0, RADIUS, 0).horizontal, readStick(0, 0, RADIUS, 0).vertical], [0, 0]);
});
