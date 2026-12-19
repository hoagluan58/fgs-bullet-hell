import { _decorator, Component } from 'cc';

const { ccclass } = _decorator;

/** Displays model coordinates; gameplay state belongs to PlayerModel. */
@ccclass('PlayerView')
export class PlayerView extends Component {
    render(x: number, y: number): void {
        this.node.setPosition(x, y, this.node.position.z);
    }
}
