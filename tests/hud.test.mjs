import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Cocos uses extensionless TypeScript imports; resolve them for Node's native TS runner.
registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
        const url = new URL(`${specifier}.ts`, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
} });

const { formatCountdown, formatHealth } = await import('../assets/scripts/ui/hud/HudFormat.ts');
const { HudPresenter } = await import('../assets/scripts/ui/hud/HudPresenter.ts');

test('the countdown rounds up to whole seconds', () => {
    for (const [seconds, text] of [[60, '1:00'], [59.01, '1:00'], [59, '0:59'], [10.5, '0:11'], [0.2, '0:01'], [0, '0:00']]) {
        assert.equal(formatCountdown(seconds), text, `${seconds} s`);
    }
});

test('the countdown shows minutes past the first', () => {
    assert.equal(formatCountdown(90), '1:30');
    assert.equal(formatCountdown(605), '10:05');
});

test('negative and non-finite countdowns read zero', () => {
    for (const seconds of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        assert.equal(formatCountdown(seconds), '0:00', `${seconds}`);
    }
});

test('health reads current over maximum', () => {
    assert.equal(formatHealth(100, 100), '100 / 100');
    assert.equal(formatHealth(0, 100), '0 / 100');
});

function createHud(initial = {}) {
    const state = { currentHealth: 100, maxHealth: 100, remainingSeconds: 60, dashReadiness: 1, ...initial };
    const calls = [];
    const display = {
        showHealth: (fraction, text) => calls.push(['health', fraction, text]),
        showTimeLeft: text => calls.push(['time', text]),
        showDashReadiness: fraction => calls.push(['dash', fraction]),
    };
    return { state, calls, presenter: new HudPresenter(state, display) };
}

test('the first present shows every value', () => {
    const { calls, presenter } = createHud();
    presenter.present();
    assert.deepEqual(calls, [['health', 1, '100 / 100'], ['time', '1:00'], ['dash', 1]]);
});

test('unchanged state draws nothing on later frames', () => {
    const { calls, presenter } = createHud();
    presenter.present();
    calls.length = 0;
    presenter.present();
    assert.deepEqual(calls, []);
});

test('damage redraws only the health bar and its text', () => {
    const { state, calls, presenter } = createHud();
    presenter.present();
    calls.length = 0;
    state.currentHealth = 80;
    presenter.present();
    assert.deepEqual(calls, [['health', 0.8, '80 / 100']]);
});

test('the time label is rewritten once per displayed second, not every frame', () => {
    const { state, calls, presenter } = createHud();
    for (let frame = 0; frame <= 120; frame++) {
        state.remainingSeconds = 60 - frame / 60;
        presenter.present();
    }
    assert.deepEqual(calls.filter(([kind]) => kind === 'time').map(([, text]) => text), ['1:00', '0:59', '0:58']);
});

test('dash readiness is drawn in hundredths and clamped to 0..1', () => {
    const { state, calls, presenter } = createHud({ dashReadiness: 0 });
    presenter.present();
    state.dashReadiness = 0.0004;
    presenter.present();
    state.dashReadiness = 0.5;
    presenter.present();
    state.dashReadiness = 1.2;
    presenter.present();
    assert.deepEqual(calls.filter(([kind]) => kind === 'dash'), [['dash', 0], ['dash', 0.5], ['dash', 1]]);
});

test('a dead player shows an empty bar', () => {
    const { calls, presenter } = createHud({ currentHealth: 0 });
    presenter.present();
    assert.deepEqual(calls[0], ['health', 0, '0 / 100']);
});
