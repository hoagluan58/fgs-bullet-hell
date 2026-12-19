import assert from 'node:assert/strict';
import test from 'node:test';
import { ConfigSection } from '../assets/framework/services/config/ConfigSection.ts';

const recorder = () => {
    const reports = [];
    return { reports, report: (message, ...details) => reports.push({ message, details }) };
};

test('missing and null values read as undefined without a report', () => {
    const { reports, report } = recorder();
    const config = new ConfigSection({ empty: null }, 'game', report);
    assert.equal(config.number('absent'), undefined);
    assert.equal(config.number('empty'), undefined);
    assert.equal(config.integer('empty'), undefined);
    assert.deepEqual(reports, []);
});

test('a number inside its inclusive range is returned', () => {
    const config = new ConfigSection({ low: 1, high: 5 }, 'game');
    assert.equal(config.number('low', { min: 1, max: 5 }), 1);
    assert.equal(config.number('high', { min: 1, max: 5 }), 5);
});

test('an out-of-range, nonfinite or non-number value is reported with its path and value', () => {
    const { reports, report } = recorder();
    const config = new ConfigSection({ small: 0, text: '3', nan: Number.NaN }, 'game', report);
    assert.equal(config.number('small', { min: 1 }), undefined);
    assert.equal(config.number('text'), undefined);
    assert.equal(config.number('nan'), undefined);
    assert.deepEqual(reports.map(entry => entry.message), [
        'game.small: expected a finite number from 1 to Infinity.',
        'game.text: expected a finite number from -Infinity to Infinity.',
        'game.nan: expected a finite number from -Infinity to Infinity.',
    ]);
    assert.deepEqual(reports.map(entry => entry.details), [[0], ['3'], [Number.NaN]]);
});

test('integer accepts whole numbers in range and rejects fractions, unsafe integers and out-of-range values', () => {
    const { reports, report } = recorder();
    const config = new ConfigSection({ whole: 3, fraction: 1.5, huge: 2 ** 53, negative: -1 }, 'game', report);
    assert.equal(config.integer('whole', { min: 0 }), 3);
    assert.equal(config.integer('fraction'), undefined);
    assert.equal(config.integer('huge'), undefined);
    assert.equal(config.integer('negative', { min: 0 }), undefined);
    assert.equal(reports.length, 3);
    assert.match(reports[0].message, /^game\.fraction: expected a whole number/);
});

test('a nested section reports its full path', () => {
    const { reports, report } = recorder();
    const config = new ConfigSection({ player: { dash: { speed: -1 } } }, 'game', report);
    const dash = config.section('player').section('dash');
    assert.equal(dash.path, 'game.player.dash');
    assert.equal(dash.number('speed', { min: 0 }), undefined);
    assert.equal(reports[0].message, 'game.player.dash.speed: expected a finite number from 0 to Infinity.');
});

test('a root that is not an object reads as empty and is reported once', () => {
    for (const data of [[], 'text', 4]) {
        const { reports, report } = recorder();
        const config = new ConfigSection(data, 'game', report);
        assert.equal(config.number('any'), undefined);
        assert.deepEqual(config.keys(), []);
        assert.deepEqual(reports.map(entry => entry.message), ['game: expected an object.']);
    }
});

test('a missing or null section reads as empty without a report', () => {
    const { reports, report } = recorder();
    const config = new ConfigSection({ empty: null }, 'game', report);
    assert.deepEqual(config.section('absent').keys(), []);
    assert.deepEqual(config.section('empty').keys(), []);
    assert.deepEqual(reports, []);
});

test('has reports present values and not missing or null ones', () => {
    const config = new ConfigSection({ zero: 0, empty: null, object: {} }, 'game');
    assert.equal(config.has('zero'), true);
    assert.equal(config.has('object'), true);
    assert.equal(config.has('empty'), false);
    assert.equal(config.has('absent'), false);
});

test('keys lists own keys in stored order and never inherited ones', () => {
    const config = new ConfigSection({ b: 1, a: 2 }, 'game');
    assert.deepEqual(config.keys(), ['b', 'a']);
    assert.equal(config.has('constructor'), false);
    assert.equal(config.has('toString'), false);
});
