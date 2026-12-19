export interface DamageResult {
    readonly damageApplied: number;
    /** True only for the hit that changes this actor from alive to dead. */
    readonly died: boolean;
}

/** Owns hit points independently of Cocos, attacks and actor death effects. */
export class HealthModel {
    private readonly maximumHealth: number;
    private remainingHealth: number;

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

    /** Applies nonnegative integer damage, clamped to remaining HP. Dead actors stay dead. */
    takeDamage(amount: number): DamageResult {
        if (!Number.isSafeInteger(amount) || amount < 0) {
            throw new Error(`Damage must be a nonnegative safe integer; received ${amount}.`);
        }
        const damageApplied = Math.min(amount, this.remainingHealth);
        this.remainingHealth -= damageApplied;
        return { damageApplied, died: damageApplied > 0 && this.isDead };
    }
}
