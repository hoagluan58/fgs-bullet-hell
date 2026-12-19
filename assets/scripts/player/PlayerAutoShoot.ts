import { _decorator, Component, Prefab } from 'cc';
import type { PlayerCombatContext } from '../combat/CombatContext';
import { HealthController } from '../combat/HealthController';
import { SingleShotPattern } from '../combat/shooting/SingleShotPattern';
import { NearestEnemySelector } from '../combat/targeting/NearestEnemySelector';
import { ProjectileSpawner } from '../projectile/ProjectileSpawner';
import { PlayerAutoShootModel } from './PlayerAutoShootModel';

const { ccclass, property, requireComponent } = _decorator;

/** Fires at living enemies in range. Movement and input stay in PlayerController. */
@ccclass('PlayerAutoShoot')
@requireComponent(HealthController)
export class PlayerAutoShoot extends Component {
    @property({ min: 1, tooltip: 'Maximum center-to-center distance, in floor-local pixels, to acquire a target.' })
    rangePixels = 300;

    @property({ min: 0.01, tooltip: 'Seconds between shots, including the delay before the first shot.' })
    intervalSeconds = 0.5;

    @property({ type: Prefab, tooltip: 'Projectile fired at each target; it can hit only enemies.' })
    projectilePrefab: Prefab | null = null;

    private model: PlayerAutoShootModel | null = null;
    private health: HealthController | null = null;
    private context: PlayerCombatContext | null = null;

    /** Supply scene dependencies once, after the player's health is initialized. */
    initialize(context: PlayerCombatContext): void {
        if (this.context) throw new Error('Player auto-shoot combat context is already initialized.');
        this.context = context;
    }

    onLoad(): void {
        this.health = this.getComponent(HealthController);
        if (!this.health) throw new Error('PlayerAutoShoot requires HealthController.');
        ProjectileSpawner.validatePrefab(this.projectilePrefab, 'PlayerAutoShoot');
        this.model = new PlayerAutoShootModel(this.rangePixels, this.intervalSeconds,
            new NearestEnemySelector(), new SingleShotPattern());
    }

    onDisable(): void { this.model?.reset(); }

    // Runs after movement updates so aiming uses this frame's positions.
    lateUpdate(deltaSeconds: number): void {
        if (!this.model || !this.context || this.context.halted || !this.health || this.health.isDead || !this.projectilePrefab) return;
        // The player is a direct child of the floor, so its local position is floor-local.
        const origin = { x: this.node.position.x, y: this.node.position.y };
        for (const direction of this.model.update(deltaSeconds, origin, this.context.getTargets())) {
            this.context.fireProjectile(this.projectilePrefab, origin, direction);
        }
    }
}
