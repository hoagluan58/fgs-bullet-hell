import assert from 'node:assert/strict';
import test from 'node:test';
import { PlayerDashModel } from '../assets/scripts/player/abilities/PlayerDashModel.ts';
import { PlayerModel } from '../assets/scripts/player/PlayerModel.ts';

const SPEED = 960;
const DURATION = 0.15;
const COOLDOWN = 1;
const DASH_DISTANCE = SPEED * DURATION;
const createDash = () => new PlayerDashModel(SPEED, DURATION, COOLDOWN);
const hold = (horizontal, vertical, dashPressed = false) => ({ horizontal, vertical, dashPressed });
const idle = hold(0, 0);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6,
    `expected ${actual} to be near ${expected}`);

// Steps the dash like the controller: frames return an offset while dashing, null otherwise.
function travel(dash, input, deltaSeconds, frames) {
    let x = 0; let y = 0;
    for (let i = 0; i < frames; i++) {
        const offset = dash.update(i === 0 ? input : { ...input, dashPressed: false }, deltaSeconds);
        if (offset) { x += offset.x; y += offset.y; }
    }
    return { x, y };
}

test('a press while holding a direction dashes speed times duration that way', () => {
    for (const [h, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const dash = createDash();
        const moved = travel(dash, hold(h, v, true), 1 / 60, 20);
        near(moved.x, h * DASH_DISTANCE);
        near(moved.y, v * DASH_DISTANCE);
        assert.equal(dash.isDashing, false);
    }
});

test('diagonal dashes cover the same distance as cardinal dashes', () => {
    const moved = travel(createDash(), hold(-1, 1, true), 1 / 60, 20);
    near(Math.hypot(moved.x, moved.y), DASH_DISTANCE);
    assert.ok(moved.x < 0 && moved.y > 0);
});

test('distance and end time do not depend on frame rate', () => {
    for (const [deltaSeconds, framesToEnd] of [[1 / 60, 9], [1 / 30, 5], [1, 1]]) {
        const dash = createDash();
        const moved = travel(dash, hold(1, 0, true), deltaSeconds, framesToEnd);
        near(moved.x, DASH_DISTANCE);
        assert.equal(dash.isDashing, false, `dash should end after ${framesToEnd} frames of ${deltaSeconds}s`);
    }
});

test('a dash is invulnerable time only while it is in progress', () => {
    const dash = createDash();
    assert.equal(dash.isDashing, false);
    near(dash.update(hold(0, 1, true), 0.1).y, 96);
    assert.equal(dash.isDashing, true);
    near(dash.update(idle, 0.1).y, 48);
    assert.equal(dash.isDashing, false);
});

test('without a held direction the dash uses the last movement direction', () => {
    const dash = createDash();
    dash.update(hold(1, 1), 1 / 60);
    dash.update(idle, 1 / 60);
    const moved = travel(dash, hold(0, 0, true), 0.05, 3);
    near(moved.x, DASH_DISTANCE / Math.SQRT2);
    near(moved.y, DASH_DISTANCE / Math.SQRT2);
});

test('opposite keys count as no direction and keep the previous facing', () => {
    const dash = createDash();
    dash.update(hold(-1, 0), 1 / 60);
    const moved = travel(dash, hold(0, 0, true), 0.15, 1);
    near(moved.x, -DASH_DISTANCE);
});

test('a player who has never moved cannot dash and starts no cooldown', () => {
    const dash = createDash();
    assert.equal(dash.update(hold(0, 0, true), 1 / 60), null);
    assert.equal(dash.isDashing, false);
    assert.notEqual(dash.update(hold(1, 0, true), 1 / 60), null);
});

test('the dash direction stays locked until it ends', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), 0.05);
    const turned = dash.update(hold(0, -1), 0.05);
    near(turned.x, 48);
    assert.equal(turned.y, 0);
});

test('presses during a dash or its cooldown are dropped, not buffered', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), 0.05);
    dash.update(hold(1, 0, true), 0.05);
    dash.update(idle, 0.05);
    assert.equal(dash.isDashing, false);
    assert.equal(dash.update(hold(1, 0, true), 0.5), null);
    assert.equal(dash.update(idle, 0.5), null);
    assert.equal(dash.isDashing, false);
});

test('the next dash is ready exactly one cooldown after the dash ends', () => {
    const dash = createDash();
    travel(dash, hold(1, 0, true), 0.05, 3);
    for (let i = 0; i < 59; i++) assert.equal(dash.update(hold(1, 0, true), 1 / 60), null);
    assert.notEqual(dash.update(hold(1, 0, true), 1 / 60), null);
    assert.equal(dash.isDashing, true);
});

test('time left over from the ending frame counts toward the cooldown', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), 0.65);
    assert.equal(dash.isDashing, false);
    assert.equal(dash.update(hold(1, 0, true), 0.4), null);
    assert.notEqual(dash.update(hold(1, 0, true), 0.1), null);
});

test('a frame that finishes the cooldown dashes for the rest of that frame', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), DURATION);
    const offset = dash.update(hold(1, 0, true), COOLDOWN + 0.05);
    near(offset.x, SPEED * 0.05);
    assert.equal(dash.isDashing, true);
});

test('reset cancels a dash and its cooldown', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), 0.05);
    dash.reset();
    assert.equal(dash.isDashing, false);
    assert.equal(dash.update(idle, 0.05), null);
    assert.notEqual(dash.update(hold(0, 1, true), 0.05), null);
});

test('invalid frame times change nothing', () => {
    const dash = createDash();
    for (const deltaSeconds of [-1, NaN, Infinity]) assert.equal(dash.update(hold(1, 0, true), deltaSeconds), null);
    assert.equal(dash.isDashing, false);
    assert.equal(dash.update(hold(0, 0, true), 0.05), null, 'invalid frames must not record a facing');
    dash.update(hold(1, 0, true), 0.05);
    assert.deepEqual(dash.update(idle, NaN), { x: 0, y: 0 });
    assert.equal(dash.isDashing, true);
});

test('invalid configuration fails with the offending value', () => {
    for (const [args, name] of [[[0, 1, 1], 'speed'], [[1, -1, 1], 'duration'], [[1, 1, NaN], 'cooldown'],
        [[Infinity, 1, 1], 'speed']]) {
        assert.throws(() => new PlayerDashModel(...args), error => error instanceof Error
            && error.message.includes(`Dash ${name}`) && /positive and finite/.test(error.message));
    }
});

test('translate clamps each axis to the bounds and slides along walls', () => {
    const player = new PlayerModel(0, 0, 240, { left: -424, right: 424, bottom: -216, top: 216 });
    player.translate(1000, 50);
    assert.equal(player.x, 424);
    assert.equal(player.y, 50);
    player.translate(-2000, -2000);
    assert.equal(player.x, -424);
    assert.equal(player.y, -216);
});

test('readiness is full before any dash, even before the player has moved', () => {
    assert.equal(createDash().readiness, 1);
});

test('readiness is zero while dashing and refills linearly over the cooldown', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), DURATION / 2);
    assert.equal(dash.readiness, 0);
    dash.update(idle, DURATION / 2);
    near(dash.readiness, 0);
    dash.update(idle, COOLDOWN / 2);
    near(dash.readiness, 0.5);
    dash.update(idle, COOLDOWN / 2);
    assert.equal(dash.readiness, 1);
});

test('fractional frames refill readiness exactly to one when the cooldown ends', () => {
    const dash = createDash();
    travel(dash, hold(1, 0, true), 1 / 60, Math.round((DURATION + COOLDOWN) * 60));
    assert.equal(dash.readiness, 1);
});

test('reset makes readiness full again', () => {
    const dash = createDash();
    dash.update(hold(1, 0, true), 1 / 60);
    dash.reset();
    assert.equal(dash.readiness, 1);
});
