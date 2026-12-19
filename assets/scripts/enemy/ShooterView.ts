import { _decorator, Component, Graphics, UITransform } from 'cc';

const { ccclass, executeInEditMode, requireComponent } = _decorator;

/** A square placeholder, replaceable without changing targeting or attacks. */
@ccclass('ShooterView')
@executeInEditMode
@requireComponent([Graphics, UITransform])
export class ShooterView extends Component {
    onLoad(): void {
        const graphics = this.getComponent(Graphics);
        const body = this.getComponent(UITransform);
        if (!graphics || !body) throw new Error('ShooterView requires Graphics and UITransform.');
        graphics.clear();
        graphics.rect(-body.width * body.anchorX, -body.height * body.anchorY, body.width, body.height);
        graphics.fill();
    }
}
