import { instantiate, Node, Prefab } from 'cc';
import { CombatBody } from '../combat/CombatBody';
import type { ProjectileContext } from '../combat/CombatContext';
import type { Point } from '../combat/CombatGeometry';
import type { ProjectileConfig } from '../config/GameplayConfig';
import { ProjectileController } from './ProjectileController';

/**
 * The one place projectiles are created, all in one container whose local space is floor-local pixels.
 * Each attack chooses its own projectile prefab; this only instantiates and launches it.
 */
export class ProjectileSpawner {
    private readonly container: Node;

    constructor(container: Node) {
        this.container = container;
    }

    /** Throws unless prefab can be launched: ProjectileController and CombatBody on its root. Call where it is configured. */
    static validatePrefab(prefab: Prefab | null, owner: string): void {
        if (!prefab?.data.getComponent(ProjectileController) || !prefab.data.getComponent(CombatBody)) {
            throw new Error(`${owner} requires a projectile prefab with ProjectileController and CombatBody on its root.`);
        }
    }

    /** Instantiates prefab, launches it with config from position along direction and adds it to the container. */
    spawn(prefab: Prefab, config: ProjectileConfig, position: Point, direction: Point, context: ProjectileContext): void {
        const projectile = instantiate(prefab);
        projectile.active = false;
        const controller = projectile.getComponent(ProjectileController);
        if (!controller) {
            projectile.destroy();
            throw new Error(`Projectile prefab "${prefab.name}" requires ProjectileController on its root.`);
        }
        try {
            controller.initialize(position, direction, context, config);
            projectile.parent = this.container;
            projectile.active = true;
        } catch (error) {
            projectile.destroy();
            throw error;
        }
    }

    /** Destroys the container and every projectile and effect in it. */
    dispose(): void {
        this.container.destroy();
    }
}
