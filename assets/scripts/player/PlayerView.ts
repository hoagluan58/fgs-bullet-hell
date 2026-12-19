import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/**
 * Displays model coordinates; PlayerController is its only caller. Feedback such as the hit flash and the dash
 * look lives in separate components under player/visuals, which react to gameplay events.
 */
@ccclass('PlayerView')
export class PlayerView extends Component {
    render(x: number, y: number): void {
        this.node.setPosition(x, y, this.node.position.z);
    }
}
