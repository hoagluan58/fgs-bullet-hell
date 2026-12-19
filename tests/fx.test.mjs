import assert from 'node:assert/strict';
import test from 'node:test';
import { easeOutQuad, FadeOutModel } from '../assets/scripts/fx/FadeOutModel.ts';
import { FlashTimer } from '../assets/scripts/fx/FlashTimer.ts';
import { TrailTimer } from '../assets/scripts/fx/TrailTimer.ts';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9,
    `expected ${actual} to be near ${expected}`);

test('a fade starts at zero progress and finishes once its duration has passed', () => {
    const fade = new FadeOutModel(0.4);
    assert.equal(fade.progress, 0);
    assert.equal(fade.finished, false);
    fade.advance(0.1);
    near(fade.progress, 0.25);
    fade.advance(0.3);
    assert.equal(fade.progress, 1);
    assert.equal(fade.finished, true);
});

test('a fade clamps progress at one after a long frame', () => {
    const fade = new FadeOutModel(0.2);
    fade.advance(5);
    assert.equal(fade.progress, 1);
    assert.equal(fade.finished, true);
});

test('a fade ignores negative and non-finite frame times', () => {
    const fade = new FadeOutModel(1);
    for (const deltaSeconds of [-1, Number.NaN, Number.POSITIVE_INFINITY]) fade.advance(deltaSeconds);
    assert.equal(fade.progress, 0);
});

test('a fade rejects a duration that is not positive and finite', () => {
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        assert.throws(() => new FadeOutModel(duration), /positive and finite/);
    }
});

test('ease-out runs from zero to one and moves fastest at the start', () => {
    assert.equal(easeOutQuad(0), 0);
    assert.equal(easeOutQuad(1), 1);
    assert.ok(easeOutQuad(0.25) - easeOutQuad(0) > easeOutQuad(1) - easeOutQuad(0.75));
});

test('a flash stays on for its duration, and a new trigger restarts it', () => {
    const flash = new FlashTimer(0.1);
    assert.equal(flash.isOn, false);
    flash.trigger();
    assert.equal(flash.isOn, true);
    flash.update(0.06);
    flash.trigger();
    flash.update(0.06);
    assert.equal(flash.isOn, true, 'the second trigger must restart the flash');
    flash.update(0.04);
    assert.equal(flash.isOn, false, 'fractional frames that add up to the duration must end it');
});

test('a flash ignores negative and non-finite frame times', () => {
    const flash = new FlashTimer(0.1);
    flash.trigger();
    for (const deltaSeconds of [-1, Number.NaN, Number.POSITIVE_INFINITY]) flash.update(deltaSeconds);
    assert.equal(flash.isOn, true);
});

test('an active trail leaves a mark at once, then one per interval', () => {
    const trail = new TrailTimer(0.03);
    assert.equal(trail.update(0.016), false, 'no mark while inactive');
    trail.setActive(true);
    assert.equal(trail.isActive, true);
    assert.equal(trail.update(0.016), true);
    assert.equal(trail.update(0.016), false);
    assert.equal(trail.update(0.016), true);
    trail.setActive(false);
    assert.equal(trail.update(0.1), false, 'no mark after it stops');
});

test('a long frame leaves at most one trail mark', () => {
    const trail = new TrailTimer(0.03);
    trail.setActive(true);
    assert.equal(trail.update(1), true);
    assert.equal(trail.update(0.001), false);
});

test('a trail started again marks at once', () => {
    const trail = new TrailTimer(0.03);
    trail.setActive(true);
    trail.update(0.016);
    trail.setActive(false);
    trail.setActive(true);
    assert.equal(trail.update(0.001), true);
});

test('a trail ignores negative and non-finite frame times', () => {
    const trail = new TrailTimer(0.03);
    trail.setActive(true);
    for (const deltaSeconds of [-1, Number.NaN]) assert.equal(trail.update(deltaSeconds), false);
});

test('flash and trail timers reject times that are not positive and finite', () => {
    for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        assert.throws(() => new FlashTimer(seconds), /positive and finite/);
        assert.throws(() => new TrailTimer(seconds), /positive and finite/);
    }
});

const { angleDegrees, turnTowardsDegrees } = await import('../assets/scripts/fx/Facing.ts');
const { PopScaleModel } = await import('../assets/scripts/fx/PopScaleModel.ts');

test('a direction faces 0 degrees along +x and turns counterclockwise', () => {
    near(angleDegrees({ x: 1, y: 0 }), 0);
    near(angleDegrees({ x: 0, y: 1 }), 90);
    near(angleDegrees({ x: -1, y: 0 }), 180);
    near(angleDegrees({ x: 0, y: -1 }), -90);
    near(angleDegrees({ x: 1, y: 1 }), 45);
});

test('turning moves at most the step toward the target and never overshoots', () => {
    near(turnTowardsDegrees(0, 90, 30), 30);
    near(turnTowardsDegrees(0, -90, 30), -30);
    near(turnTowardsDegrees(80, 90, 30), 90);
    near(turnTowardsDegrees(10, 10, 0), 10);
    near(turnTowardsDegrees(0, 90, 0), 0);
});

test('turning takes the shorter way across the half turn', () => {
    near(turnTowardsDegrees(170, -170, 5), 175);
    near(turnTowardsDegrees(-170, 170, 30), -190);
    near(turnTowardsDegrees(720, 10, 30), 730, 'a wound-up angle still turns by the shortest arc');
});

test('turning ignores a negative or non-finite step', () => {
    for (const step of [-5, Number.NaN, Number.POSITIVE_INFINITY]) near(turnTowardsDegrees(0, 90, step), 0);
});

const createPop = () => new PopScaleModel(0.2, 0.1, 1.3);

test('an actor pops in from nothing, overshoots, and settles at exactly full size', () => {
    const pop = createPop();
    near(pop.scale, 0);
    assert.equal(pop.settled, false);
    let largest = 0;
    for (let i = 0; i < 20; i++) { pop.advance(0.01); largest = Math.max(largest, pop.scale); }
    assert.ok(largest > 1, 'the pop overshoots before settling');
    assert.equal(pop.scale, 1);
    assert.equal(pop.settled, true);
});

test('a hit swells to the punch scale and eases back to full size', () => {
    const pop = createPop();
    pop.advance(1);
    pop.hit();
    near(pop.scale, 1.3);
    assert.equal(pop.settled, false);
    pop.advance(0.05);
    assert.ok(pop.scale > 1 && pop.scale < 1.3);
    pop.advance(0.05);
    assert.equal(pop.scale, 1);
    assert.equal(pop.settled, true);
});

test('a hit during the pop multiplies the two, and a long frame settles both', () => {
    const pop = createPop();
    pop.advance(0.1);
    const popOnly = pop.scale;
    pop.hit();
    near(pop.scale, popOnly * 1.3);
    pop.advance(5);
    assert.equal(pop.scale, 1);
});

test('pop scale ignores invalid frame times and rejects invalid settings', () => {
    const pop = createPop();
    for (const dt of [-1, Number.NaN, Number.POSITIVE_INFINITY]) pop.advance(dt);
    near(pop.scale, 0);
    for (const [popSeconds, punchSeconds, punchScale] of [[0, 0.1, 1.3], [0.2, -1, 1.3], [0.2, 0.1, 0], [Number.NaN, 0.1, 1.3], [0.2, 0.1, Number.POSITIVE_INFINITY]]) {
        assert.throws(() => new PopScaleModel(popSeconds, punchSeconds, punchScale), /positive and finite/);
    }
});
