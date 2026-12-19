export const CUE_DEFINITIONS = {
    playerShot: { category: 'shot', gain: 0.3, intervalSeconds: 0 },
    enemyShot: { category: 'shot', gain: 0.45, intervalSeconds: 0.1 },
    dash: { category: 'combat', gain: 0.8, intervalSeconds: 0 },
    playerHurt: { category: 'combat', gain: 1, intervalSeconds: 0 },
    enemyHurt: { category: 'combat', gain: 0.25, intervalSeconds: 0.08 },
    enemyDestroyed: { category: 'combat', gain: 0.55, intervalSeconds: 0.1 },
    survived: { category: 'result', gain: 0.9, intervalSeconds: 0 },
    defeated: { category: 'result', gain: 0.9, intervalSeconds: 0 },
    confirm: { category: 'ui', gain: 0.5, intervalSeconds: 0 },
} as const;

export type AudioCue = keyof typeof CUE_DEFINITIONS;
// Object.keys widens the keys of this fixed local table to string[].
export const AUDIO_CUES = Object.keys(CUE_DEFINITIONS) as readonly AudioCue[];

export type ShotCue = { [K in AudioCue]: typeof CUE_DEFINITIONS[K]['category'] extends 'shot' ? K : never }[AudioCue];

/** Drops stale/unwanted cues rather than queuing them for an eventual browser gesture or resume. */
export class AudioCuePolicy {
    unlocked = false;
    paused = false;
    ended = false;
    private readonly lastPlayed = new Map<AudioCue, number>();

    allow(cue: AudioCue, elapsedSeconds: number): boolean {
        if (!this.unlocked || this.paused) return false;
        const { category, intervalSeconds } = CUE_DEFINITIONS[cue];
        if (this.ended && (category === 'combat' || category === 'shot')) return false;
        if (intervalSeconds > 0) {
            const previous = this.lastPlayed.get(cue);
            if (previous !== undefined && elapsedSeconds - previous < intervalSeconds) return false;
            this.lastPlayed.set(cue, elapsedSeconds);
        }
        return true;
    }
}
