import { _decorator, Component, Node, sys } from 'cc';
import { GameAudioController } from '../../audio/GameAudioController';
import { PlayerDash } from '../../player/abilities/PlayerDash';
import { PlayerController } from '../../player/PlayerController';
import { TouchStick } from './TouchStick';
import type { StickDirection } from './TouchStick';

const { ccclass, property } = _decorator;

/**
 * Connects the on-screen controls to the player: the stick walks it and the dash button dashes it, alongside the keys.
 * The only touch-control code that knows the player. On a device without a touch screen it hides the controls.
 */
@ccclass('TouchControlsController')
export class TouchControlsController extends Component {
    // A node, not its components: the scene's player is a linked prefab instance, whose components a scene
    // can reference only through prefab override records.
    @property(Node)
    player: Node | null = null;

    @property(TouchStick)
    stick: TouchStick | null = null;

    @property({ type: Node, tooltip: 'A touch starting anywhere on this node dashes.' })
    dashButton: Node | null = null;

    private movement: PlayerController | null = null;
    private dash: PlayerDash | null = null;
    private touchScreen = false;
    private unsubscribeStick: (() => void) | null = null;

    onLoad(): void {
        this.movement = this.player?.getComponent(PlayerController) ?? null;
        this.dash = this.player?.getComponent(PlayerDash) ?? null;
        if (!this.movement || !this.dash || !this.stick || !this.dashButton) {
            throw new Error(`TouchControlsController on "${this.node.name}" needs a stick, a dash button and a player with PlayerController and PlayerDash.`);
        }
        this.touchScreen = sys.hasFeature(sys.Feature.INPUT_TOUCH);
        this.stick.node.active = this.touchScreen;
        this.dashButton.active = this.touchScreen;
    }

    onEnable(): void {
        if (!this.touchScreen || !this.stick || !this.dashButton) return;
        this.unsubscribeStick = this.stick.events.on(TouchStick.CHANGED, this.onStickChanged);
        this.dashButton.on(Node.EventType.TOUCH_START, this.onDashPressed, this);
        // The controls keep their touches from the global listener that activates browser audio, so they pass the gesture on.
        this.stick.node.on(Node.EventType.TOUCH_END, GameAudioController.enableSound);
        this.dashButton.on(Node.EventType.TOUCH_END, GameAudioController.enableSound);
    }

    onDisable(): void {
        this.unsubscribeStick?.();
        this.unsubscribeStick = null;
        this.dashButton?.off(Node.EventType.TOUCH_START, this.onDashPressed, this);
        this.stick?.node.off(Node.EventType.TOUCH_END, GameAudioController.enableSound);
        this.dashButton?.off(Node.EventType.TOUCH_END, GameAudioController.enableSound);
        // The stick no longer reaches the player, so its direction must not stay held.
        this.movement?.steer(0, 0);
    }

    private readonly onStickChanged = ({ horizontal, vertical }: StickDirection): void => {
        this.movement?.steer(horizontal, vertical);
    };

    private onDashPressed(): void {
        this.dash?.pressDash();
    }
}
