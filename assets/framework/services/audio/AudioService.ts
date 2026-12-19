import type { Node } from 'cc';
import { MusicPlayer } from './MusicPlayer';
import { SoundEffects, type SoundEffectsOptions } from './SoundEffects';

/**
 * Sound effects (sfx) and background music (bgm) on one host node.
 * Use sfx and bgm for their own clips, volumes and playback. Use this class for what applies to both.
 */
export class AudioService<Cue extends string> {
    readonly sfx: SoundEffects<Cue>;
    readonly bgm: MusicPlayer;

    constructor(host: Node, options?: SoundEffectsOptions) {
        this.sfx = new SoundEffects(host, options);
        this.bgm = new MusicPlayer(host);
    }

    /** Pausing stops the effects and pauses the music. Resuming continues the music from the same position. */
    setPaused(paused: boolean): void {
        this.sfx.setPaused(paused);
        this.bgm.setPaused(paused);
    }

    setMuted(muted: boolean): void {
        this.sfx.setMuted(muted);
        this.bgm.setMuted(muted);
    }

    stopAll(): void {
        this.sfx.stop();
        this.bgm.stop();
    }

    /** Stops everything, removes every source and releases every clip. */
    clear(): void {
        this.sfx.clear();
        this.bgm.stop();
    }
}
