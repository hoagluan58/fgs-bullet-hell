import { _decorator, Component, Node, profiler } from 'cc';
import { GameAudioController } from '../../audio/GameAudioController';

const { ccclass } = _decorator;

/**
 * Shows or hides the engine's stats panel (frame time, FPS, draw calls, logic and render time) each time its node is
 * tapped or clicked. The panel stays off until the first press, so it costs nothing in normal play.
 */
@ccclass('DebugStatsButton')
export class DebugStatsButton extends Component {
    onEnable(): void {
        this.node.on(Node.EventType.TOUCH_END, this.toggleStats, this);
        // A touch this node handles never reaches the global listener that activates browser audio, so it passes the gesture on.
        this.node.on(Node.EventType.TOUCH_END, GameAudioController.enableSound);
    }

    onDisable(): void {
        this.node.off(Node.EventType.TOUCH_END, this.toggleStats, this);
        this.node.off(Node.EventType.TOUCH_END, GameAudioController.enableSound);
    }

    private toggleStats(): void {
        if (profiler.isShowingStats()) {
            profiler.hideStats();
        } else {
            profiler.showStats();
        }
    }
}
