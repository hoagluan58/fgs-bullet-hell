import type { Circle, Point } from '../combat/CombatGeometry';
import type { ShotPattern } from '../combat/shooting/ShotPattern';
import type { TargetSelector } from '../combat/targeting/TargetSelector';
import { ShotTimer } from '../enemy/ShotTimer';

/**
 * Decides when and where the player fires, independently of Cocos. Selection is re-evaluated
 * every update, so switching between targets keeps the cooldown while losing all targets resets it.
 */
export class PlayerAutoShootModel {
    private readonly rangePixels: number;
    private readonly timer: ShotTimer;
    private readonly selector: TargetSelector;
    private readonly pattern: ShotPattern;

    constructor(rangePixels: number, intervalSeconds: number, selector: TargetSelector, pattern: ShotPattern) {
        if (!Number.isFinite(rangePixels) || rangePixels <= 0) {
            throw new Error(`Auto-shoot range must be positive and finite; received ${rangePixels}.`);
        }
        this.rangePixels = rangePixels;
        this.timer = new ShotTimer(intervalSeconds);
        this.selector = selector;
        this.pattern = pattern;
    }

    /** Returns the launch directions to fire from origin this frame; usually none. */
    update(deltaSeconds: number, origin: Point, candidates: readonly Circle[]): readonly Point[] {
        const target = this.selector.select(origin, this.rangePixels, candidates);
        if (!this.timer.update(deltaSeconds, target !== null) || !target) return [];
        return this.pattern.directions(origin, target.position);
    }

    /** Restarts the full delay before the next shot. */
    reset(): void {
        // ShotTimer clears its elapsed time whenever it has no target.
        this.timer.update(0, false);
    }
}
