/** Fires once per elapsed interval; long frames never queue a burst. */
export class ShotTimer {
    private readonly intervalSeconds: number;
    private elapsedSeconds = 0;

    constructor(intervalSeconds: number) {
        if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
            throw new Error(`Firing interval must be positive and finite; received ${intervalSeconds}.`);
        }
        this.intervalSeconds = intervalSeconds;
    }

    /** How far the next shot has charged, from 0 just after a shot or a lost target, rising toward 1. */
    get progress(): number { return Math.min(this.elapsedSeconds / this.intervalSeconds, 1); }

    update(deltaSeconds: number, hasTarget: boolean): boolean {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return false;
        if (!hasTarget) {
            this.elapsedSeconds = 0;
            return false;
        }
        this.elapsedSeconds += deltaSeconds;
        // Compensate only for roundoff when several fractional frames reach an interval.
        const toleranceSeconds = Number.EPSILON * Math.max(1, this.intervalSeconds) * 8;
        if (this.elapsedSeconds + toleranceSeconds < this.intervalSeconds) return false;
        const intervals = Math.floor((this.elapsedSeconds + toleranceSeconds) / this.intervalSeconds);
        this.elapsedSeconds = Math.max(0, this.elapsedSeconds - intervals * this.intervalSeconds);
        return true;
    }
}
