import { AudioClip, AudioSource, Node, Tween, tween } from 'cc';

export interface MusicOptions {
    readonly loop?: boolean;
    /** Seconds to rise from silence to full volume. Pausing holds the fade, and resuming continues it. */
    readonly fadeInSeconds?: number;
}

/** One music track on a source added to the host node. Pausing keeps the track's position. */
export class MusicPlayer {
    private volume = 1;
    private muted = false;
    private paused = false;
    private source: AudioSource | null = null;
    private started = false;
    private readonly fade = { gain: 1 };
    private fadeInSeconds = 0;
    private fadeTween: Tween<{ gain: number }> | null = null;

    constructor(private readonly host: Node) {}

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

    /** Replaces the current track. While paused, the track waits and starts on resume. */
    play(clip: AudioClip, { loop = true, fadeInSeconds = 0 }: MusicOptions = {}): void {
        this.stop();
        const source = this.host.addComponent(AudioSource);
        source.playOnAwake = false;
        source.loop = loop;
        clip.addRef();
        source.clip = clip;
        this.source = source;
        this.host.on(AudioSource.EventType.STARTED, this.onStarted, this);
        if (Number.isFinite(fadeInSeconds) && fadeInSeconds > 0) {
            this.fadeInSeconds = fadeInSeconds;
            this.fade.gain = 0;
        }
        this.refreshVolume();
        if (!this.paused) this.startPlayback();
    }

    /** Stops and removes the track, and releases its clip. */
    stop(): void {
        this.fadeTween?.stop();
        this.fadeTween = null;
        this.fadeInSeconds = 0;
        this.fade.gain = 1;
        const source = this.source;
        this.source = null;
        this.started = false;
        if (!source) return;
        this.host.off(AudioSource.EventType.STARTED, this.onStarted, this);
        const clip = source.clip;
        source.stop();
        // Clearing the clip invalidates any pending player load in Creator 3.7.
        source.clip = null;
        source.destroy();
        clip?.decRef();
    }

    setPaused(paused: boolean): void {
        if (this.paused === paused) return;
        this.paused = paused;
        if (paused) {
            this.fadeTween?.stop();
            this.fadeTween = null;
            this.source?.pause();
        } else if (this.source) {
            // A track that has not started yet, for example while its clip loads, starts here.
            if (!this.started || this.source.state === AudioSource.AudioState.PAUSED) this.startPlayback();
        }
    }

    private onStarted(source: AudioSource): void {
        if (source === this.source) this.started = true;
    }

    private startPlayback(): void {
        const remaining = this.fadeInSeconds * (1 - this.fade.gain);
        if (remaining > 0) {
            this.fadeTween = tween(this.fade).to(remaining, { gain: 1 }, {
                onUpdate: () => this.refreshVolume(),
            }).call(() => { this.fadeTween = null; }).start();
        }
        this.source?.play();
    }

    private refreshVolume(): void {
        if (this.source) this.source.volume = this.muted ? 0 : this.volume * this.fade.gain;
    }
}
