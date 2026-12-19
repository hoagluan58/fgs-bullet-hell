import { ShotSound } from '../audio/ShotSound';
import { _decorator, Component, isValid, Node, Prefab, UITransform } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import type { ProjectileConfig } from '../config/GameplayConfig';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { PlayerAutoShoot } from '../player/PlayerAutoShoot';
import type { PickupContext } from '../powerup/PickupContext';
import { PowerUpSpawnController } from '../powerup/PowerUpSpawnController';
import { ProjectileSpawner } from '../projectile/ProjectileSpawner';
import { CombatBody } from './CombatBody';
import type { CombatContext, CombatTarget, PlayerCombatContext, ProjectileContext } from './CombatContext';
import type { Bounds, Point } from './CombatGeometry';
import { HealthController } from './HealthController';
import { prewarmEffect } from '../fx/spawnEffect';
import { prewarmSpawnsOf } from './SpawnPrewarm';
import type { SpawnPrewarmer } from './SpawnPrewarm';

const { ccclass, property, requireComponent } = _decorator;

// Created per projectile prefab before play. A typical fight has fewer in flight; more are instantiated as needed.
const PREWARMED_PROJECTILES_PER_PREFAB = 16;
// Created per effect prefab and parent before play: about one dash's afterimages, or a few overlapping sparks.
const PREWARMED_EFFECTS_PER_PREFAB = 8;
const NO_TARGETS: readonly CombatTarget[] = Object.freeze([]);

/**
 * Scene composition root: supplies target access and projectile creation to enemy behaviors and the player, and
 * the player to power-up pickups. Each attack brings its own projectile prefab; this decides only which opponents
 * a projectile may hit.
 */
@ccclass('CombatController')
@requireComponent([UITransform, EnemySpawnController, PowerUpSpawnController])
export class CombatController extends Component implements CombatContext {
    /** Emitted by this component after a successful launch, with the weapon's selected ShotSound. Prewarming emits nothing. */
    static readonly SHOT_FIRED = 'combat-shot-fired';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [CombatController.SHOT_FIRED]: ShotSound;
    }>();

    @property(Node)
    player: Node | null = null;

    private floor: UITransform | null = null;
    private playerHealth: HealthController | null = null;
    private playerBody: CombatBody | null = null;
    private projectiles: ProjectileSpawner | null = null;
    private arenaBounds: Bounds | null = null;
    private enemyProjectiles: ProjectileContext | null = null;
    private disposed = false;
    private isHalted = false;
    /** The last player snapshot getTarget built, and the one-element list enemy projectiles receive. */
    private playerTarget: CombatTarget | null = null;
    private playerTargets: readonly CombatTarget[] = NO_TARGETS;

    // start runs after scene onLoad callbacks have initialized the player's health.
    start(): void {
        this.floor = this.getComponent(UITransform);
        const spawner = this.getComponent(EnemySpawnController);
        const powerUps = this.getComponent(PowerUpSpawnController);
        this.playerHealth = this.player?.getComponent(HealthController) ?? null;
        this.playerBody = this.player?.getComponent(CombatBody) ?? null;
        const autoShoot = this.player?.getComponent(PlayerAutoShoot) ?? null;
        if (!this.floor || !spawner || !powerUps || !this.playerHealth || !this.playerBody || !autoShoot) {
            throw new Error('Combat requires a floor UITransform, EnemySpawnController, PowerUpSpawnController and a player with HealthController, CombatBody and PlayerAutoShoot.');
        }
        if (this.player?.parent !== this.node) {
            throw new Error(`Combat requires the player "${this.player?.name}" to be a direct child of the floor "${this.node.name}", so its position is floor-local.`);
        }
        this.arenaBounds = {
            left: -this.floor.width * this.floor.anchorX,
            right: this.floor.width * (1 - this.floor.anchorX),
            bottom: -this.floor.height * this.floor.anchorY,
            top: this.floor.height * (1 - this.floor.anchorY),
        };
        const container = new Node('Projectiles');
        container.layer = this.node.layer;
        container.parent = this.node;
        const projectiles = new ProjectileSpawner(container);
        this.projectiles = projectiles;
        const bounds = this.arenaBounds;
        const isHalted = (): boolean => this.isHalted;
        this.enemyProjectiles = { bounds, get halted() { return isHalted(); }, getTargets: () => {
            const target = this.getTarget();
            // An intangible player is left out so bullets fly through instead of being absorbed.
            // getTarget() still reports the player, so enemies keep chasing and aiming.
            return target && !this.playerBody?.isIntangible ? this.playerTargets : NO_TARGETS;
        } };
        const playerProjectiles: ProjectileContext = {
            bounds, get halted() { return isHalted(); }, getTargets: () => this.disposed ? [] : spawner.getLivingTargets(),
        };
        const playerContext: PlayerCombatContext = {
            get halted() { return isHalted(); },
            getTargets: playerProjectiles.getTargets,
            fireProjectile: (prefab, projectile, position, direction, shotSound = ShotSound.SmallLaser) =>
                this.spawnProjectile(prefab, projectile, position, direction, playerProjectiles, shotSound),
        };
        // Pickups see the player as enemies do: getTarget() is null once it is dead or combat has halted or ended.
        const pickupContext: PickupContext = {
            get halted() { return isHalted(); },
            getPlayer: () => this.getTarget(),
            collect: () => autoShoot.activateBoost(),
        };
        spawner.initialize(this);
        autoShoot.initialize(playerContext);
        powerUps.initialize(pickupContext);
        this.prewarm(spawner, projectiles);
        powerUps.prewarm();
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
        // The player is a direct child of the floor, checked at start, so its local position is floor-local.
        const { position } = this.player;
        return this.playerSnapshot(position.x, position.y, this.playerBody.radiusPixels, this.playerHealth);
    }

    /** Enemy shots; they can hit only the player. */
    fireProjectile(prefab: Prefab, projectile: ProjectileConfig, position: Point, direction: Point, shotSound = ShotSound.LargeLaser): void {
        if (this.enemyProjectiles) this.spawnProjectile(prefab, projectile, position, direction, this.enemyProjectiles, shotSound);
    }

    private spawnProjectile(
        prefab: Prefab, projectile: ProjectileConfig, position: Point, direction: Point, targets: ProjectileContext,
        shotSound: ShotSound,
    ): void {
        if (this.disposed || this.isHalted || !this.projectiles) return;
        this.projectiles.spawn(prefab, projectile, position, direction, targets);
        this.events.emit(CombatController.SHOT_FIRED, shotSound);
    }

    /**
     * Every enemy behavior and enemy bullet asks for the player each frame, so one frozen snapshot is shared until
     * the player moves or changes. A per-frame cache would not do: enemies may update before the player has moved.
     * Exact float comparison is intended, as it only tests whether the copy still equals the live values.
     */
    private playerSnapshot(x: number, y: number, radius: number, health: HealthController): CombatTarget {
        const cached = this.playerTarget;
        if (cached && cached.position.x === x && cached.position.y === y && cached.radius === radius && cached.health === health) {
            return cached;
        }
        const snapshot: CombatTarget = Object.freeze({ position: Object.freeze({ x, y }), radius, health });
        this.playerTarget = snapshot;
        this.playerTargets = Object.freeze([snapshot]);
        return snapshot;
    }

    // Creates the enemies, projectiles and effects of the coming fight now, while nothing is moving yet.
    private prewarm(spawner: EnemySpawnController, projectiles: ProjectileSpawner): void {
        const prewarmer: SpawnPrewarmer = {
            projectile: prefab => projectiles.prewarm(prefab, PREWARMED_PROJECTILES_PER_PREFAB, prewarmer),
            effect: (prefab, parent) => prewarmEffect(prefab, parent, PREWARMED_EFFECTS_PER_PREFAB),
        };
        spawner.prewarm(prewarmer);
        if (this.player) prewarmSpawnsOf(this.player, prewarmer, this.node);
    }

    onDestroy(): void {
        this.events.clear();
        this.disposed = true;
        this.projectiles?.dispose();
    }
}
