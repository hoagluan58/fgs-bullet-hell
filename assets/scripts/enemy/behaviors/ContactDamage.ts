import { _decorator, Component } from 'cc';
import { CombatBody } from '../../combat/CombatBody';
import { circlesOverlap } from '../../combat/CombatGeometry';
import { EnemyController } from '../EnemyController';
import { ContactDamageModel } from '../ContactDamageModel';

const { ccclass, requireComponent } = _decorator;

@ccclass('ContactDamage')
@requireComponent([EnemyController, CombatBody])
export class ContactDamage extends Component {
    private actor: EnemyController | null = null;
    private body: CombatBody | null = null;
    private model: ContactDamageModel | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        this.body = this.getComponent(CombatBody);
        if (!this.actor || !this.body) throw new Error('ContactDamage requires EnemyController and CombatBody.');
    }

    // Each life starts with its contact cooldown ready.
    onEnable(): void {
        if (!this.actor) return;
        const { damage, intervalSeconds } = this.actor.behaviorConfig('contactDamage', 'ContactDamage');
        this.model = new ContactDamageModel(damage, intervalSeconds);
    }

    lateUpdate(deltaSeconds: number): void {
        const context = this.actor?.combatContext;
        if (!context || this.actor?.isDead || !this.model || !this.body) return;
        // Every actor has completed movement before overlap checks run.
        const target = context.getTarget();
        const touching = target !== null && circlesOverlap(this.node.position, this.body.radiusPixels, target.position, target.radius);
        const damage = this.model.update(deltaSeconds, touching);
        if (target && damage > 0) target.health.takeDamage(damage);
    }
}
