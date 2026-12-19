import { _decorator, Component, JsonAsset, Node } from 'cc';
import { ConfigSection } from '../../framework/services/config/ConfigSection';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { MatchController } from '../match/MatchController';
import { PlayerAutoShoot } from '../player/PlayerAutoShoot';
import { PlayerController } from '../player/PlayerController';
import { PlayerDash } from '../player/abilities/PlayerDash';
import { readGameplayConfig } from './GameplayConfig';

const { ccclass, property, executionOrder } = _decorator;

/**
 * The one place gameplay balance values enter the scene. It reads the gameplay config files and hands each
 * component its values before any of them loads. Components never read the files themselves.
 */
@ccclass('GameplayConfigSource')
// Cocos sorts every onLoad of a scene activation by execution order, so this configures the scene's components
// before their own onLoad, including MatchController's at -1.
@executionOrder(-10)
export class GameplayConfigSource extends Component {
    @property({ type: JsonAsset, tooltip: 'assets/config/match.json: match length and enemy spawning.' })
    matchConfig: JsonAsset | null = null;

    @property({ type: JsonAsset, tooltip: 'assets/config/player.json: player movement, health, auto-shoot and dash.' })
    playerConfig: JsonAsset | null = null;

    @property({ type: JsonAsset, tooltip: 'assets/config/enemies.json: each enemy prefab\'s values, by prefab name.' })
    enemiesConfig: JsonAsset | null = null;

    @property(MatchController)
    match: MatchController | null = null;

    @property(EnemySpawnController)
    enemySpawner: EnemySpawnController | null = null;

    // A node, not its components: the scene's player is a linked prefab instance, whose components a scene
    // can reference only through prefab override records.
    @property(Node)
    player: Node | null = null;

    onLoad(): void {
        const owner = `GameplayConfigSource on "${this.node.name}"`;
        const file = (asset: JsonAsset | null, field: string): ConfigSection => {
            if (!asset?.json) throw new Error(`${owner} is missing its ${field} JSON asset.`);
            // Cocos names a JSON asset after its file without the extension, so errors read like player.maxHealth.
            return new ConfigSection(asset.json, asset.name);
        };
        const files = {
            match: file(this.matchConfig, 'matchConfig'),
            player: file(this.playerConfig, 'playerConfig'),
            enemies: file(this.enemiesConfig, 'enemiesConfig'),
        };
        if (!this.match) throw new Error(`${owner} is missing its match reference.`);
        if (!this.enemySpawner) throw new Error(`${owner} is missing its enemy spawner reference.`);
        const playerController = this.player?.getComponent(PlayerController) ?? null;
        const autoShoot = this.player?.getComponent(PlayerAutoShoot) ?? null;
        if (!playerController || !autoShoot) {
            throw new Error(`${owner} is missing its player with PlayerController and PlayerAutoShoot.`);
        }
        const config = readGameplayConfig(files);
        this.match.configure(config.match);
        this.enemySpawner.configure(config.enemySpawner, config.enemies);
        playerController.configure(config.player);
        autoShoot.configure(config.player.autoShoot);
        // Dash is an optional ability; a player without it ignores its values.
        this.player?.getComponent(PlayerDash)?.configure(config.player.dash);
    }
}
