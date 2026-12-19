import { _decorator, Component, KeyCode, UITransform } from 'cc';
import { InputService } from '../../framework/services/input/InputService';
import { PlayerModel } from './PlayerModel';
import { PlayerView } from './PlayerView';

const { ccclass, property, requireComponent } = _decorator;
type MovementAction = 'left' | 'right' | 'up' | 'down';

@ccclass('PlayerController')
@requireComponent([PlayerView, UITransform])
export class PlayerController extends Component {
    @property({ min: 0, tooltip: 'Movement speed in pixels per second.' })
    speedPixelsPerSecond = 240;

    private readonly controls = new InputService<MovementAction>({
        left: [KeyCode.KEY_A], right: [KeyCode.KEY_D],
        up: [KeyCode.KEY_W], down: [KeyCode.KEY_S],
    });
    private model: PlayerModel | null = null;
    private view: PlayerView | null = null;

    onLoad(): void {
        // The floor owns the coordinate space and dimensions used for movement bounds.
        const floor = this.node.parent?.getComponent(UITransform);
        const body = this.getComponent(UITransform);
        this.view = this.getComponent(PlayerView);
        if (!floor || !body || !this.view) {
            throw new Error('Player requires PlayerView, UITransform and a floor parent with UITransform.');
        }
        if (!Number.isFinite(this.speedPixelsPerSecond) || this.speedPixelsPerSecond < 0
            || body.width > floor.width || body.height > floor.height) {
            throw new Error('Player requires a finite nonnegative speed and dimensions that fit the floor.');
        }
        this.model = new PlayerModel(this.node.position.x, this.node.position.y,
            this.speedPixelsPerSecond, {
                left: -floor.width * floor.anchorX + body.width * body.anchorX,
                right: floor.width * (1 - floor.anchorX) - body.width * (1 - body.anchorX),
                bottom: -floor.height * floor.anchorY + body.height * body.anchorY,
                top: floor.height * (1 - floor.anchorY) - body.height * (1 - body.anchorY),
            });
        this.view.render(this.model.x, this.model.y);
    }

    onEnable(): void { this.controls.start(); }

    onDisable(): void { this.controls.stop(); }

    update(deltaSeconds: number): void {
        if (!this.model || !this.view) return;
        this.model.move(this.controls.axis('left', 'right'), this.controls.axis('down', 'up'), deltaSeconds);
        this.view.render(this.model.x, this.model.y);
    }
}
