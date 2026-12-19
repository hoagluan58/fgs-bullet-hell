import { _decorator, Component } from 'cc';
import { CombatBody } from '../../combat/CombatBody';
import { EnemyController } from '../EnemyController';
import { ChaseModel } from '../ChaseModel';

const { ccclass, property, requireComponent } = _decorator;

/** The sole position writer on a chasing enemy. Attach separately from attacks. */
@ccclass('ChaseMovement')
@requireComponent([EnemyController, CombatBody])
export class ChaseMovement extends Component {
    @property({ min: 0, tooltip: 'Chase speed in floor-local pixels per second.' })
    speedPixelsPerSecond = 100;

    private actor: EnemyController | null = null;
    private body: CombatBody | null = null;
    private model: ChaseModel | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        this.body = this.getComponent(CombatBody);
        if (!this.actor || !this.body) throw new Error('ChaseMovement requires EnemyController and CombatBody.');
        this.model = new ChaseModel(this.speedPixelsPerSecond);
    }

    update(deltaSeconds: number): void {
        const context = this.actor?.combatContext;
        if (!context || this.actor?.isDead || !this.model || !this.body) return;
        const target = context.getTarget();
        if (!target) return;
        const position = this.model.move(this.node.position, target.position, deltaSeconds, context.bounds, this.body.radiusPixels);
        this.node.setPosition(position.x, position.y, this.node.position.z);
    }
}
