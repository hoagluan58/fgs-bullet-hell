/**
 * Decides when an active trail, such as dash afterimages, leaves a mark: on the first update after it starts,
 * then once per interval. Independent of Cocos.
 */
export class TrailTimer {
    private readonly intervalSeconds: number;
    private active = false;
    private secondsUntilMark = 0;

    constructor(intervalSeconds: number) {
        if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
            throw new Error(`Trail interval must be positive and finite; received ${intervalSeconds}.`);
        }
        this.intervalSeconds = intervalSeconds;
    }

    get isActive(): boolean { return this.active; }

    setActive(active: boolean): void {
        if (active === this.active) return;
        this.active = active;
        this.secondsUntilMark = 0;
    }

    /**
     * Returns true when the trail should leave a mark this frame. A long frame leaves at most one, since
     * overlapping marks would only look like a single brighter one.
     */
    update(deltaSeconds: number): boolean {
        if (!this.active || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) return false;
        this.secondsUntilMark -= deltaSeconds;
        if (this.secondsUntilMark > 0) return false;
        this.secondsUntilMark = this.intervalSeconds;
        return true;
    }
}
