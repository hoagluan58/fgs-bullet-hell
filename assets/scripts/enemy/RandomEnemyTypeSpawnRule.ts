import type { EnemySpawnRule, SpawnBounds, SpawnPosition } from './EnemySpawnRule';

export interface EnemySpawnPosition extends SpawnPosition { readonly prefabIndex: number; }
export interface EnemyFootprint { readonly width: number; readonly height: number; }

/** Equal selection, followed by uniform placement using that prefab's centered footprint. */
export class RandomEnemyTypeSpawnRule implements EnemySpawnRule<EnemySpawnPosition> {
    private readonly footprints: readonly EnemyFootprint[];
    private readonly random: () => number;

    constructor(footprints: readonly EnemyFootprint[], random: () => number = Math.random) {
        if (footprints.length === 0 || footprints.some(body => !Number.isFinite(body.width) || body.width <= 0
            || !Number.isFinite(body.height) || body.height <= 0)) {
            throw new Error('Enemy prefab footprints must be a nonempty list of positive finite dimensions.');
        }
        this.footprints = footprints.map(body => ({ ...body }));
        this.random = random;
    }

    pickPosition(bounds: SpawnBounds): EnemySpawnPosition {
        const prefabIndex = Math.floor(this.random() * this.footprints.length);
        const body = this.footprints[prefabIndex];
        if (body.width > bounds.right - bounds.left || body.height > bounds.top - bounds.bottom) {
            throw new Error(`Enemy prefab ${prefabIndex} does not fit the supplied spawn bounds.`);
        }
        return {
            prefabIndex,
            x: bounds.left + body.width / 2 + this.random() * (bounds.right - bounds.left - body.width),
            y: bounds.bottom + body.height / 2 + this.random() * (bounds.top - bounds.bottom - body.height),
        };
    }
}
