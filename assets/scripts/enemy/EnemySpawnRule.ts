export interface SpawnBounds {
    readonly left: number;
    readonly right: number;
    readonly bottom: number;
    readonly top: number;
}

export interface SpawnPosition {
    readonly x: number;
    readonly y: number;
}

/** Selects an enemy center within the supplied parent-local pixel bounds. */
export interface EnemySpawnRule<Position extends SpawnPosition = SpawnPosition> {
    pickPosition(bounds: SpawnBounds): Position;
}

/** Uniform placement across the floor. Random must return a value in [0, 1). */
export class RandomEnemySpawnRule implements EnemySpawnRule {
    private readonly random: () => number;

    constructor(random: () => number = Math.random) {
        this.random = random;
    }

    pickPosition(bounds: SpawnBounds): SpawnPosition {
        return {
            x: bounds.left + this.random() * (bounds.right - bounds.left),
            y: bounds.bottom + this.random() * (bounds.top - bounds.bottom),
        };
    }
}
