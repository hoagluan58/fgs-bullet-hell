import { _decorator, Component } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import { CombatBody } from '../combat/CombatBody';
import type { ProjectileContext } from '../combat/CombatContext';
import type { Point } from '../combat/CombatGeometry';
import type { ProjectileConfig } from '../config/GameplayConfig';
import { ProjectileModel } from './ProjectileModel';

const { ccclass, requireComponent } = _decorator;

/** Sent with ProjectileController.FINISHED. Position is floor-local, where the projectile stopped. */
export interface ProjectileFinish {
    readonly position: Point;
    /** True when it stopped on an opponent, false at a wall or the end of its lifetime. */
    readonly hit: boolean;
}

@ccclass('ProjectileController')
@requireComponent(CombatBody)
export class ProjectileController extends Component {
    /** Emitted once per flight with a ProjectileFinish, while it is still in its container, before release. */
    static readonly FINISHED = 'projectile-finished';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [ProjectileController.FINISHED]: ProjectileFinish;
    }>();

    private damage = 0;
    private model: ProjectileModel | null = null;
    private context: ProjectileContext | null = null;
    private release: (() => void) | null = null;

    /** The normalized launch direction, or null outside a flight. */
    get direction(): Point | null { return this.model?.direction ?? null; }

    /**
     * Configure each flight before activation, with the firing attack's projectile values from the gameplay config
     * and how to remove the projectile when it stops; release must detach it at once. A projectile node is reused, so
     * this may be called again once the previous flight has finished. The projectile never retains the shooter's node.
     */
    initialize(position: Point, direction: Point, context: ProjectileContext, config: ProjectileConfig, release: () => void): void {
        if (this.model) throw new Error('Projectile is already initialized.');
        const body = this.getComponent(CombatBody);
        if (!body) throw new Error('Projectile requires CombatBody.');
        this.model = new ProjectileModel(position, direction, config.speedPixelsPerSecond,
            body.radiusPixels, config.lifetimeSeconds, context.bounds);
        this.damage = config.damage;
        this.context = context;
        this.release = release;
        this.node.setPosition(position.x, position.y, 0);
    }

    lateUpdate(deltaSeconds: number): void {
        // A halted projectile stays where it is and hits nothing.
        const { model } = this;
        if (!model || !this.context || this.context.halted) return;
        // Damage the exact candidate the model hit; querying again could return a different list.
        const targets = this.context.getTargets();
        const result = model.step(deltaSeconds, targets);
        this.node.setPosition(model.x, model.y, this.node.position.z);
        if (result.hitIndex !== null) targets[result.hitIndex].health.takeDamage(this.damage);
        if (result.finished) {
            // Copied once per flight, for listeners that keep it; per-frame movement above reads coordinates instead.
            const finish: ProjectileFinish = { position: model.position, hit: result.hitIndex !== null };
            this.events.emit(ProjectileController.FINISHED, finish);
            const release = this.release;
            this.model = null;
            this.context = null;
            this.release = null;
            release?.();
        }
    }

    onDestroy(): void {
        this.events.clear();
    }
}
