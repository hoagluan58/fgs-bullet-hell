import { _decorator, Component, instantiate, isValid, Node, Prefab, UITransform } from 'cc';
import { EnemySpawnModel } from './EnemySpawnModel';
import { EnemyController } from './EnemyController';
import { CombatBody } from '../combat/CombatBody';
import { HealthController } from '../combat/HealthController';
import type { CombatContext, CombatTarget } from '../combat/CombatContext';
import { alreadyConfigured, notConfigured } from '../config/GameplayConfig';
import type { EnemyConfig, EnemySpawnerConfig } from '../config/GameplayConfig';
import { RandomEnemyTypeSpawnRule } from './RandomEnemyTypeSpawnRule';
import type { EnemySpawnPosition } from './RandomEnemyTypeSpawnRule';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('EnemySpawnController')
@requireComponent(UITransform)
export class EnemySpawnController extends Component {
    @property([Prefab])
    enemyPrefabs: Prefab[] = [];

    private config: EnemySpawnerConfig | null = null;
    private enemyConfigs: ReadonlyMap<string, EnemyConfig> | null = null;
    /** Each enemy prefab's config, in enemyPrefabs order. */
    private prefabConfigs: readonly EnemyConfig[] = [];
    private model: EnemySpawnModel<EnemySpawnPosition> | null = null;
    private enemies: Node | null = null;
    private context: CombatContext | null = null;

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
                throw new Error(`Enemy prefab "${prefab.name}" has no entry under prefabs in enemies.json; it has: ${[...enemyConfigs.keys()].join(', ') || 'none'}.`);
            }
            return config;
        });
        this.model = new EnemySpawnModel({
            left: -floor.width * floor.anchorX,
            right: floor.width * (1 - floor.anchorX),
            bottom: -floor.height * floor.anchorY,
            top: floor.height * (1 - floor.anchorY),
        }, new RandomEnemyTypeSpawnRule(footprints), this.config.intervalSeconds, this.config.maxEnemies);
        this.enemies = new Node('Enemies');
        this.enemies.layer = this.node.layer;
        this.enemies.parent = this.node;
        this.enemies.setSiblingIndex(0);
    }

    update(deltaSeconds: number): void {
        if (!this.model || !this.enemies || !this.context || this.context.halted) return;
        for (const position of this.model.update(deltaSeconds, this.enemies.children.length)) {
            const enemy = instantiate(this.enemyPrefabs[position.prefabIndex]);
            enemy.active = false;
            const controller = enemy.getComponent(EnemyController);
            if (!controller) {
                enemy.destroy();
                throw new Error('Instantiated enemy requires EnemyController.');
            }
            try {
                controller.initialize(this.context, this.prefabConfigs[position.prefabIndex]);
                enemy.setPosition(position.x, position.y, 0);
                enemy.parent = this.enemies;
                enemy.active = true;
            } catch (error) {
                enemy.destroy();
                throw error;
            }
        }
    }

    /**
     * Snapshot of active, living enemies with copied positions. Positions are the enemies' local
     * coordinates, which equal floor-local pixels because the container sits unscaled and unrotated
     * at the floor origin.
     */
    getLivingTargets(): CombatTarget[] {
        if (!this.enemies || !isValid(this.enemies, true)) return [];
        const targets: CombatTarget[] = [];
        for (const enemy of this.enemies.children) {
            if (!isValid(enemy, true) || !enemy.activeInHierarchy) continue;
            // EnemyController reports dead until its onLoad has initialized health.
            const actor = enemy.getComponent(EnemyController);
            const health = enemy.getComponent(HealthController);
            const body = enemy.getComponent(CombatBody);
            if (!actor || actor.isDead || !health || !body) continue;
            targets.push({ position: { x: enemy.position.x, y: enemy.position.y }, radius: body.radiusPixels, health });
        }
        return targets;
    }

    onDestroy(): void {
        this.enemies?.destroy();
    }
}
