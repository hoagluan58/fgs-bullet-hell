import { _decorator, Component } from 'cc';
import { directionTo } from '../../combat/CombatGeometry';
import { EnemyController } from '../EnemyController';
import { ShotTimer } from '../ShotTimer';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('SingleShotAttack')
@requireComponent(EnemyController)
export class SingleShotAttack extends Component {
    @property({ min: 0.01, tooltip: 'Seconds between single shots, including the initial delay.' })
    intervalSeconds = 2;

    private actor: EnemyController | null = null;
    private timer: ShotTimer | null = null;

    onLoad(): void {
        this.actor = this.getComponent(EnemyController);
        if (!this.actor) throw new Error('SingleShotAttack requires EnemyController.');
        this.timer = new ShotTimer(this.intervalSeconds);
    }

    update(deltaSeconds: number): void {
        const context = this.actor?.combatContext;
        if (!context || this.actor?.isDead || !this.timer) return;
        const target = context.getTarget();
        if (!this.timer.update(deltaSeconds, target !== null) || !target) return;
        const direction = directionTo(this.node.position, target.position);
        if (direction) context.fireProjectile(this.node.position, direction);
    }
}
