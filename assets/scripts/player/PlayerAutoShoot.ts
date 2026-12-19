import { ShotSound } from '../audio/ShotSound';
import { _decorator, Component, Enum, Prefab } from 'cc';
import type { PlayerCombatContext } from '../combat/CombatContext';
import { HealthController } from '../combat/HealthController';
import type { PrewarmsSpawns, SpawnPrewarmer } from '../combat/SpawnPrewarm';
import { SingleShotPattern } from '../combat/shooting/SingleShotPattern';
import { SpreadShotPattern } from '../combat/shooting/SpreadShotPattern';
import { alreadyConfigured, notConfigured } from '../config/GameplayConfig';
import type { AutoShootConfig } from '../config/GameplayConfig';
import { NearestEnemySelector } from '../combat/targeting/NearestEnemySelector';
import { ProjectileSpawner } from '../projectile/ProjectileSpawner';
import { PlayerAutoShootModel } from './PlayerAutoShootModel';

const { ccclass, property, requireComponent } = _decorator;

/** Fires at living enemies in range. Movement and input stay in PlayerController. */
@ccclass('PlayerAutoShoot')
@requireComponent(HealthController)
export class PlayerAutoShoot extends Component implements PrewarmsSpawns {
    @property({ type: Prefab, tooltip: 'Projectile fired at each target; it can hit only enemies.' })
    projectilePrefab: Prefab | null = null;

    @property({ type: Enum(ShotSound), tooltip: 'Sound played when this weapon launches a projectile.' })
    shotSound = ShotSound.SmallLaser;

    private config: AutoShootConfig | null = null;
    private model: PlayerAutoShootModel | null = null;
    private health: HealthController | null = null;
    private context: PlayerCombatContext | null = null;

    /** Supply scene dependencies once, after the player's health is initialized. */
    initialize(context: PlayerCombatContext): void {
        if (this.context) throw new Error('Player auto-shoot combat context is already initialized.');
        this.context = context;
    }

    /** Called once by GameplayConfigSource, before this component loads. */
    configure(config: AutoShootConfig): void {
        if (this.config) throw alreadyConfigured('PlayerAutoShoot', this.node.name);
        this.config = config;
    }

    onLoad(): void {
        if (!this.config) throw notConfigured('PlayerAutoShoot', this.node.name);
        this.health = this.getComponent(HealthController);
        if (!this.health) throw new Error('PlayerAutoShoot requires HealthController.');
        ProjectileSpawner.validatePrefab(this.projectilePrefab, 'PlayerAutoShoot');
        const { boost } = this.config;
        this.model = new PlayerAutoShootModel(this.config.rangePixels, this.config.intervalSeconds,
            new NearestEnemySelector(), new SingleShotPattern(), {
                durationSeconds: boost.durationSeconds,
                fireRateMultiplier: boost.fireRateMultiplier,
                pattern: new SpreadShotPattern(boost.shotCount, boost.spacingDegrees),
            });
    }

    onDisable(): void { this.model?.reset(); }

    /** Seconds of weapon boost left; 0 when not boosted or before load. */
    get boostRemainingSeconds(): number { return this.model?.boostRemainingSeconds ?? 0; }

    /**
     * Starts the power-up's weapon boost, or refreshes it to its full duration. Ignored once the player is dead or
     * combat has halted. Throws before load, when there is no weapon to boost.
     */
    activateBoost(): void {
        if (!this.model || !this.health) throw new Error(`PlayerAutoShoot on "${this.node.name}" must load before it is boosted.`);
        if (this.health.isDead || this.context?.halted) return;
        this.model.activateBoost();
    }

    prewarmSpawns(prewarmer: SpawnPrewarmer): void {
        if (this.projectilePrefab) prewarmer.projectile(this.projectilePrefab);
    }

    // Runs after movement updates so aiming uses this frame's positions.
    lateUpdate(deltaSeconds: number): void {
        if (!this.model || !this.config || !this.context || this.context.halted || !this.health || this.health.isDead
            || !this.projectilePrefab) return;
        // The player is a direct child of the floor, so its local position is floor-local.
        const origin = { x: this.node.position.x, y: this.node.position.y };
        for (const direction of this.model.update(deltaSeconds, origin, this.context.getTargets())) {
            this.context.fireProjectile(this.projectilePrefab, this.config.projectile, origin, direction, this.shotSound);
        }
    }
}
