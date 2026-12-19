import assert from 'node:assert/strict';
import test from 'node:test';
import { AUDIO_CUES, AudioCuePolicy } from '../assets/scripts/audio/AudioCuePolicy.ts';

test('audio drops all cues before a gesture or while paused', () => {
    for (const state of [{ unlocked: false }, { unlocked: true, paused: true }]) {
        const policy = Object.assign(new AudioCuePolicy(), state);
        for (const cue of AUDIO_CUES) assert.equal(policy.allow(cue, 0), false);
    }
});

test('enemy cue cooldowns are shared and accept their exact interval boundary', () => {
    for (const [cue, interval] of [['enemyHurt', 0.08], ['enemyShot', 0.1], ['enemyDestroyed', 0.1]]) {
        const policy = Object.assign(new AudioCuePolicy(), { unlocked: true });
        assert.equal(policy.allow(cue, 0), true);
        assert.equal(policy.allow(cue, interval / 2), false);
        assert.equal(policy.allow(cue, interval), true);
    }
});

test('critical player feedback and UI cues do not share enemy cooldowns', () => {
    const policy = Object.assign(new AudioCuePolicy(), { unlocked: true });
    for (const cue of ['playerShot', 'dash', 'playerHurt', 'survived', 'defeated', 'confirm']) {
        assert.equal(policy.allow(cue, 0), true);
        assert.equal(policy.allow(cue, 0), true);
    }
});

test('ended matches drop combat sounds but allow result and UI sounds', () => {
    const policy = Object.assign(new AudioCuePolicy(), { unlocked: true, ended: true });
    for (const cue of AUDIO_CUES) assert.equal(policy.allow(cue, 0), ['survived', 'defeated', 'confirm'].includes(cue));
});

test('a dropped cue does not consume its cooldown or replay on unlock', () => {
    const policy = new AudioCuePolicy();
    assert.equal(policy.allow('enemyShot', 0), false);
    policy.unlocked = true;
    assert.equal(policy.allow('enemyShot', 0), true);
});
