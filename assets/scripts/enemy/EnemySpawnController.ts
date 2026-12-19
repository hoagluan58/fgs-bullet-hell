import { _decorator, Component, instantiate, Node, Prefab, UITransform } from 'cc';
import { EnemySpawnModel } from './EnemySpawnModel';
import { RandomEnemySpawnRule } from './EnemySpawnRule';
import { EnemyController } from './EnemyController';

const { ccclass, property, requireComponent } = _decorator;

@ccclass('EnemySpawnController')
@requireComponent(UITransform)
export class EnemySpawnController extends Component {
    @property({ min: 0.01, tooltip: 'Seconds between enemy spawns.' })
    intervalSeconds = 1;

    @property({ min: 0, step: 1, tooltip: 'Maximum number of spawned enemies on the floor.' })
    maxEnemies = 20;

    @property(Prefab)
    enemyPrefab: Prefab | null = null;

    private model: EnemySpawnModel | null = null;
    private enemies: Node | null = null;

    onLoad(): void {
        const floor = this.getComponent(UITransform);
        if (!this.enemyPrefab) throw new Error('Enemy spawner requires an enemy prefab.');
        const body = this.enemyPrefab.data.getComponent(UITransform);
        if (!body || !this.enemyPrefab.data.getComponent(EnemyController)) {
            throw new Error('Enemy prefab root requires UITransform and EnemyController.');
        }
        if (!floor || body.width <= 0 || body.height <= 0 || body.width > floor.width || body.height > floor.height) {
            throw new Error('Enemy spawner requires a floor UITransform large enough for the enemy prefab.');
        }
        this.model = new EnemySpawnModel({
            left: -floor.width * floor.anchorX + body.width * body.anchorX,
            right: floor.width * (1 - floor.anchorX) - body.width * (1 - body.anchorX),
            bottom: -floor.height * floor.anchorY + body.height * body.anchorY,
            top: floor.height * (1 - floor.anchorY) - body.height * (1 - body.anchorY),
        }, new RandomEnemySpawnRule(), this.intervalSeconds, this.maxEnemies);
        this.enemies = new Node('Enemies');
        this.enemies.layer = this.node.layer;
        this.enemies.parent = this.node;
        this.enemies.setSiblingIndex(0);
    }

    update(deltaSeconds: number): void {
        if (!this.model || !this.enemies || !this.enemyPrefab) return;
        for (const position of this.model.update(deltaSeconds, this.enemies.children.length)) {
            const enemy = instantiate(this.enemyPrefab);
            enemy.setPosition(position.x, position.y, 0);
            enemy.parent = this.enemies;
        }
    }

    onDestroy(): void {
        this.enemies?.destroy();
    }
}
