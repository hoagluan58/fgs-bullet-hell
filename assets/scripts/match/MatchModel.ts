export type MatchOutcome = 'survived' | 'defeated';

// Summing thousands of fractional frames drifts by about 2e-12 s per minute at 60 fps, so the clock would end a
// frame late. One microsecond absorbs that drift for matches of hours while staying far below one frame.
const ROUNDOFF_TOLERANCE_SECONDS = 1e-6;

/** Survival match rules without Cocos: the match ends once, when time runs out or the player is defeated. */
export class MatchModel {
    private readonly survivalSeconds: number;
    private elapsedSeconds = 0;
    private result: MatchOutcome | null = null;

    constructor(survivalSeconds: number) {
        if (!Number.isFinite(survivalSeconds) || survivalSeconds <= 0) {
            throw new Error(`Survival time must be positive and finite; received ${survivalSeconds}.`);
        }
        this.survivalSeconds = survivalSeconds;
    }

    /** Null while the match is running. */
    get outcome(): MatchOutcome | null { return this.result; }

    /** Seconds left to survive, never negative. Stops changing once the match ends. */
    get remainingSeconds(): number {
        const remainingSeconds = this.survivalSeconds - this.elapsedSeconds;
        // Matches the end rule in update, so a survived match never reports a roundoff sliver of time left.
        return remainingSeconds > ROUNDOFF_TOLERANCE_SECONDS ? remainingSeconds : 0;
    }

    /** Advances the clock. Returns 'survived' on the call that ends the match, otherwise null. */
    update(deltaSeconds: number): MatchOutcome | null {
        if (this.result || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) return null;
        this.elapsedSeconds += deltaSeconds;
        if (this.elapsedSeconds + ROUNDOFF_TOLERANCE_SECONDS < this.survivalSeconds) return null;
        return this.end('survived');
    }

    /** Ends a running match as defeated. Returns 'defeated' if this call ended it, otherwise null. */
    defeat(): MatchOutcome | null {
        return this.result ? null : this.end('defeated');
    }

    private end(outcome: MatchOutcome): MatchOutcome {
        this.result = outcome;
        return outcome;
    }
}
