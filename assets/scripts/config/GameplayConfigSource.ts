import { _decorator, Component, error, isValid, JsonAsset, Node } from 'cc';
import { AssetService } from '../../framework/services/asset/AssetService';
import { ConfigSection } from '../../framework/services/config/ConfigSection';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { MatchController } from '../match/MatchController';
import { PlayerAutoShoot } from '../player/PlayerAutoShoot';
import { PlayerController } from '../player/PlayerController';
import { PlayerDash } from '../player/abilities/PlayerDash';
import { PowerUpSpawnController } from '../powerup/PowerUpSpawnController';
import { readGameplayConfig } from './GameplayConfig';

const { ccclass, property, executionOrder } = _decorator;

/**
 * The one place gameplay balance values enter the scene. It reads the gameplay config files and hands each
 * component its values before any of them loads. Components never read the files themselves.
 */
@ccclass('GameplayConfigSource')
// Cocos sorts every onLoad of a scene activation by execution order, so this configures the scene's components
// before their own onLoad, including MatchController's at -1.
// Deactivation cancels the remaining activation callbacks until configuration completes.
@executionOrder(-10)
export class GameplayConfigSource extends Component {
    private readonly assets = new AssetService();

    @property(MatchController)
    match: MatchController | null = null;

    @property(EnemySpawnController)
    enemySpawner: EnemySpawnController | null = null;

    @property(PowerUpSpawnController)
    powerUpSpawner: PowerUpSpawnController | null = null;

    // A node, not its components: the scene's player is a linked prefab instance, whose components a scene
    // can reference only through prefab override records.
    @property(Node)
    player: Node | null = null;

    onLoad(): void {
        // Suspend pending component activation while the resource requests complete.
        this.node.active = false;
        void this.loadAndConfigure().catch(reason => {
            // Scene teardown disposes pending loads; only a live scene needs a startup diagnostic.
            if (isValid(this.node, true)) error('Could not initialize gameplay config.', reason);
        });
    }

    private async loadAndConfigure(): Promise<void> {
        const owner = `GameplayConfigSource on "${this.node.name}"`;
        const load = async (name: string): Promise<ConfigSection> => {
            const handle = await this.assets.load('config/' + name, JsonAsset);
            try {
                return new ConfigSection(handle.asset.json, name);
            } finally {
                handle.release();
            }
        };
        const [match, player, enemies] = await Promise.all(['match', 'player', 'enemies'].map(load));
        if (!isValid(this.node, true)) return;
        const files = { match, player, enemies };
        if (!this.match) throw new Error(`${owner} is missing its match reference.`);
        if (!this.enemySpawner) throw new Error(`${owner} is missing its enemy spawner reference.`);
        if (!this.powerUpSpawner) throw new Error(`${owner} is missing its power-up spawner reference.`);
        const playerController = this.player?.getComponent(PlayerController) ?? null;
        const autoShoot = this.player?.getComponent(PlayerAutoShoot) ?? null;
        if (!playerController || !autoShoot) {
            throw new Error(`${owner} is missing its player with PlayerController and PlayerAutoShoot.`);
        }
        const config = readGameplayConfig(files);
        this.match.configure(config.match);
        this.enemySpawner.configure(config.enemySpawner, config.enemies);
        this.powerUpSpawner.configure(config.powerUpSpawner);
        playerController.configure(config.player);
        autoShoot.configure(config.player.autoShoot);
        // Dash is an optional ability; a player without it ignores its values.
        this.player?.getComponent(PlayerDash)?.configure(config.player.dash);
        this.node.active = true;
    }

    onDestroy(): void {
        this.assets.dispose();
    }
}
