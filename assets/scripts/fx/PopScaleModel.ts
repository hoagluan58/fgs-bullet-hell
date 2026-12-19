// easeOutBack's standard constant: about a 10% overshoot before settling.
const OVERSHOOT = 1.70158;

/**
 * An actor's display scale: it pops in from nothing when it appears, overshooting slightly, and swells to
 * punchScale on each hit, easing back to full size. The two multiply, so a hit during the pop still shows.
 * Independent of Cocos.
 */
export class PopScaleModel {
    private readonly popSeconds: number;
    private readonly punchSeconds: number;
    private readonly punchScale: number;
    private popElapsedSeconds = 0;
    private punchRemainingSeconds = 0;

    constructor(popSeconds: number, punchSeconds: number, punchScale: number) {
        if (![popSeconds, punchSeconds, punchScale].every(value => Number.isFinite(value) && value > 0)) {
            throw new Error(`Pop seconds (${popSeconds}), punch seconds (${punchSeconds}) and punch scale (${punchScale}) must be positive and finite.`);
        }
        this.popSeconds = popSeconds;
        this.punchSeconds = punchSeconds;
        this.punchScale = punchScale;
    }

    /** Exactly 1 once settled, so a resting actor is drawn at its authored size. */
    get scale(): number {
        return this.settled ? 1 : this.popFactor * this.punchFactor;
    }

    get settled(): boolean {
        return this.popElapsedSeconds >= this.popSeconds && this.punchRemainingSeconds <= 0;
    }

    hit(): void {
        this.punchRemainingSeconds = this.punchSeconds;
    }

    /** Negative and non-finite frame times are ignored, like the other models. */
    advance(deltaSeconds: number): void {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
        this.popElapsedSeconds = Math.min(this.popSeconds, this.popElapsedSeconds + deltaSeconds);
        this.punchRemainingSeconds = Math.max(0, this.punchRemainingSeconds - deltaSeconds);
    }

    private get popFactor(): number {
        const t = this.popElapsedSeconds / this.popSeconds - 1;
        return 1 + (OVERSHOOT + 1) * t ** 3 + OVERSHOOT * t ** 2;
    }

    // Starts at the peak and eases out, so the swell reads on the frame of the hit.
    private get punchFactor(): number {
        const remaining = this.punchRemainingSeconds / this.punchSeconds;
        return 1 + (this.punchScale - 1) * remaining ** 2;
    }
}
