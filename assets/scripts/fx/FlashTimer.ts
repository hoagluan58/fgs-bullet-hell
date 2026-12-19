/** Keeps a flash on for a fixed time after each trigger; a new trigger restarts it. Independent of Cocos. */
export class FlashTimer {
    private readonly durationSeconds: number;
    private readonly toleranceSeconds: number;
    private remainingSeconds = 0;

    constructor(durationSeconds: number) {
        if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
            throw new Error(`Flash duration must be positive and finite; received ${durationSeconds}.`);
        }
        this.durationSeconds = durationSeconds;
        // Absorbs roundoff when fractional frames add up to the duration, as PlayerDashModel does.
        this.toleranceSeconds = Number.EPSILON * Math.max(1, durationSeconds) * 8;
    }

    get isOn(): boolean { return this.remainingSeconds > this.toleranceSeconds; }

    trigger(): void {
        this.remainingSeconds = this.durationSeconds;
    }

    /** Negative and non-finite frame times are ignored, like the other gameplay models. */
    update(deltaSeconds: number): void {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return;
        this.remainingSeconds = Math.max(0, this.remainingSeconds - deltaSeconds);
    }
}
