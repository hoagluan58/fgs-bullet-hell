import type { EnemySpawnRule, SpawnBounds, SpawnPosition } from './EnemySpawnRule';

/** Owns spawn timing and population limits without depending on Cocos. */
export class EnemySpawnModel<Position extends SpawnPosition = SpawnPosition> {
    private readonly bounds: SpawnBounds;
    private readonly rule: EnemySpawnRule<Position>;
    private readonly intervalSeconds: number;
    private readonly maxEnemies: number;
    private elapsedSeconds: number;

    constructor(bounds: SpawnBounds, rule: EnemySpawnRule<Position>, intervalSeconds: number, maxEnemies: number) {
        if (![bounds.left, bounds.right, bounds.bottom, bounds.top].every(Number.isFinite)
            || bounds.left > bounds.right || bounds.bottom > bounds.top) {
            throw new Error(`Enemy spawn bounds must be finite and ordered: ${JSON.stringify(bounds)}.`);
        }
        if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0
            || !Number.isSafeInteger(maxEnemies) || maxEnemies < 0) {
            throw new Error(`Enemy spawning requires a positive finite interval (${intervalSeconds}) and a nonnegative integer limit (${maxEnemies}).`);
        }
        this.bounds = { ...bounds };
        this.rule = rule;
        this.intervalSeconds = intervalSeconds;
        this.maxEnemies = maxEnemies;
        this.elapsedSeconds = intervalSeconds;
    }

    /** Returns due positions; the caller owns enemy creation and the current live count. */
    update(deltaSeconds: number, enemyCount: number): Position[] {
        if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) return [];
        if (enemyCount >= this.maxEnemies) {
            // Time at capacity must not accumulate a burst when a slot opens.
            this.elapsedSeconds = 0;
            return [];
        }
        this.elapsedSeconds += deltaSeconds;
        const count = Math.min(Math.floor(this.elapsedSeconds / this.intervalSeconds),
            this.maxEnemies - enemyCount);
        this.elapsedSeconds -= count * this.intervalSeconds;
        if (enemyCount + count >= this.maxEnemies) this.elapsedSeconds = 0;
        return Array.from({ length: count }, () => this.rule.pickPosition(this.bounds));
    }
}
