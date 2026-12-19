import { _decorator, Component } from 'cc';
import { HealthController } from '../combat/HealthController';

const { ccclass, property, requireComponent } = _decorator;

/** Owns enemy lifetime; spawning and future attack behaviors remain separate. */
@ccclass('EnemyController')
@requireComponent(HealthController)
export class EnemyController extends Component {
    @property({ min: 1, step: 1, tooltip: 'Starting and maximum enemy hit points.' })
    maxHealth = 30;

    onLoad(): void {
        const health = this.getComponent(HealthController);
        if (!health) throw new Error('Enemy requires HealthController on its prefab root.');
        health.initialize(this.maxHealth);
        this.node.on(HealthController.DIED, this.onDied, this);
    }

    onDestroy(): void {
        this.node.off(HealthController.DIED, this.onDied, this);
    }

    private onDied(): void {
        this.node.active = false;
        // Destruction is deferred by Cocos; detach now to free the spawn slot immediately.
        this.node.removeFromParent();
        this.node.destroy();
    }
}
