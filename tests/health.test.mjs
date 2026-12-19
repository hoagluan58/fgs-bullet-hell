import assert from 'node:assert/strict';
import test from 'node:test';
import { HealthModel } from '../assets/scripts/combat/HealthModel.ts';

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
