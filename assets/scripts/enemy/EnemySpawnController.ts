import { _decorator, Color, Component, Graphics, Node, UITransform } from 'cc';
import { EnemySpawnModel } from './EnemySpawnModel';
import { RandomEnemySpawnRule } from './EnemySpawnRule';

const { ccclass, property, requireComponent } = _decorator;
const ENEMY_RADIUS_PIXELS = 16;

@ccclass('EnemySpawnController')
@requireComponent(UITransform)
export class EnemySpawnController extends Component {
    @property({ min: 0.01, tooltip: 'Seconds between enemy spawns.' })
    intervalSeconds = 1;

    @property({ min: 0, step: 1, tooltip: 'Maximum number of spawned enemies on the floor.' })
    maxEnemies = 20;

    private model: EnemySpawnModel | null = null;
    private enemies: Node | null = null;

    onLoad(): void {
        const floor = this.getComponent(UITransform);
        if (!floor || floor.width < ENEMY_RADIUS_PIXELS * 2 || floor.height < ENEMY_RADIUS_PIXELS * 2) {
            throw new Error('Enemy spawner requires a floor UITransform large enough for a 32-pixel enemy.');
        }
        this.model = new EnemySpawnModel({
            left: -floor.width * floor.anchorX + ENEMY_RADIUS_PIXELS,
            right: floor.width * (1 - floor.anchorX) - ENEMY_RADIUS_PIXELS,
            bottom: -floor.height * floor.anchorY + ENEMY_RADIUS_PIXELS,
            top: floor.height * (1 - floor.anchorY) - ENEMY_RADIUS_PIXELS,
        }, new RandomEnemySpawnRule(), this.intervalSeconds, this.maxEnemies);
        this.enemies = new Node('Enemies');
        this.enemies.layer = this.node.layer;
        this.enemies.parent = this.node;
        this.enemies.setSiblingIndex(0);
    }

    update(deltaSeconds: number): void {
        if (!this.model || !this.enemies) return;
        for (const position of this.model.update(deltaSeconds, this.enemies.children.length)) {
            const enemy = new Node('Enemy');
            enemy.layer = this.node.layer;
            enemy.addComponent(UITransform).setContentSize(ENEMY_RADIUS_PIXELS * 2, ENEMY_RADIUS_PIXELS * 2);
            enemy.setPosition(position.x, position.y, 0);
            enemy.parent = this.enemies;
            const graphics = enemy.addComponent(Graphics);
            graphics.fillColor = new Color(220, 65, 65, 255);
            graphics.circle(0, 0, ENEMY_RADIUS_PIXELS);
            graphics.fill();
        }
    }

    onDestroy(): void {
        this.enemies?.destroy();
    }
}
