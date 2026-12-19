import { _decorator, Component } from 'cc';
import { CombatBody } from '../../combat/CombatBody';
import { EnemyController } from '../EnemyController';
import { ChaseModel } from '../ChaseModel';

const { ccclass, requireComponent } = _decorator;

// The chaser stops where its circle touches the target's, which ContactDamage counts as contact. Stopping this
// far inside that point keeps roundoff in the stop position from leaving it a hair out of reach.
const CONTACT_ROUNDOFF_PIXELS = 0.01;

/** The sole position writer on a chasing enemy. Attach separately from attacks. */
@ccclass('ChaseMovement')
@requireComponent([EnemyController, CombatBody])
export class ChaseMovement extends Component {
    private actor: EnemyController | null = null;
    private body: CombatBody | null = null;
    private model: ChaseModel | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        this.body = this.getComponent(CombatBody);
        if (!this.actor || !this.body) throw new Error('ChaseMovement requires EnemyController and CombatBody.');
        this.model = new ChaseModel(this.actor.behaviorConfig('chase', 'ChaseMovement').speedPixelsPerSecond);
    }

    update(deltaSeconds: number): void {
        const context = this.actor?.combatContext;
        if (!context || this.actor?.isDead || !this.model || !this.body) return;
        const target = context.getTarget();
        if (!target) return;
        const stopDistance = this.body.radiusPixels + target.radius - CONTACT_ROUNDOFF_PIXELS;
        const position = this.model.move(this.node.position, target.position, deltaSeconds, context.bounds,
            this.body.radiusPixels, stopDistance);
        this.node.setPosition(position.x, position.y, this.node.position.z);
    }
}
