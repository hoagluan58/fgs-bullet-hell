import { _decorator, Component, Node } from 'cc';
import { HealthController } from '../../combat/HealthController';
import { MatchController } from '../../match/MatchController';
import { PlayerDash } from '../../player/abilities/PlayerDash';
import { HudPresenter } from './HudPresenter';
import type { HudState } from './HudPresenter';
import { HudView } from './HudView';

const { ccclass, property } = _decorator;

/**
 * Connects gameplay to the HUD: the only HUD code that knows the match and the player. Each frame it lets the
 * presenter read their current values; it never changes them.
 */
@ccclass('HudController')
export class HudController extends Component {
    @property(MatchController)
    match: MatchController | null = null;

    // A node, not its components: the scene's player is a linked prefab instance, whose components a scene
    // can reference only through prefab override records.
    @property(Node)
    player: Node | null = null;

    @property(HudView)
    view: HudView | null = null;

    private presenter: HudPresenter | null = null;

    onLoad(): void {
        const match = this.match;
        const health = this.player?.getComponent(HealthController) ?? null;
        const dash = this.player?.getComponent(PlayerDash) ?? null;
        if (!match || !health || !dash || !this.view) {
            throw new Error(`HudController on "${this.node.name}" needs a match, a view and a player with HealthController and PlayerDash.`);
        }
        // Getters, so the presenter reads live values without a new object every frame.
        const state: HudState = {
            get currentHealth() { return health.currentHealth; },
            get maxHealth() { return health.maxHealth; },
            get remainingSeconds() { return match.remainingSeconds; },
            get dashReadiness() { return dash.readiness; },
        };
        this.presenter = new HudPresenter(state, this.view);
    }

    // update runs after every onLoad, when the player's health has been initialized.
    update(): void {
        this.presenter?.present();
    }
}
