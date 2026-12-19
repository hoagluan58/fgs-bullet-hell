import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchModel } from '../assets/scripts/match/MatchModel.ts';

const SURVIVAL_SECONDS = 60;
const FRAME_SECONDS = 1 / 60;
const FRAMES_TO_SURVIVE = 3600;

test('a new match is running with no outcome', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    assert.equal(match.outcome, null);
});

test('the match survives exactly at its duration and not before', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    assert.equal(match.update(SURVIVAL_SECONDS - 0.001), null);
    assert.equal(match.outcome, null);
    assert.equal(match.update(0.001), 'survived');
    assert.equal(match.outcome, 'survived');
});

test('fractional frames survive on the frame that reaches the duration despite roundoff', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    for (let frame = 1; frame < FRAMES_TO_SURVIVE; frame++) assert.equal(match.update(FRAME_SECONDS), null, `frame ${frame}`);
    assert.equal(match.update(FRAME_SECONDS), 'survived');
});

test('a long frame across the duration ends the match once', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.update(59.9);
    assert.equal(match.update(5), 'survived');
    assert.equal(match.update(5), null);
    assert.equal(match.outcome, 'survived');
});

test('defeat while running ends the match once', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.update(10);
    assert.equal(match.defeat(), 'defeated');
    assert.equal(match.defeat(), null);
    assert.equal(match.outcome, 'defeated');
});

test('defeat after surviving keeps the survived outcome', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.update(SURVIVAL_SECONDS);
    assert.equal(match.defeat(), null);
    assert.equal(match.outcome, 'survived');
});

test('time running out after a defeat keeps the defeated outcome', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.defeat();
    assert.equal(match.update(SURVIVAL_SECONDS), null);
    assert.equal(match.outcome, 'defeated');
});

test('invalid frame times do not advance the clock', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    for (const delta of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1]) {
        assert.equal(match.update(delta), null);
    }
    assert.equal(match.update(SURVIVAL_SECONDS - 0.001), null);
    assert.equal(match.outcome, null);
});

test('invalid durations throw with the offending value', () => {
    for (const seconds of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
        assert.throws(() => new MatchModel(seconds), new RegExp(`received ${seconds}`));
    }
});

test('remaining time starts at the duration and falls as the clock runs', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    assert.equal(match.remainingSeconds, SURVIVAL_SECONDS);
    match.update(15);
    assert.equal(match.remainingSeconds, 45);
});

test('remaining time is zero after surviving, even past the duration', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.update(SURVIVAL_SECONDS + 5);
    assert.equal(match.remainingSeconds, 0);
});

test('remaining time freezes at a defeat', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    match.update(20);
    match.defeat();
    match.update(10);
    assert.equal(match.remainingSeconds, 40);
});

test('invalid frame times leave the remaining time unchanged', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    for (const delta of [Number.NaN, Number.POSITIVE_INFINITY, -1]) match.update(delta);
    assert.equal(match.remainingSeconds, SURVIVAL_SECONDS);
});

test('remaining time is exactly zero when fractional frames survive', () => {
    const match = new MatchModel(SURVIVAL_SECONDS);
    for (let frame = 0; frame < FRAMES_TO_SURVIVE; frame++) match.update(FRAME_SECONDS);
    assert.equal(match.outcome, 'survived');
    assert.equal(match.remainingSeconds, 0);
});
