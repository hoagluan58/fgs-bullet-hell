import { _decorator, Component, director, isValid, Node, Prefab, UITransform } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import { PoolService } from '../../framework/services/pool/PoolService';
import { EnemySpawnModel } from './EnemySpawnModel';
import { EnemyController } from './EnemyController';
import { CombatBody } from '../combat/CombatBody';
import { HealthController } from '../combat/HealthController';
import type { CombatContext, CombatTarget } from '../combat/CombatContext';
import { prewarmSpawnsOf } from '../combat/SpawnPrewarm';
import type { SpawnPrewarmer } from '../combat/SpawnPrewarm';
import { alreadyConfigured, notConfigured } from '../config/GameplayConfig';
import type { EnemyConfig, EnemySpawnerConfig } from '../config/GameplayConfig';
import { PlayerClearanceSpawnRule } from './EnemySpawnRule';
import { RandomEnemyTypeSpawnRule } from './RandomEnemyTypeSpawnRule';
import type { EnemySpawnPosition } from './RandomEnemyTypeSpawnRule';

const { ccclass, property, requireComponent } = _decorator;

const NO_FRAME = -1;

@ccclass('EnemySpawnController')
@requireComponent(UITransform)
export class EnemySpawnController extends Component {
    /** Emitted by this component with the enemy node after each successful activation, including pooled reuse. */
    static readonly SPAWNED = 'enemy-spawned';

    /** Typed events local to this component. Subscriptions survive pooled reuse; unsubscribe on teardown. */
    readonly events = new EventService<{
        [EnemySpawnController.SPAWNED]: Node;
    }>();

    @property([Prefab])
    enemyPrefabs: Prefab[] = [];

    private config: EnemySpawnerConfig | null = null;
    private enemyConfigs: ReadonlyMap<string, EnemyConfig> | null = null;
    /** Each enemy prefab's config, in enemyPrefabs order. */
    private prefabConfigs: readonly EnemyConfig[] = [];
    /** One pool per enemy prefab, in enemyPrefabs order. */
    private pools: readonly PoolService[] = [];
    private model: EnemySpawnModel<EnemySpawnPosition> | null = null;
    private enemies: Node | null = null;
    private context: CombatContext | null = null;
    private livingTargets: readonly CombatTarget[] = [];
    /** The frame livingTargets was collected on; NO_FRAME when it must be collected again. */
    private livingTargetsFrame = NO_FRAME;

    initialize(context: CombatContext): void {
        if (this.context) throw new Error('Enemy spawner combat context is already initialized.');
        this.context = context;
    }

    /** Called once by GameplayConfigSource, before this component loads. Enemy configs are keyed by prefab name. */
    configure(config: EnemySpawnerConfig, enemies: ReadonlyMap<string, EnemyConfig>): void {
        if (this.config) throw alreadyConfigured('EnemySpawnController', this.node.name);
        this.config = config;
        this.enemyConfigs = enemies;
    }

    onLoad(): void {
        const enemyConfigs = this.enemyConfigs;
        if (!this.config || !enemyConfigs) throw notConfigured('EnemySpawnController', this.node.name);
        const floor = this.getComponent(UITransform);
        if (!floor || this.enemyPrefabs.length === 0) throw new Error('Enemy spawner requires a floor UITransform and enemy prefabs.');
        const footprints = this.enemyPrefabs.map(prefab => {
            const body = prefab?.data.getComponent(UITransform);
            const hitBody = prefab?.data.getComponent(CombatBody);
            if (!body || !hitBody || !prefab.data.getComponent(EnemyController) || !prefab.data.getComponent(HealthController)) {
                throw new Error('Each enemy prefab root requires UITransform, CombatBody, EnemyController and HealthController.');
            }
            if (!Number.isFinite(hitBody.radiusPixels) || hitBody.radiusPixels <= 0) {
                throw new Error(`Enemy prefab "${prefab.name}" requires a positive finite combat radius; received ${hitBody.radiusPixels}.`);
            }
            if (Math.abs(body.anchorX - 0.5) > 1e-6 || Math.abs(body.anchorY - 0.5) > 1e-6) {
                throw new Error(`Enemy prefab "${prefab.name}" requires a centered root anchor.`);
            }
            const width = Math.max(body.width, hitBody.radiusPixels * 2);
            const height = Math.max(body.height, hitBody.radiusPixels * 2);
            if (width > floor.width || height > floor.height) throw new Error(`Enemy prefab "${prefab.name}" does not fit the floor.`);
            return { width, height };
        });
        // After the checks above, so every prefab here is present.
        this.prefabConfigs = this.enemyPrefabs.map(prefab => {
            const config = enemyConfigs.get(prefab.name);
            if (!config) {
                throw new Error(`Enemy prefab "${prefab.name}" has no entry under prefabs in enemies.json; it has: ${Array.from(enemyConfigs.keys()).join(', ') || 'none'}.`);
            }
            return config;
        });
        this.model = new EnemySpawnModel({
            left: -floor.width * floor.anchorX,
            right: floor.width * (1 - floor.anchorX),
            bottom: -floor.height * floor.anchorY,
            top: floor.height * (1 - floor.anchorY),
        }, new PlayerClearanceSpawnRule(new RandomEnemyTypeSpawnRule(footprints), this.config.minPlayerDistancePixels,
            // The target is the player in floor-local pixels, the same space as these bounds.
            () => this.context?.getTarget()?.position ?? null),
        this.config.intervalSeconds, this.config.maxEnemies);
        // No more than maxEnemies are ever alive, so no prefab ever has more than that many idle.
        const maxIdle = this.config.maxEnemies;
        this.pools = this.enemyPrefabs.map(prefab => new PoolService(prefab, { maxIdle }));
        this.enemies = new Node('Enemies');
        this.enemies.layer = this.node.layer;
        this.enemies.parent = this.node;
        this.enemies.setSiblingIndex(0);
    }

    update(deltaSeconds: number): void {
        const { model, enemies, context } = this;
        if (!model || !enemies || !context || context.halted) return;
        for (const position of model.update(deltaSeconds, enemies.children.length)) {
            const pool = this.pools[position.prefabIndex];
            const config = this.prefabConfigs[position.prefabIndex];
            this.livingTargetsFrame = NO_FRAME;
            const enemy = pool.spawn(enemies, enemy => {
                const controller = enemy.getComponent(EnemyController);
                if (!controller) throw new Error(`Enemy prefab "${config.name}" requires EnemyController on its root.`);
                controller.initialize(context, config, () => this.release(pool, enemy));
                enemy.setPosition(position.x, position.y, 0);
            });
            this.events.emit(EnemySpawnController.SPAWNED, enemy);
        }
    }

    /**
     * Fills each enemy pool to maxEnemies, the most that can ever be alive, so no enemy is instantiated mid-fight,
     * then has each enemy prefab prewarm what it spawns. Call after this component has loaded.
     */
    prewarm(prewarmer: SpawnPrewarmer): void {
        const { config, enemies } = this;
        if (!config || !enemies) throw new Error('Enemy spawner must load before it is prewarmed.');
        this.enemyPrefabs.forEach((prefab, index) => {
            this.pools[index].prewarm(config.maxEnemies);
            prewarmSpawnsOf(prefab.data, prewarmer, enemies);
        });
    }

    /**
     * Active, living enemies with copied positions, collected once per frame and again after any enemy spawns or
     * dies, so every projectile in a frame shares one list. Positions are the enemies' local coordinates, which
     * equal floor-local pixels because the container sits unscaled and unrotated at the floor origin. Enemies move
     * in update, so call this after movement, as lateUpdate does; the list must not be changed.
     */
    getLivingTargets(): readonly CombatTarget[] {
        if (!this.enemies || !isValid(this.enemies, true)) return [];
        const frame = director.getTotalFrames();
        if (frame !== this.livingTargetsFrame) {
            this.livingTargets = this.collectLivingTargets(this.enemies);
            this.livingTargetsFrame = frame;
        }
        return this.livingTargets;
    }

    onDestroy(): void {
        this.events.clear();
        for (const pool of this.pools) pool.dispose();
        // A scene unload destroys this child before this component; destroying it again only logs a warning.
        if (this.enemies && isValid(this.enemies, true)) this.enemies.destroy();
    }

    // Detaches the dead enemy at once, freeing its spawn slot and dropping it from the targets.
    private release(pool: PoolService, enemy: Node): void {
        this.livingTargetsFrame = NO_FRAME;
        pool.recycle(enemy);
    }

    private collectLivingTargets(enemies: Node): CombatTarget[] {
        const targets: CombatTarget[] = [];
        for (const enemy of enemies.children) {
            if (!isValid(enemy, true) || !enemy.activeInHierarchy) continue;
            // EnemyController reports dead until its onLoad has run.
            const actor = enemy.getComponent(EnemyController);
            const health = enemy.getComponent(HealthController);
            const body = enemy.getComponent(CombatBody);
            if (!actor || actor.isDead || !health || !body) continue;
            targets.push({ position: { x: enemy.position.x, y: enemy.position.y }, radius: body.radiusPixels, health });
        }
        return targets;
    }
}
