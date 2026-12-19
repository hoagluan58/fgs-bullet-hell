import { EffectSources } from './EffectSources';

export interface DamageResult {
    readonly damageApplied: number;
    /** True only for the hit that changes this actor from alive to dead. */
    readonly died: boolean;
}

/** Owns hit points independently of Cocos, attacks and actor death effects. */
export class HealthModel {
    private readonly maximumHealth: number;
    private remainingHealth: number;
    private readonly invulnerability = new EffectSources();

    constructor(maxHealth: number) {
        if (!Number.isSafeInteger(maxHealth) || maxHealth <= 0) {
            throw new Error(`Maximum health must be a positive safe integer; received ${maxHealth}.`);
        }
        this.maximumHealth = maxHealth;
        this.remainingHealth = maxHealth;
    }

    get maxHealth(): number { return this.maximumHealth; }
    get currentHealth(): number { return this.remainingHealth; }
    get isDead(): boolean { return this.remainingHealth === 0; }
    get isInvulnerable(): boolean { return this.invulnerability.isActive; }

    /** Turns one named source of invulnerability on or off. Valid damage applies nothing while any source is on. */
    setInvulnerable(source: string, active: boolean): void { this.invulnerability.set(source, active); }

    /** Applies nonnegative integer damage, clamped to remaining HP. Dead actors stay dead. */
    takeDamage(amount: number): DamageResult {
        if (!Number.isSafeInteger(amount) || amount < 0) {
            throw new Error(`Damage must be a nonnegative safe integer; received ${amount}.`);
        }
        const damageApplied = this.isInvulnerable ? 0 : Math.min(amount, this.remainingHealth);
        this.remainingHealth -= damageApplied;
        return { damageApplied, died: damageApplied > 0 && this.isDead };
    }
}
