import { _decorator, Component } from 'cc';
import { CombatBody } from '../../combat/CombatBody';
import { circlesOverlap } from '../../combat/CombatGeometry';
import { EnemyController } from '../EnemyController';
import { ContactDamageModel } from '../ContactDamageModel';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('ContactDamage')
@requireComponent([EnemyController, CombatBody])
export class ContactDamage extends Component {
    @property({ min: 0, step: 1 })
    damage = 10;

    @property({ min: 0.01, tooltip: 'Minimum seconds between contact hits from this enemy.' })
    intervalSeconds = 1;

    private actor: EnemyController | null = null;
    private body: CombatBody | null = null;
    private model: ContactDamageModel | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        this.body = this.getComponent(CombatBody);
        if (!this.actor || !this.body) throw new Error('ContactDamage requires EnemyController and CombatBody.');
        this.model = new ContactDamageModel(this.damage, this.intervalSeconds);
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
