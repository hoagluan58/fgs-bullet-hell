import { _decorator, Component } from 'cc';
import { HealthController } from '../combat/HealthController';
import type { CombatContext } from '../combat/CombatContext';

const { ccclass, property, requireComponent } = _decorator;

/** Owns enemy lifetime; spawning and future attack behaviors remain separate. */
@ccclass('EnemyController')
@requireComponent(HealthController)
export class EnemyController extends Component {
    @property({ min: 1, step: 1, tooltip: 'Starting and maximum enemy hit points.' })
    maxHealth = 30;

    private context: CombatContext | null = null;
    private health: HealthController | null = null;

    /** Supply scene dependencies before activating the instantiated prefab. */
    initialize(context: CombatContext): void {
        if (this.context) throw new Error('Enemy combat context is already initialized.');
        this.context = context;
    }

    /** Null before initialization and once combat is halted. Behaviors must do nothing while it is null. */
    get combatContext(): CombatContext | null { return this.context?.halted ? null : this.context; }
    get isDead(): boolean { return this.health?.isDead ?? true; }

    onLoad(): void {
        const health = this.getComponent(HealthController);
        if (!health) throw new Error('Enemy requires HealthController on its prefab root.');
        health.initialize(this.maxHealth);
        this.health = health;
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
