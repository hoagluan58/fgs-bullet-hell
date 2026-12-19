import { _decorator, Component, EventTouch, Node, UITransform, Vec2, Vec3 } from 'cc';
import { EventService } from '../../../framework/services/event/EventService';
import type { MovementAxis } from '../../player/PlayerModel';
import { readStick } from './TouchStickModel';

const { ccclass, property, requireComponent } = _decorator;

export interface StickDirection {
    readonly horizontal: MovementAxis;
    readonly vertical: MovementAxis;
}

const CENTERED: StickDirection = { horizontal: 0, vertical: 0 };

/**
 * A floating thumbstick covering this node's area. A touch anywhere on it moves the base under the thumb; dragging
 * pushes the knob up to `radiusPixels` away, and the stick points in one of eight directions, or none inside the dead
 * zone. Lifting the thumb puts the base back where it was placed. It follows one touch at a time, so other fingers
 * stay free for other controls. Knows nothing about gameplay: it emits CHANGED, and TouchControlsController passes it on.
 */
@ccclass('TouchStick')
@requireComponent(UITransform)
export class TouchStick extends Component {
    /** Emitted by this component when the stick's direction changes, with the new direction. Letting go emits zero. */
    static readonly CHANGED = 'touch-stick-changed';

    /** Typed events local to this component. Unsubscribe on teardown. */
    readonly events = new EventService<{ [TouchStick.CHANGED]: StickDirection }>();

    @property({ type: Node, tooltip: 'Child of this node. Jumps under the thumb when a touch starts and returns here when it ends.' })
    base: Node | null = null;

    @property({ type: Node, tooltip: 'Child of base that follows the thumb.' })
    knob: Node | null = null;

    @property({ tooltip: 'How far the knob moves from the center of the base, in pixels.' })
    radiusPixels = 64;

    @property({ tooltip: 'Distance from the center of the base, in pixels, that still points nowhere.' })
    deadZonePixels = 16;

    private transform: UITransform | null = null;
    private homeX = 0;
    private homeY = 0;
    private tracking = false;
    // getID() is typed number | null, so `tracking`, not a null id, says whether a touch is being followed.
    private touchId: number | null = null;
    private direction = CENTERED;
    // Reused for every touch event, so dragging allocates only each reading.
    private readonly uiLocation = new Vec2();
    private readonly worldPoint = new Vec3();
    private readonly localPoint = new Vec3();

    onLoad(): void {
        this.transform = this.getComponent(UITransform);
        const { base, knob, radiusPixels, deadZonePixels } = this;
        if (!this.transform || !base || !knob || base.parent !== this.node || knob.parent !== base) {
            throw new Error(`TouchStick on "${this.node.name}" needs a base child with a knob child.`);
        }
        if (!Number.isFinite(radiusPixels) || radiusPixels <= 0 || !(deadZonePixels >= 0 && deadZonePixels < radiusPixels)) {
            throw new Error(`TouchStick on "${this.node.name}" needs a positive radius and a dead zone from 0 up to the radius; `
                + `received radius ${radiusPixels} and dead zone ${deadZonePixels}.`);
        }
        this.homeX = base.position.x;
        this.homeY = base.position.y;
    }

    onEnable(): void {
        this.node.on(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
    }

    onDisable(): void {
        this.node.off(Node.EventType.TOUCH_START, this.onTouchStart, this);
        this.node.off(Node.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.node.off(Node.EventType.TOUCH_END, this.onTouchEnd, this);
        this.node.off(Node.EventType.TOUCH_CANCEL, this.onTouchEnd, this);
        this.letGo();
    }

    onDestroy(): void {
        this.events.clear();
    }

    private onTouchStart(event: EventTouch): void {
        if (this.tracking || !this.base || !this.knob) return;
        this.tracking = true;
        this.touchId = event.getID();
        const point = this.toLocal(event);
        this.base.setPosition(point.x, point.y);
        this.knob.setPosition(0, 0);
    }

    private onTouchMove(event: EventTouch): void {
        if (!this.isTracked(event) || !this.base || !this.knob) return;
        const point = this.toLocal(event);
        const reading = readStick(point.x - this.base.position.x, point.y - this.base.position.y,
            this.radiusPixels, this.deadZonePixels);
        this.knob.setPosition(reading.knobX, reading.knobY);
        this.point(reading.horizontal, reading.vertical);
    }

    private onTouchEnd(event: EventTouch): void {
        if (this.isTracked(event)) this.letGo();
    }

    private letGo(): void {
        this.tracking = false;
        this.touchId = null;
        this.base?.setPosition(this.homeX, this.homeY);
        this.knob?.setPosition(0, 0);
        this.point(0, 0);
    }

    private isTracked(event: EventTouch): boolean {
        return this.tracking && event.getID() === this.touchId;
    }

    /** The touch in this node's space, measured from its anchor. */
    private toLocal(event: EventTouch): Vec3 {
        event.getUILocation(this.uiLocation);
        this.worldPoint.set(this.uiLocation.x, this.uiLocation.y, 0);
        return this.transform ? this.transform.convertToNodeSpaceAR(this.worldPoint, this.localPoint) : this.localPoint;
    }

    private point(horizontal: MovementAxis, vertical: MovementAxis): void {
        if (horizontal === this.direction.horizontal && vertical === this.direction.vertical) return;
        this.direction = horizontal === 0 && vertical === 0 ? CENTERED : { horizontal, vertical };
        this.events.emit(TouchStick.CHANGED, this.direction);
    }
}
