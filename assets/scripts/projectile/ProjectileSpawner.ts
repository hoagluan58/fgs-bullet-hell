import { isValid, Node, Prefab } from 'cc';
import { PoolService } from '../../framework/services/pool/PoolService';
import { CombatBody } from '../combat/CombatBody';
import type { ProjectileContext } from '../combat/CombatContext';
import { prewarmSpawnsOf } from '../combat/SpawnPrewarm';
import type { SpawnPrewarmer } from '../combat/SpawnPrewarm';
import type { Point } from '../combat/CombatGeometry';
import type { ProjectileConfig } from '../config/GameplayConfig';
import { ProjectileController } from './ProjectileController';

// Idle projectiles kept per prefab for reuse; a burst beyond this is destroyed as it finishes.
const MAX_IDLE_PROJECTILES_PER_PREFAB = 64;

/**
 * The one place projectiles are created, all in one container whose local space is floor-local pixels.
 * Each attack chooses its own projectile prefab; this reuses finished projectiles of that prefab and launches them.
 */
export class ProjectileSpawner {
    private readonly container: Node;
    private readonly pools = new Map<Prefab, PoolService>();

    constructor(container: Node) {
        this.container = container;
    }

    /** Throws unless prefab can be launched: ProjectileController and CombatBody on its root. Call where it is configured. */
    static validatePrefab(prefab: Prefab | null, owner: string): void {
        if (!prefab?.data.getComponent(ProjectileController) || !prefab.data.getComponent(CombatBody)) {
            throw new Error(`${owner} requires a projectile prefab with ProjectileController and CombatBody on its root.`);
        }
    }

    /** Takes a finished projectile of prefab, or instantiates one, launches it with config from position along direction and adds it to the container. */
    spawn(prefab: Prefab, config: ProjectileConfig, position: Point, direction: Point, context: ProjectileContext): void {
        const pool = this.poolFor(prefab);
        pool.spawn(this.container, projectile => {
            const controller = projectile.getComponent(ProjectileController);
            if (!controller) throw new Error(`Projectile prefab "${prefab.name}" requires ProjectileController on its root.`);
            controller.initialize(position, direction, context, config, () => pool.recycle(projectile));
        });
    }

    /** Creates up to count idle projectiles of prefab, then has the prefab prewarm the effects it plays in the container. */
    prewarm(prefab: Prefab, count: number, prewarmer: SpawnPrewarmer): void {
        this.poolFor(prefab).prewarm(count);
        prewarmSpawnsOf(prefab.data, prewarmer, this.container);
    }

    /** Destroys every projectile, flying or idle, the container and every effect in it. */
    dispose(): void {
        for (const pool of this.pools.values()) pool.dispose();
        this.pools.clear();
        // A scene unload destroys the container before its owner's teardown; destroying it again only logs a warning.
        if (isValid(this.container, true)) this.container.destroy();
    }

    private poolFor(prefab: Prefab): PoolService {
        let pool = this.pools.get(prefab);
        if (!pool) {
            pool = new PoolService(prefab, { maxIdle: MAX_IDLE_PROJECTILES_PER_PREFAB });
            this.pools.set(prefab, pool);
        }
        return pool;
    }
}
