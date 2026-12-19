import { AudioClip, AudioSource, Node } from 'cc';

export interface SoundEffectsOptions {
    /** How many copies of one cue can sound at once. Another play then restarts the copy that started first. */
    readonly voices?: number;
}

interface Cue {
    readonly clip: AudioClip;
    readonly gain: number;
    /** Ordered from the least to the most recently played. */
    readonly voices: AudioSource[];
}

/**
 * Short cues, each with its own clip, on sources added to the host node.
 * Repeats of a cue overlap instead of cutting each other off. Sources are added only when a repeat needs one.
 * AudioSource.playOneShot is not used because stop() cannot end its sounds in Creator 3.7.4.
 */
export class SoundEffects<CueName extends string> {
    private volume = 1;
    private muted = false;
    private paused = false;
    private readonly cues = new Map<CueName, Cue>();
    private readonly maxVoices: number;

    constructor(private readonly host: Node, { voices = 3 }: SoundEffectsOptions = {}) {
        if (!Number.isSafeInteger(voices) || voices < 1) throw new RangeError('voices must be a positive integer.');
        this.maxVoices = voices;
    }

    /** Ignores values that are not finite numbers and limits the rest to 0–1. */
    setVolume(volume: number): void {
        if (!Number.isFinite(volume)) return;
        this.volume = Math.min(1, Math.max(0, volume));
        this.refreshVolume();
    }

    setMuted(muted: boolean): void {
        this.muted = muted;
        this.refreshVolume();
    }

    /** Replaces the cue's clip and relative gain (0–1). null removes it, so playing it does nothing. */
    setClip(cue: CueName, clip: AudioClip | null, gain = 1): void {
        if (!Number.isFinite(gain) || gain < 0 || gain > 1) throw new RangeError('Cue gain must be finite and between 0 and 1.');
        const previous = this.cues.get(cue);
        if (previous?.clip === clip && previous.gain === gain) return;
        if (previous) this.release(previous);
        this.cues.delete(cue);
        if (!clip) return;
        clip.addRef();
        this.cues.set(cue, { clip, gain, voices: [this.createVoice(clip, gain)] });
    }

    play(cue: CueName): void {
        const entry = this.cues.get(cue);
        if (!entry || this.paused) return;
        this.takeVoice(entry).play();
    }

    stop(): void {
        for (const { voices } of this.cues.values()) {
            for (const voice of voices) voice.stop();
        }
    }

    /** Pausing stops every cue, and plays are ignored until resumed. Short effects are not resumed. */
    setPaused(paused: boolean): void {
        this.paused = paused;
        if (paused) this.stop();
    }

    /** Stops and removes every cue, and releases its clip. */
    clear(): void {
        for (const entry of this.cues.values()) this.release(entry);
        this.cues.clear();
    }

    /** Picks an idle copy, then adds one up to the limit, then restarts the copy that started first. */
    private takeVoice({ clip, gain, voices }: Cue): AudioSource {
        let index = voices.findIndex(voice => voice.state !== AudioSource.AudioState.PLAYING);
        if (index < 0 && voices.length < this.maxVoices) index = voices.push(this.createVoice(clip, gain)) - 1;
        if (index < 0) index = 0;
        const [voice] = voices.splice(index, 1);
        voices.push(voice);
        return voice;
    }

    private createVoice(clip: AudioClip, gain: number): AudioSource {
        const voice = this.host.addComponent(AudioSource);
        voice.playOnAwake = false;
        voice.volume = this.muted ? 0 : this.volume * gain;
        voice.clip = clip;
        return voice;
    }

    private refreshVolume(): void {
        const volume = this.muted ? 0 : this.volume;
        for (const { voices, gain } of this.cues.values()) {
            for (const voice of voices) voice.volume = volume * gain;
        }
    }

    private release({ clip, voices }: Cue): void {
        for (const voice of voices) {
            voice.stop();
            // Clearing the clip invalidates any pending player load in Creator 3.7.
            voice.clip = null;
            voice.destroy();
        }
        clip.decRef();
    }
}
