import { _decorator, Component } from 'cc';
import { HealthController } from '../combat/HealthController';
import type { CombatContext } from '../combat/CombatContext';
import type { EnemyBehaviorConfigs, EnemyBehaviorKey, EnemyConfig } from '../config/GameplayConfig';

const { ccclass, requireComponent } = _decorator;

/** Owns enemy lifetime; spawning and future attack behaviors remain separate. */
@ccclass('EnemyController')
@requireComponent(HealthController)
export class EnemyController extends Component {
    private context: CombatContext | null = null;
    private enemyConfig: EnemyConfig | null = null;
    private health: HealthController | null = null;

    /** Supply scene dependencies and this prefab's gameplay config before activating the instantiated prefab. */
    initialize(context: CombatContext, config: EnemyConfig): void {
        if (this.context) throw new Error('Enemy combat context is already initialized.');
        this.context = context;
        this.enemyConfig = config;
    }

    /**
     * One behaviour's section of this enemy's config. Behaviours call it from onLoad, which runs after initialize.
     * Throws naming the enemy when it was not initialized or its config lacks the section.
     */
    behaviorConfig<Key extends EnemyBehaviorKey>(key: Key, behavior: string): EnemyBehaviorConfigs[Key] {
        if (!this.enemyConfig) throw new Error(`${behavior} on "${this.node.name}" requires EnemyController to be initialized first.`);
        const section: EnemyBehaviorConfigs[Key] | null = this.enemyConfig[key];
        if (!section) {
            throw new Error(`Enemy "${this.enemyConfig.name}" has ${behavior} but enemies.json has no prefabs.${this.enemyConfig.name}.${key}.`);
        }
        return section;
    }

    /** Null before initialization and once combat is halted. Behaviors must do nothing while it is null. */
    get combatContext(): CombatContext | null { return this.context?.halted ? null : this.context; }
    get isDead(): boolean { return this.health?.isDead ?? true; }

    onLoad(): void {
        const health = this.getComponent(HealthController);
        if (!health) throw new Error('Enemy requires HealthController on its prefab root.');
        if (!this.enemyConfig) throw new Error(`Enemy "${this.node.name}" must be initialized with its gameplay config before activation.`);
        health.initialize(this.enemyConfig.maxHealth);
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
