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
