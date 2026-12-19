import { _decorator, Component, instantiate, isValid, Node, Prefab, UITransform, Vec3 } from 'cc';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { PlayerAutoShoot } from '../player/PlayerAutoShoot';
import { ProjectileController } from '../projectile/ProjectileController';
import { CombatBody } from './CombatBody';
import type { CombatContext, CombatTarget, PlayerCombatContext, ProjectileContext } from './CombatContext';
import type { Bounds, Point } from './CombatGeometry';
import { HealthController } from './HealthController';

const { ccclass, property, requireComponent } = _decorator;

/** Scene composition root: supplies target access and projectile creation to enemy behaviors and the player. */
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
    private enemyProjectiles: ProjectileContext | null = null;
    private disposed = false;
    private isHalted = false;
    private readonly targetWorld = new Vec3();
    private readonly targetLocal = new Vec3();

    // start runs after scene onLoad callbacks have initialized the player's health.
    start(): void {
        this.floor = this.getComponent(UITransform);
        const spawner = this.getComponent(EnemySpawnController);
        this.playerHealth = this.player?.getComponent(HealthController) ?? null;
        this.playerBody = this.player?.getComponent(CombatBody) ?? null;
        const autoShoot = this.player?.getComponent(PlayerAutoShoot) ?? null;
        if (!this.floor || !spawner || !this.playerHealth || !this.playerBody || !autoShoot) {
            throw new Error('Combat requires a floor UITransform, EnemySpawnController and a player with HealthController, CombatBody and PlayerAutoShoot.');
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
        const bounds = this.arenaBounds;
        const isHalted = (): boolean => this.isHalted;
        this.enemyProjectiles = { bounds, get halted() { return isHalted(); }, getTargets: () => {
            const target = this.getTarget();
            // An intangible player is left out so bullets fly through instead of being absorbed.
            // getTarget() still reports the player, so enemies keep chasing and aiming.
            return target && !this.playerBody?.isIntangible ? [target] : [];
        } };
        const playerProjectiles: ProjectileContext = {
            bounds, get halted() { return isHalted(); }, getTargets: () => this.disposed ? [] : spawner.getLivingTargets(),
        };
        const playerContext: PlayerCombatContext = {
            get halted() { return isHalted(); },
            getTargets: playerProjectiles.getTargets,
            fireProjectile: (position, direction) => this.spawnProjectile(position, direction, playerProjectiles),
        };
        spawner.initialize(this);
        autoShoot.initialize(playerContext);
    }

    get bounds(): Bounds {
        if (!this.arenaBounds) throw new Error('Combat must start before its bounds are used.');
        return this.arenaBounds;
    }

    get halted(): boolean { return this.isHalted; }

    /**
     * Stops all combat for good, leaving every node where it is: no spawning, enemy behavior, projectile flight,
     * hits or player shots. Player movement is not combat; whoever halts combat stops it separately. Safe to repeat.
     */
    halt(): void {
        this.isHalted = true;
    }

    getTarget(): CombatTarget | null {
        if (this.disposed || this.isHalted || !this.player || !isValid(this.player, true) || !this.player.activeInHierarchy
            || !this.playerHealth || this.playerHealth.isDead || !this.playerBody || !this.floor) return null;
        const position = this.floor.convertToNodeSpaceAR(this.player.getWorldPosition(this.targetWorld), this.targetLocal);
        return { position: { x: position.x, y: position.y }, radius: this.playerBody.radiusPixels, health: this.playerHealth };
    }

    /** Enemy shots; they can hit only the player. */
    fireProjectile(position: Point, direction: Point): void {
        if (this.enemyProjectiles) this.spawnProjectile(position, direction, this.enemyProjectiles);
    }

    private spawnProjectile(position: Point, direction: Point, targets: ProjectileContext): void {
        if (this.disposed || this.isHalted || !this.projectiles || !this.bulletPrefab) return;
        const bullet = instantiate(this.bulletPrefab);
        bullet.active = false;
        const controller = bullet.getComponent(ProjectileController);
        if (!controller) {
            bullet.destroy();
            throw new Error('Instantiated bullet requires ProjectileController.');
        }
        try {
            controller.initialize(position, direction, targets);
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
