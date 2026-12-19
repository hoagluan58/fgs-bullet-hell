import type { EnemySpawnRule, SpawnBounds, SpawnPosition } from '../enemy/EnemySpawnRule';
import { ShotTimer } from '../enemy/ShotTimer';

/**
 * When and where power-up pickups appear, without Cocos. One appears after each full interval while the floor has
 * room; while it is full the wait starts over, and a long frame never adds more than one. The placement rule is
 * the enemies' kind, which places any point within the bounds; nothing in it is enemy-specific but its name.
 */
export class PowerUpSpawnModel {
    private readonly bounds: SpawnBounds;
    private readonly rule: EnemySpawnRule;
    private readonly maxOnField: number;
    // ShotTimer's rules are exactly the ones wanted here: a full first wait, one per frame, a restart while blocked.
    private readonly timer: ShotTimer;

    /** bounds are where a pickup's center may go, already inset by its radius. */
    constructor(bounds: SpawnBounds, rule: EnemySpawnRule, intervalSeconds: number, maxOnField: number) {
        if (![bounds.left, bounds.right, bounds.bottom, bounds.top].every(Number.isFinite)
            || bounds.left > bounds.right || bounds.bottom > bounds.top) {
            throw new Error(`Power-up spawn bounds must be finite and ordered: ${JSON.stringify(bounds)}.`);
        }
        if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
            throw new Error(`Power-up spawn interval must be positive and finite; received ${intervalSeconds}.`);
        }
        if (!Number.isSafeInteger(maxOnField) || maxOnField < 0) {
            throw new Error(`Power-up limit must be a nonnegative whole number; received ${maxOnField}.`);
        }
        this.bounds = { ...bounds };
        this.rule = rule;
        this.maxOnField = maxOnField;
        this.timer = new ShotTimer(intervalSeconds);
    }

    /** Returns where a pickup appears this frame, or null. The caller owns the pickups and their current count. */
    update(deltaSeconds: number, onFieldCount: number): SpawnPosition | null {
        if (!this.timer.update(deltaSeconds, onFieldCount < this.maxOnField)) return null;
        return this.rule.pickPosition(this.bounds);
    }
}
