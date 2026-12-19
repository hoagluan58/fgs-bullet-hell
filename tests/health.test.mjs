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

const { HealthModel } = await import('../assets/scripts/combat/HealthModel.ts');
const { EffectSources } = await import('../assets/scripts/combat/EffectSources.ts');

test('health starts alive at its configured maximum', () => {
    for (const maxHealth of [1, 30, 100, Number.MAX_SAFE_INTEGER]) {
        const health = new HealthModel(maxHealth);
        assert.equal(health.maxHealth, maxHealth);
        assert.equal(health.currentHealth, maxHealth);
        assert.equal(health.isDead, false);
    }
});

test('damage reduces health and reports the actual damage applied', () => {
    const health = new HealthModel(30);
    assert.deepEqual(health.takeDamage(10), { damageApplied: 10, died: false });
    assert.equal(health.currentHealth, 20);
    assert.equal(health.maxHealth, 30);
    assert.equal(health.isDead, false);
});

test('exact lethal damage reports death once', () => {
    const health = new HealthModel(30);
    assert.deepEqual(health.takeDamage(30), { damageApplied: 30, died: true });
    assert.equal(health.currentHealth, 0);
    assert.equal(health.isDead, true);
    assert.deepEqual(health.takeDamage(30), { damageApplied: 0, died: false });
});

test('overkill clamps health at zero and only applies remaining health as damage', () => {
    const health = new HealthModel(30);
    health.takeDamage(10);
    assert.deepEqual(health.takeDamage(Number.MAX_SAFE_INTEGER), { damageApplied: 20, died: true });
    assert.equal(health.currentHealth, 0);
});

test('zero damage leaves living and dead health unchanged', () => {
    const health = new HealthModel(30);
    assert.deepEqual(health.takeDamage(0), { damageApplied: 0, died: false });
    assert.equal(health.currentHealth, 30);
    health.takeDamage(30);
    assert.deepEqual(health.takeDamage(0), { damageApplied: 0, died: false });
    assert.equal(health.isDead, true);
});

test('health belongs to each actor independently', () => {
    const player = new HealthModel(100);
    const enemy = new HealthModel(30);
    enemy.takeDamage(30);
    assert.equal(player.currentHealth, 100);
    assert.equal(player.isDead, false);
});

test('invalid maximum health fails with the offending value', () => {
    for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
        assert.throws(() => new HealthModel(value), error =>
            error instanceof Error && error.message.includes(String(value)) && /positive safe integer/.test(error.message));
    }
});

test('invalid damage fails without changing living or dead health', () => {
    for (const lethal of [false, true]) {
        const health = new HealthModel(30);
        if (lethal) health.takeDamage(30);
        for (const value of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
            assert.throws(() => health.takeDamage(value), error =>
                error instanceof Error && error.message.includes(String(value)) && /nonnegative safe integer/.test(error.message));
            assert.equal(health.currentHealth, lethal ? 0 : 30);
        }
    }
});

test('invulnerable health ignores valid damage until its source is cleared', () => {
    const health = new HealthModel(30);
    health.setInvulnerable('dash', true);
    assert.equal(health.isInvulnerable, true);
    assert.deepEqual(health.takeDamage(30), { damageApplied: 0, died: false });
    assert.equal(health.currentHealth, 30);
    assert.equal(health.isDead, false);
    health.setInvulnerable('dash', false);
    assert.deepEqual(health.takeDamage(10), { damageApplied: 10, died: false });
    assert.equal(health.currentHealth, 20);
});

test('invulnerability lasts until every source is cleared', () => {
    const health = new HealthModel(30);
    health.setInvulnerable('dash', true);
    health.setInvulnerable('shield', true);
    health.setInvulnerable('dash', false);
    assert.equal(health.takeDamage(10).damageApplied, 0);
    health.setInvulnerable('shield', false);
    assert.equal(health.takeDamage(10).damageApplied, 10);
});

test('invulnerability still rejects invalid damage and cannot revive the dead', () => {
    const health = new HealthModel(30);
    health.setInvulnerable('dash', true);
    assert.throws(() => health.takeDamage(-1), /nonnegative safe integer/);
    health.setInvulnerable('dash', false);
    health.takeDamage(30);
    health.setInvulnerable('dash', true);
    assert.deepEqual(health.takeDamage(10), { damageApplied: 0, died: false });
    assert.equal(health.isDead, true);
});

test('effect sources stay active while any source holds them and ignore repeats', () => {
    const effect = new EffectSources();
    assert.equal(effect.isActive, false);
    effect.set('dash', true);
    effect.set('dash', true);
    effect.set('shield', true);
    effect.set('dash', false);
    assert.equal(effect.isActive, true);
    effect.set('shield', false);
    effect.set('shield', false);
    assert.equal(effect.isActive, false);
});

test('effect sources reject an empty source name', () => {
    assert.throws(() => new EffectSources().set('', true), /must not be empty/);
});
