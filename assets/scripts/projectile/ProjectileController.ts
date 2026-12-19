import { _decorator, Component } from 'cc';
import { CombatBody } from '../combat/CombatBody';
import type { ProjectileContext } from '../combat/CombatContext';
import type { Point } from '../combat/CombatGeometry';
import { ProjectileModel } from './ProjectileModel';

const { ccclass, property, requireComponent } = _decorator;

/** Sent with ProjectileController.FINISHED. Position is floor-local, where the projectile stopped. */
export interface ProjectileFinish {
    readonly position: Point;
    /** True when it stopped on an opponent, false at a wall or the end of its lifetime. */
    readonly hit: boolean;
}

@ccclass('ProjectileController')
@requireComponent(CombatBody)
export class ProjectileController extends Component {
    /** Emitted once on this node with a ProjectileFinish, while it is still in its container, before removal. */
    static readonly FINISHED = 'projectile-finished';

    @property({ min: 0.1 })
    speedPixelsPerSecond = 240;

    @property({ min: 0, step: 1 })
    damage = 10;

    @property({ min: 0.01 })
    lifetimeSeconds = 5;

    private model: ProjectileModel | null = null;
    private context: ProjectileContext | null = null;

    /** The normalized launch direction, or null before initialize. */
    get direction(): Point | null { return this.model?.direction ?? null; }

    /** Configure once before activation. The projectile never retains the shooter's node. */
    initialize(position: Point, direction: Point, context: ProjectileContext): void {
        if (this.model) throw new Error('Projectile is already initialized.');
        const body = this.getComponent(CombatBody);
        if (!body) throw new Error('Projectile requires CombatBody.');
        if (!Number.isSafeInteger(this.damage) || this.damage < 0) {
            throw new Error(`Projectile damage must be a nonnegative safe integer; received ${this.damage}.`);
        }
        this.model = new ProjectileModel(position, direction, this.speedPixelsPerSecond,
            body.radiusPixels, this.lifetimeSeconds, context.bounds);
        this.context = context;
        this.node.setPosition(position.x, position.y, 0);
    }

    lateUpdate(deltaSeconds: number): void {
        // A halted projectile stays where it is and hits nothing.
        if (!this.model || !this.context || this.context.halted) return;
        // Damage the exact candidate the model hit; querying again could return a different list.
        const targets = this.context.getTargets();
        const result = this.model.step(deltaSeconds, targets);
        const position = this.model.position;
        this.node.setPosition(position.x, position.y, this.node.position.z);
        if (result.hitIndex !== null) targets[result.hitIndex].health.takeDamage(this.damage);
        if (result.finished) {
            const finish: ProjectileFinish = { position, hit: result.hitIndex !== null };
            this.node.emit(ProjectileController.FINISHED, finish);
            this.node.active = false;
            this.node.removeFromParent();
            this.node.destroy();
        }
    }
}
