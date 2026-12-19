import { _decorator, Component } from 'cc';
import { HealthController } from '../combat/HealthController';
import type { CombatContext } from '../combat/CombatContext';
import type { EnemyBehaviorConfigs, EnemyBehaviorKey, EnemyConfig } from '../config/GameplayConfig';

const { ccclass, requireComponent } = _decorator;

/**
 * Owns enemy lifetime; spawning and future attack behaviors remain separate. An enemy node is reused: each life
 * starts with initialize and activation and ends on death, when the enemy is released back to its spawner.
 */
@ccclass('EnemyController')
@requireComponent(HealthController)
export class EnemyController extends Component {
    private unsubscribeDied: (() => void) | null = null;

    private context: CombatContext | null = null;
    private enemyConfig: EnemyConfig | null = null;
    private release: (() => void) | null = null;
    private health: HealthController | null = null;

    /**
     * Supply scene dependencies, this prefab's gameplay config and how to release the enemy when it dies, before
     * each activation. Throws while a life is already set up.
     */
    initialize(context: CombatContext, config: EnemyConfig, release: () => void): void {
        if (this.context) throw new Error('Enemy combat context is already initialized.');
        this.context = context;
        this.enemyConfig = config;
        this.release = release;
    }

    /**
     * One behaviour's section of this enemy's config. Behaviours call it from onLoad or onEnable, which run after
     * initialize. Throws naming the enemy when it was not initialized or its config lacks the section.
     */
    behaviorConfig<Key extends EnemyBehaviorKey>(key: Key, behavior: string): EnemyBehaviorConfigs[Key] {
        if (!this.enemyConfig) throw new Error(`${behavior} on "${this.node.name}" requires EnemyController to be initialized first.`);
        const section: EnemyBehaviorConfigs[Key] | null = this.enemyConfig[key];
        if (!section) {
            throw new Error(`Enemy "${this.enemyConfig.name}" has ${behavior} but enemies.json has no prefabs.${this.enemyConfig.name}.${key}.`);
        }
        return section;
    }

    /** Null before initialization, between lives and once combat is halted. Behaviors must do nothing while it is null. */
    get combatContext(): CombatContext | null { return this.context?.halted ? null : this.context; }
    get isDead(): boolean { return this.health?.isDead ?? true; }

    onLoad(): void {
        const health = this.getComponent(HealthController);
        if (!health) throw new Error('Enemy requires HealthController on its prefab root.');
        this.health = health;
        this.unsubscribeDied = this.health.events.on(HealthController.DIED, () => this.onDied());
    }

    // Each life starts at full health.
    onEnable(): void {
        if (!this.enemyConfig) throw new Error(`Enemy "${this.node.name}" must be initialized with its gameplay config before activation.`);
        this.health?.reset(this.enemyConfig.maxHealth);
    }

    // The life is over, so the next spawn must initialize it again.
    onDisable(): void {
        this.context = null;
        this.enemyConfig = null;
        this.release = null;
    }

    onDestroy(): void {
        this.unsubscribeDied?.();
    }

    // The spawner detaches the enemy at once, which frees its spawn slot immediately.
    private onDied(): void {
        this.release?.();
    }
}
