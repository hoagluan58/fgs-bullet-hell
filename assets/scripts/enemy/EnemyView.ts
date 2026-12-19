import { _decorator, Component, Graphics, UITransform } from 'cc';

const { ccclass, executeInEditMode, requireComponent } = _decorator;

/** Draws the placeholder body using the size and fill color configured on the prefab. */
@ccclass('EnemyView')
@executeInEditMode
@requireComponent([Graphics, UITransform])
export class EnemyView extends Component {
    onLoad(): void {
        const graphics = this.getComponent(Graphics);
        const body = this.getComponent(UITransform);
        if (!graphics || !body) throw new Error('EnemyView requires Graphics and UITransform on its prefab root.');
        graphics.clear();
        graphics.circle(body.width * (0.5 - body.anchorX), body.height * (0.5 - body.anchorY),
            Math.min(body.width, body.height) / 2);
        graphics.fill();
    }
}
