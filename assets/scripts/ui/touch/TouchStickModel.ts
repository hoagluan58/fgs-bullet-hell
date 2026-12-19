import type { MovementAxis } from '../../player/PlayerModel';

/** Where to draw the knob, relative to the center of the stick, and which way the stick points. */
export interface StickReading {
    readonly knobX: number;
    readonly knobY: number;
    readonly horizontal: MovementAxis;
    readonly vertical: MovementAxis;
}

const SECTOR_RADIANS = Math.PI / 4;

/**
 * Reads a thumb `offsetX`, `offsetY` pixels from the center of a stick, without Cocos. The knob follows the thumb up to
 * `radiusPixels` away. Within `deadZonePixels` of the center, inclusive, the stick points nowhere; beyond it, it points
 * in the nearest of eight directions, the same ones the movement keys give, so touch and keys walk at the same speed.
 */
export function readStick(offsetX: number, offsetY: number, radiusPixels: number, deadZonePixels: number): StickReading {
    const distance = Math.hypot(offsetX, offsetY);
    const knobScale = distance > radiusPixels ? radiusPixels / distance : 1;
    const knobX = offsetX * knobScale;
    const knobY = offsetY * knobScale;
    if (distance <= deadZonePixels) return { knobX, knobY, horizontal: 0, vertical: 0 };
    const angle = Math.round(Math.atan2(offsetY, offsetX) / SECTOR_RADIANS) * SECTOR_RADIANS;
    return { knobX, knobY, horizontal: toAxis(Math.cos(angle)), vertical: toAxis(Math.sin(angle)) };
}

// The cosine and sine of a multiple of 45° are 0, ±0.707 or ±1, give or take roundoff.
function toAxis(component: number): MovementAxis {
    if (component > 0.5) return 1;
    if (component < -0.5) return -1;
    return 0;
}
