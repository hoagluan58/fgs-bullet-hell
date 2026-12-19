import { _decorator, Component, instantiate, isValid, Node, Prefab, UITransform, Vec3 } from 'cc';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { ProjectileController } from '../projectile/ProjectileController';
import { CombatBody } from './CombatBody';
import type { CombatContext, CombatTarget } from './CombatContext';
import type { Bounds, Point } from './CombatGeometry';
import { HealthController } from './HealthController';

const { ccclass, property, requireComponent } = _decorator;

/** Scene composition root: supplies target access and projectile creation to enemy behaviors. */
@ccclass('CombatController')
@requireComponent([UITransform, EnemySpawnController])
export class CombatController extends Component implements CombatContext {
    @property(Node)
    player: Node | null = null;

    @property(Prefab)
    bulletPrefab: Prefab | null = null;

    private floor: UITransform | null = null;
    private playerHealth: HealthController | null = null;
    private playerBody: CombatBody | null = null;
    private projectiles: Node | null = null;
    private arenaBounds: Bounds | null = null;
    private disposed = false;
    private readonly targetWorld = new Vec3();
    private readonly targetLocal = new Vec3();

    // start runs after scene onLoad callbacks have initialized the player's health.
    start(): void {
        this.floor = this.getComponent(UITransform);
        const spawner = this.getComponent(EnemySpawnController);
        this.playerHealth = this.player?.getComponent(HealthController) ?? null;
        this.playerBody = this.player?.getComponent(CombatBody) ?? null;
        if (!this.floor || !spawner || !this.playerHealth || !this.playerBody) {
            throw new Error('Combat requires a floor UITransform, EnemySpawnController and a player with HealthController and CombatBody.');
        }
        if (!this.bulletPrefab?.data.getComponent(ProjectileController) || !this.bulletPrefab.data.getComponent(CombatBody)) {
            throw new Error('Combat requires a bullet prefab with ProjectileController and CombatBody on its root.');
        }
        this.arenaBounds = {
            left: -this.floor.width * this.floor.anchorX,
            right: this.floor.width * (1 - this.floor.anchorX),
            bottom: -this.floor.height * this.floor.anchorY,
            top: this.floor.height * (1 - this.floor.anchorY),
        };
        this.projectiles = new Node('Projectiles');
        this.projectiles.layer = this.node.layer;
        this.projectiles.parent = this.node;
        spawner.initialize(this);
    }

    get bounds(): Bounds {
        if (!this.arenaBounds) throw new Error('Combat must start before its bounds are used.');
        return this.arenaBounds;
    }

    getTarget(): CombatTarget | null {
        if (this.disposed || !this.player || !isValid(this.player, true) || !this.player.activeInHierarchy
            || !this.playerHealth || this.playerHealth.isDead || !this.playerBody || !this.floor) return null;
        const position = this.floor.convertToNodeSpaceAR(this.player.getWorldPosition(this.targetWorld), this.targetLocal);
        return { position: { x: position.x, y: position.y }, radius: this.playerBody.radiusPixels, health: this.playerHealth };
    }

    fireProjectile(position: Point, direction: Point): void {
        if (this.disposed || !this.projectiles || !this.bulletPrefab) return;
        const bullet = instantiate(this.bulletPrefab);
        bullet.active = false;
        const controller = bullet.getComponent(ProjectileController);
        if (!controller) {
            bullet.destroy();
            throw new Error('Instantiated bullet requires ProjectileController.');
        }
        try {
            controller.initialize(position, direction, this);
            bullet.parent = this.projectiles;
            bullet.active = true;
        } catch (error) {
            bullet.destroy();
            throw error;
        }
    }

    onDestroy(): void {
        this.disposed = true;
        this.projectiles?.destroy();
    }
}
