import { _decorator, Component, director, error, isValid, Node } from 'cc';
import { EventService } from '../../framework/services/event/EventService';
import { SceneService } from '../../framework/services/scene/SceneService';
import { CombatController } from '../combat/CombatController';
import { HealthController } from '../combat/HealthController';
import { PlayerController } from '../player/PlayerController';
import { MatchModel } from './MatchModel';
import type { MatchOutcome } from './MatchModel';

const { ccclass, property, executionOrder } = _decorator;

export interface MatchResult {
    readonly outcome: MatchOutcome;
}

interface MatchEvents {
    ended: MatchResult;
}

/**
 * Runs the survival match. It ends once, when time runs out or the player dies, then halts combat and stops the
 * player's movement, leaving the scene frozen in view. Screens learn the result through onEnded or result.
 */
@ccclass('MatchController')
// Runs before every gameplay update, so a frame on which time runs out ends the match before any movement or damage.
@executionOrder(-1)
export class MatchController extends Component {
    @property({ min: 0.01, tooltip: 'Seconds the player must survive to win.' })
    survivalSeconds = 60;

    @property(CombatController)
    combat: CombatController | null = null;

    // A node, not its PlayerController: the scene's player is a linked prefab instance, whose components a scene
    // can reference only through prefab override records.
    @property(Node)
    player: Node | null = null;

    private model: MatchModel | null = null;
    private playerController: PlayerController | null = null;
    private matchResult: MatchResult | null = null;
    private readonly events = new EventService<MatchEvents>();
    private readonly scenes = new SceneService();

    /** Null while the match is running. */
    get result(): MatchResult | null { return this.matchResult; }

    /** Seconds left to survive: the full survival time before load, and frozen once the match ends. */
    get remainingSeconds(): number { return this.model?.remainingSeconds ?? this.survivalSeconds; }

    /** Calls the listener once when the match ends. Returns a function that unsubscribes. */
    onEnded(listener: (result: MatchResult) => void): () => void {
        return this.events.on('ended', listener);
    }

    onLoad(): void {
        const player = this.player;
        const playerController = player?.getComponent(PlayerController) ?? null;
        if (!this.combat) throw new Error(`MatchController on "${this.node.name}" is missing its combat reference.`);
        if (!player || !playerController) {
            throw new Error(`MatchController on "${this.node.name}" is missing its player with PlayerController reference.`);
        }
        this.model = new MatchModel(this.survivalSeconds);
        this.playerController = playerController;
        player.on(HealthController.DIED, this.onPlayerDied, this);
    }

    update(deltaSeconds: number): void {
        const outcome = this.model?.update(deltaSeconds);
        if (outcome) this.end(outcome);
    }

    /** Reloads the current scene for a fresh match. A call while a reload is already loading does nothing. */
    restart(): void {
        const scene = director.getScene();
        if (!scene) throw new Error('Restart requires a running scene.');
        const sceneName = scene.name;
        // SceneService never rejects; it resolves with a status instead.
        void this.scenes.load(sceneName).then(result => {
            if (result.status === 'error') error(`Could not reload the "${sceneName}" scene.`, result.error);
        });
    }

    onDestroy(): void {
        // A scene unload destroys the player, a descendant, before this component; its listeners went with it.
        if (this.player && isValid(this.player)) this.player.off(HealthController.DIED, this.onPlayerDied, this);
        this.events.clear();
        this.scenes.dispose();
    }

    private onPlayerDied(): void {
        const outcome = this.model?.defeat();
        if (outcome) this.end(outcome);
    }

    // Halts before notifying, so listeners always see a frozen scene.
    private end(outcome: MatchOutcome): void {
        this.combat?.halt();
        // Stops a living player's input, movement and abilities. A dead player's node is already inactive.
        if (this.playerController) this.playerController.enabled = false;
        this.matchResult = { outcome };
        this.events.emit('ended', this.matchResult);
    }
}
