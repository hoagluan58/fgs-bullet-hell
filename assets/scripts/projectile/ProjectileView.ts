import { _decorator, Component, Graphics, UITransform } from 'cc';

const { ccclass, executeInEditMode, requireComponent } = _decorator;

@ccclass('ProjectileView')
@executeInEditMode
@requireComponent([Graphics, UITransform])
export class ProjectileView extends Component {
    onLoad(): void {
        const graphics = this.getComponent(Graphics);
        const body = this.getComponent(UITransform);
        if (!graphics || !body) throw new Error('ProjectileView requires Graphics and UITransform.');
        graphics.clear();
        graphics.circle(0, 0, Math.min(body.width, body.height) / 2);
        graphics.fill();
    }
}
