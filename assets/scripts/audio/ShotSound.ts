import type { ShotCue } from './AudioCuePolicy';

// Numeric values are serialized on weapon prefabs by the Creator Inspector.
export enum ShotSound { SmallLaser = 0, LargeLaser = 1 }
export const SHOT_CUES: Readonly<Record<ShotSound, ShotCue>> = {
    [ShotSound.SmallLaser]: 'playerShot',
    [ShotSound.LargeLaser]: 'enemyShot',
};
