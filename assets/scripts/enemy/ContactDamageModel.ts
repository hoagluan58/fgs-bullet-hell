/** Per-attacker cooldown persists across separation and drops missed contact ticks. */
export class ContactDamageModel {
    private readonly damage: number;
    private readonly intervalSeconds: number;
    private remainingSeconds = 0;

    constructor(damage: number, intervalSeconds: number) {
        if (!Number.isSafeInteger(damage) || damage < 0) {
            throw new Error(`Contact damage must be a nonnegative safe integer; received ${damage}.`);
        }
        if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
            throw new Error(`Contact interval must be positive and finite; received ${intervalSeconds}.`);
        }
        this.damage = damage;
        this.intervalSeconds = intervalSeconds;
    }

    update(deltaSeconds: number, touching: boolean): number {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return 0;
        this.remainingSeconds = Math.max(0, this.remainingSeconds - deltaSeconds);
        const toleranceSeconds = Number.EPSILON * Math.max(1, this.intervalSeconds) * 8;
        if (!touching || this.remainingSeconds > toleranceSeconds) return 0;
        this.remainingSeconds = this.intervalSeconds;
        return this.damage;
    }
}
