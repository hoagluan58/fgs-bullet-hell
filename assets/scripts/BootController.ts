import { _decorator, Component, error } from 'cc';
import { SceneService } from '../framework/services/scene/SceneService';

const { ccclass } = _decorator;
const GAME_SCENE = 'game';

@ccclass('BootController')
export class BootController extends Component {
    private readonly scenes = new SceneService();

    async start(): Promise<void> {
        const result = await this.scenes.load(GAME_SCENE);
        if (result.status === 'error') {
            error(`Could not load the "${GAME_SCENE}" scene from boot.`, result.error);
        }
    }

    onDestroy(): void {
        this.scenes.dispose();
    }
}
