import type { Point } from '../../combat/CombatGeometry';
import { EventService } from '../../../framework/services/event/EventService';
import { ShotSound } from '../../audio/ShotSound';
import { _decorator, Component, Enum, Prefab } from 'cc';
import { directionTo } from '../../combat/CombatGeometry';
import type { PrewarmsSpawns, SpawnPrewarmer } from '../../combat/SpawnPrewarm';
import type { ProjectileConfig } from '../../config/GameplayConfig';
import { ProjectileSpawner } from '../../projectile/ProjectileSpawner';
import { EnemyController } from '../EnemyController';
import { ShotTimer } from '../ShotTimer';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('SingleShotAttack')
@requireComponent(EnemyController)
export class SingleShotAttack extends Component implements PrewarmsSpawns {
    /** Emitted by this component with the shot's unit direction, right after a projectile is fired. */
    static readonly FIRED = 'single-shot-fired';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [SingleShotAttack.FIRED]: Point;
    }>();

    @property({ type: Prefab, tooltip: 'Projectile fired at the player; it can hit only the player.' })
    projectilePrefab: Prefab | null = null;

    @property({ type: Enum(ShotSound), tooltip: 'Sound played when this weapon launches a projectile.' })
    shotSound = ShotSound.LargeLaser;

    private actor: EnemyController | null = null;
    private timer: ShotTimer | null = null;
    private projectile: ProjectileConfig | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        if (!this.actor) throw new Error('SingleShotAttack requires EnemyController.');
        ProjectileSpawner.validatePrefab(this.projectilePrefab, 'SingleShotAttack');
    }

    // Each life starts with an uncharged shot.
    onEnable(): void {
        if (!this.actor) return;
        const config = this.actor.behaviorConfig('singleShot', 'SingleShotAttack');
        this.timer = new ShotTimer(config.intervalSeconds);
        this.projectile = config.projectile;
    }

    prewarmSpawns(prewarmer: SpawnPrewarmer): void {
        if (this.projectilePrefab) prewarmer.projectile(this.projectilePrefab);
    }

    /** How far the next shot has charged, from 0 to 1; 0 before load and while there is no target. */
    get chargeProgress(): number { return this.timer?.progress ?? 0; }

    update(deltaSeconds: number): void {
        const context = this.actor?.combatContext;
        if (!context || this.actor?.isDead || !this.timer || !this.projectilePrefab || !this.projectile) return;
        const target = context.getTarget();
        if (!this.timer.update(deltaSeconds, target !== null) || !target) return;
        const direction = directionTo(this.node.position, target.position);
        if (!direction) return;
        context.fireProjectile(this.projectilePrefab, this.projectile, this.node.position, direction, this.shotSound);
        this.events.emit(SingleShotAttack.FIRED, direction);
    }

    onDestroy(): void {
        this.events.clear();
    }
}
