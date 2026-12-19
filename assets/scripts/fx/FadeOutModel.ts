/** How far a one-shot visual effect has played, from 0 at spawn to 1 at its end. Independent of Cocos. */
export class FadeOutModel {
    private readonly durationSeconds: number;
    private elapsedSeconds = 0;

    constructor(durationSeconds: number) {
        if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
            throw new Error(`Effect duration must be positive and finite; received ${durationSeconds}.`);
        }
        this.durationSeconds = durationSeconds;
    }

    /** 0 at spawn, rising to 1 once the duration has passed; never above 1. */
    get progress(): number { return Math.min(this.elapsedSeconds / this.durationSeconds, 1); }

    get finished(): boolean { return this.elapsedSeconds >= this.durationSeconds; }

    /** Negative and non-finite frame times are ignored, like the other gameplay models. */
    advance(deltaSeconds: number): void {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
        this.elapsedSeconds += deltaSeconds;
    }
}

/** Maps progress 0…1 to 0…1, moving fastest at the start, so bursts expand quickly and then settle. */
export function easeOutQuad(progress: number): number {
    return 1 - (1 - progress) ** 2;
}
