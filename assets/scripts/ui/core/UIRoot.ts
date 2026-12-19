import { _decorator, Component, director, KeyCode, Node, Prefab } from 'cc';
import { AssetService } from '../../../framework/services/asset/AssetService';
import { InputService } from '../../../framework/services/input/InputService';
import { UIRouter } from './UIRouter';

const { ccclass, property } = _decorator;

/**
 * The game's UI canvas, on the root of the UIRoot prefab. The first one to load is kept alive across every scene
 * change, so menus, popups and loading screens outlive the scene that opened them; a copy in any scene loaded later
 * removes itself. Put the prefab in every scene the game can start from. It owns the UIRouter, and sends Escape and
 * the mobile Back key to it.
 */
@ccclass('UIRoot')
export class UIRoot extends Component {
    @property({ type: Node, tooltip: 'Bottom layer: full-screen menus.' })
    screenLayer: Node | null = null;

    @property({ type: Node, tooltip: 'Dialogs, drawn over screens.' })
    popupLayer: Node | null = null;

    @property({ type: Node, tooltip: 'Top layer: loading and other blocking states.' })
    overlayLayer: Node | null = null;

    // The UI's one global. Scenes after the first don't hold the running root, so they cannot reference it in the Inspector.
    private static running: UIRoot | null = null;

    private uiRouter: UIRouter | null = null;
    private readonly assets = new AssetService();
    private readonly controls = new InputService<'back'>({ back: [KeyCode.ESCAPE, KeyCode.MOBILE_BACK] });

    /** The running game's router. Throws when no scene loaded so far had the UIRoot prefab. */
    static get router(): UIRouter {
        const router = UIRoot.running?.uiRouter;
        if (!router) throw new Error('No UIRoot is running. Add the UIRoot prefab to the scene the game starts from; it persists into every later scene.');
        return router;
    }

    onLoad(): void {
        if (UIRoot.running) {
            this.node.destroy();
            return;
        }
        const { screenLayer: screen, popupLayer: popup, overlayLayer: overlay } = this;
        if (!screen || !popup || !overlay) {
            throw new Error(`UIRoot on "${this.node.name}" requires screenLayer, popupLayer and overlayLayer.`);
        }
        director.addPersistRootNode(this.node);
        this.uiRouter = new UIRouter({ screen, popup, overlay }, prefabPath => this.assets.load(prefabPath, Prefab));
        UIRoot.running = this;
    }

    onEnable(): void {
        if (UIRoot.running === this) this.controls.start();
    }

    onDisable(): void { this.controls.stop(); }

    update(): void {
        if (this.controls.takePress('back')) this.uiRouter?.back();
    }

    onDestroy(): void {
        this.controls.stop();
        if (UIRoot.running !== this) return;
        this.uiRouter?.dispose();
        this.assets.dispose();
        UIRoot.running = null;
    }
}
