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

// A pick fails only when it lands inside the clearance circle, under a fifth of the floor with the shipped config,
// so needing the farthest-pick fallback after this many is rare (about one in a million picks at worst).
const PLAYER_CLEARANCE_ATTEMPTS = 8;

/**
 * Keeps new enemies at least minDistancePixels (center to center) from the player by asking the inner rule again
 * for each pick that lands too close; the whole pick is redone, so the inner rule's type choice is too. After
 * PLAYER_CLEARANCE_ATTEMPTS picks it settles for the farthest one, so a floor with no clear spot still spawns.
 * playerPosition returns the player's center in the same space as the bounds, or null when there is no player.
 */
export class PlayerClearanceSpawnRule<Position extends SpawnPosition = SpawnPosition> implements EnemySpawnRule<Position> {
    private readonly inner: EnemySpawnRule<Position>;
    private readonly minDistancePixels: number;
    private readonly playerPosition: () => SpawnPosition | null;

    constructor(inner: EnemySpawnRule<Position>, minDistancePixels: number, playerPosition: () => SpawnPosition | null) {
        if (!Number.isFinite(minDistancePixels) || minDistancePixels < 0) {
            throw new Error(`Spawn distance from the player must be finite and nonnegative; received ${minDistancePixels}.`);
        }
        this.inner = inner;
        this.minDistancePixels = minDistancePixels;
        this.playerPosition = playerPosition;
    }

    pickPosition(bounds: SpawnBounds): Position {
        const player = this.playerPosition();
        let best = this.inner.pickPosition(bounds);
        if (!player) return best;
        const distanceTo = (position: Position) => Math.hypot(position.x - player.x, position.y - player.y);
        let bestDistance = distanceTo(best);
        for (let attempt = 1; attempt < PLAYER_CLEARANCE_ATTEMPTS && bestDistance < this.minDistancePixels; attempt++) {
            const candidate = this.inner.pickPosition(bounds);
            const distance = distanceTo(candidate);
            if (distance > bestDistance) {
                best = candidate;
                bestDistance = distance;
            }
        }
        return best;
    }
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
