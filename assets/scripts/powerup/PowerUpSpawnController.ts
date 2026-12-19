import { _decorator, Component, isValid, Node, Prefab, UITransform } from 'cc';
import { PoolService } from '../../framework/services/pool/PoolService';
import { CombatBody } from '../combat/CombatBody';
import { alreadyConfigured, notConfigured } from '../config/GameplayConfig';
import type { PowerUpSpawnerConfig } from '../config/GameplayConfig';
import { PlayerClearanceSpawnRule, RandomEnemySpawnRule } from '../enemy/EnemySpawnRule';
import type { PickupContext } from './PickupContext';
import { PowerUpPickup } from './PowerUpPickup';
import { PowerUpSpawnModel } from './PowerUpSpawnModel';

const { ccclass, property, requireComponent } = _decorator;

/** Places power-up pickups on the floor on a timer, anywhere away from the player. Timing lives in PowerUpSpawnModel. */
@ccclass('PowerUpSpawnController')
@requireComponent(UITransform)
export class PowerUpSpawnController extends Component {
    @property({ type: Prefab, tooltip: 'Pickup placed on the floor; touching it boosts the player\'s auto-shoot.' })
    pickupPrefab: Prefab | null = null;

    private config: PowerUpSpawnerConfig | null = null;
    private context: PickupContext | null = null;
    private model: PowerUpSpawnModel | null = null;
    private pool: PoolService | null = null;
    private pickups: Node | null = null;

    /** Called once by GameplayConfigSource, before this component loads. */
    configure(config: PowerUpSpawnerConfig): void {
        if (this.config) throw alreadyConfigured('PowerUpSpawnController', this.node.name);
        this.config = config;
    }

    /** Supply scene dependencies once; nothing spawns before this. */
    initialize(context: PickupContext): void {
        if (this.context) throw new Error('Power-up spawner context is already initialized.');
        this.context = context;
    }

    onLoad(): void {
        const { config, pickupPrefab } = this;
        if (!config) throw notConfigured('PowerUpSpawnController', this.node.name);
        const floor = this.getComponent(UITransform);
        const body = pickupPrefab?.data.getComponent(CombatBody);
        if (!floor || !pickupPrefab || !body || !pickupPrefab.data.getComponent(PowerUpPickup)) {
            throw new Error('Power-up spawner requires a floor UITransform and a pickup prefab with CombatBody and PowerUpPickup on its root.');
        }
        const radius = body.radiusPixels;
        if (!Number.isFinite(radius) || radius <= 0 || radius * 2 > floor.width || radius * 2 > floor.height) {
            throw new Error(`Pickup prefab "${pickupPrefab.name}" requires a positive combat radius that fits the floor; received ${radius}.`);
        }
        // Inset by the radius, so every pickup lies wholly on the floor.
        const bounds = {
            left: -floor.width * floor.anchorX + radius,
            right: floor.width * (1 - floor.anchorX) - radius,
            bottom: -floor.height * floor.anchorY + radius,
            top: floor.height * (1 - floor.anchorY) - radius,
        };
        const rule = new PlayerClearanceSpawnRule(new RandomEnemySpawnRule(), config.minPlayerDistancePixels,
            () => this.context?.getPlayer()?.position ?? null);
        this.model = new PowerUpSpawnModel(bounds, rule, config.intervalSeconds, config.maxOnField);
        // No more than maxOnField are ever on the floor, so no more are ever idle.
        this.pool = new PoolService(pickupPrefab, { maxIdle: config.maxOnField });
        this.pickups = new Node('PowerUps');
        this.pickups.layer = this.node.layer;
        this.pickups.parent = this.node;
        // First child, so pickups draw beneath everything else on the floor. This component follows the enemy spawner
        // on the floor, so it loads later and its container goes beneath the enemies' too.
        this.pickups.setSiblingIndex(0);
    }

    update(deltaSeconds: number): void {
        const { config, context, model, pool, pickups } = this;
        if (!config || !context || !model || !pool || !pickups || context.halted) return;
        const position = model.update(deltaSeconds, pickups.children.length);
        if (!position) return;
        pool.spawn(pickups, pickup => {
            const controller = pickup.getComponent(PowerUpPickup);
            if (!controller) throw new Error(`Pickup prefab "${this.pickupPrefab?.name}" requires PowerUpPickup on its root.`);
            controller.initialize(context, config.lifetimeSeconds, () => pool.recycle(pickup));
            pickup.setPosition(position.x, position.y, 0);
        });
    }

    /** Fills the pickup pool to maxOnField, the most ever on the floor, so none is instantiated mid-fight. Call after load. */
    prewarm(): void {
        if (!this.pool || !this.config) throw new Error('Power-up spawner must load before it is prewarmed.');
        this.pool.prewarm(this.config.maxOnField);
    }

    onDestroy(): void {
        this.pool?.dispose();
        // A scene unload destroys this child before this component; destroying it again only logs a warning.
        if (this.pickups && isValid(this.pickups, true)) this.pickups.destroy();
    }
}
