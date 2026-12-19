import { _decorator, Component, Node } from 'cc';
import { angleDegrees, turnTowardsDegrees } from '../../fx/Facing';
import { EnemyController } from '../EnemyController';

const { ccclass, property, requireComponent } = _decorator;

// Ignores sub-pixel jitter, so a chaser resting on the player doesn't twitch.
const MIN_MOVE_PIXELS = 0.01;
const THRUSTER_FLICKER_PER_SECOND = 45;
const THRUSTER_FLICKER_AMOUNT = 0.2;

/**
 * A chaser's look: the art turns to face the way the enemy moved since last frame, and a thruster burns only
 * while it moves. Reads the root's position, which only its movement writes; the art is drawn facing +x.
 * Stops changing when the enemy stops, as when the match ends.
 */
@ccclass('ChaserVisual')
@requireComponent(EnemyController)
export class ChaserVisual extends Component {
    @property({ type: Node, tooltip: 'Art child turned to face the heading. Its art must point along +x.' })
    art: Node | null = null;

    @property({ type: Node, tooltip: 'Child shown, flickering, only while the enemy moves.' })
    thruster: Node | null = null;

    @property({ min: 1, tooltip: 'Fastest the art turns toward a new heading, in degrees per second.' })
    turnDegreesPerSecond = 720;

    private lastX = 0;
    private lastY = 0;
    private hasLastPosition = false;
    private hasFaced = false;
    private flickerSeconds = 0;
    private restingAngle = 0;

    onLoad(): void {
        if (!this.art || !this.thruster) throw new Error(`ChaserVisual on "${this.node.name}" requires its art and thruster children.`);
        this.restingAngle = this.art.angle;
    }

    // Each life starts facing as authored, with the thruster off, as a pooled chaser keeps its last pose.
    onEnable(): void {
        this.hasLastPosition = false;
        this.hasFaced = false;
        this.flickerSeconds = 0;
        if (this.art) this.art.angle = this.restingAngle;
        if (this.thruster) this.thruster.active = false;
    }

    // After movement has run this frame.
    lateUpdate(deltaSeconds: number): void {
        if (!this.art || !this.thruster) return;
        const { x, y } = this.node.position;
        const step = { x: x - this.lastX, y: y - this.lastY };
        const moved = this.hasLastPosition && Math.hypot(step.x, step.y) > MIN_MOVE_PIXELS;
        this.lastX = x; this.lastY = y; this.hasLastPosition = true;
        this.thruster.active = moved;
        if (!moved) return;
        const heading = angleDegrees(step);
        this.art.angle = this.hasFaced
            ? turnTowardsDegrees(this.art.angle, heading, this.turnDegreesPerSecond * deltaSeconds) : heading;
        this.hasFaced = true;
        this.flickerSeconds += Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
        const flicker = 1 + THRUSTER_FLICKER_AMOUNT * Math.sin(this.flickerSeconds * THRUSTER_FLICKER_PER_SECOND);
        // The flame sprite's length runs along its own y axis, whichever way the thruster node is turned.
        this.thruster.setScale(1, flicker, 1);
    }
}
