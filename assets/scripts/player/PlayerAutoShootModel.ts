import type { Circle, Point } from '../combat/CombatGeometry';
import type { ShotPattern } from '../combat/shooting/ShotPattern';
import type { TargetSelector } from '../combat/targeting/TargetSelector';
import { ShotTimer } from '../enemy/ShotTimer';

// Frames that add up to the boost's duration leave float roundoff, which must not grant an extra boosted frame.
// Far above that roundoff and far below one frame.
const BOOST_ROUNDOFF_SECONDS = 1e-9;

/** How a collected power-up changes the weapon, and for how long. */
export interface WeaponBoost {
    readonly durationSeconds: number;
    /** The firing interval is divided by this while boosted; at least 1. */
    readonly fireRateMultiplier: number;
    /** Replaces the normal pattern while boosted. */
    readonly pattern: ShotPattern;
}

/**
 * Decides when and where the player fires, independently of Cocos. Selection is re-evaluated
 * every update, so switching between targets keeps the cooldown while losing all targets resets it.
 */
export class PlayerAutoShootModel {
    private readonly rangePixels: number;
    private readonly timer: ShotTimer;
    private readonly selector: TargetSelector;
    private readonly pattern: ShotPattern;
    private readonly boost: WeaponBoost;
    private boostSecondsLeft = 0;

    constructor(rangePixels: number, intervalSeconds: number, selector: TargetSelector, pattern: ShotPattern,
        boost: WeaponBoost) {
        if (!Number.isFinite(rangePixels) || rangePixels <= 0) {
            throw new Error(`Auto-shoot range must be positive and finite; received ${rangePixels}.`);
        }
        if (!Number.isFinite(boost.durationSeconds) || boost.durationSeconds <= 0) {
            throw new Error(`Weapon boost duration must be positive and finite; received ${boost.durationSeconds}.`);
        }
        if (!Number.isFinite(boost.fireRateMultiplier) || boost.fireRateMultiplier < 1) {
            throw new Error(`Weapon boost fire rate multiplier must be finite and at least 1; received ${boost.fireRateMultiplier}.`);
        }
        this.rangePixels = rangePixels;
        this.timer = new ShotTimer(intervalSeconds);
        this.selector = selector;
        this.pattern = pattern;
        this.boost = boost;
    }

    /** Seconds of boost left; 0 when not boosted. */
    get boostRemainingSeconds(): number { return this.boostSecondsLeft; }

    /** Starts the boost, or refreshes it to its full duration; boosts never add up. */
    activateBoost(): void {
        this.boostSecondsLeft = this.boost.durationSeconds;
    }

    /**
     * Returns the launch directions to fire from origin this frame; usually none. Whether the frame is boosted is
     * decided at its start. The boost counts down whether or not a target is in range.
     */
    update(deltaSeconds: number, origin: Point, candidates: readonly Circle[]): readonly Point[] {
        const boosted = this.boostSecondsLeft > 0;
        if (boosted) this.countDownBoost(deltaSeconds);
        const target = this.selector.select(origin, this.rangePixels, candidates);
        // A faster-filling timer keeps its charge when the boost starts or ends; an invalid delta stays invalid.
        const timerSeconds = boosted ? deltaSeconds * this.boost.fireRateMultiplier : deltaSeconds;
        if (!this.timer.update(timerSeconds, target !== null) || !target) return [];
        return (boosted ? this.boost.pattern : this.pattern).directions(origin, target.position);
    }

    /** Restarts the full delay before the next shot and ends any boost. */
    reset(): void {
        // ShotTimer clears its elapsed time whenever it has no target.
        this.timer.update(0, false);
        this.boostSecondsLeft = 0;
    }

    private countDownBoost(deltaSeconds: number): void {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return;
        this.boostSecondsLeft -= deltaSeconds;
        if (this.boostSecondsLeft <= BOOST_ROUNDOFF_SECONDS) this.boostSecondsLeft = 0;
    }
}
