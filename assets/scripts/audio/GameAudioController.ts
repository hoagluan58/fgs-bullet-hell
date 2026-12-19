import { _decorator, AudioClip, Component, error, input, Input, JsonAsset, Node, sys } from 'cc';
import { AssetService } from '../../framework/services/asset/AssetService';
import { AudioService } from '../../framework/services/audio/AudioService';
import { LifecycleService } from '../../framework/services/lifecycle/LifecycleService';
import { CombatController } from '../combat/CombatController';
import { HealthController } from '../combat/HealthController';
import type { DamageResult } from '../combat/HealthModel';
import { EnemySpawnController } from '../enemy/EnemySpawnController';
import { MatchController } from '../match/MatchController';
import type { MatchResult } from '../match/MatchController';
import { PlayerDash } from '../player/abilities/PlayerDash';
import { AUDIO_CUES, AudioCuePolicy, CUE_DEFINITIONS } from './AudioCuePolicy';
import { SHOT_CUES, ShotSound } from './ShotSound';
import type { AudioCue } from './AudioCuePolicy';

const { ccclass, property } = _decorator;
const VOICES_PER_CUE = 2;
const MUSIC_VOLUME = 0.3;
const SFX_VOLUME = 0.8;

/** Scene-owned feedback. Actors and pooled nodes never own playing sources or retain this service. */
@ccclass('GameAudioController')
export class GameAudioController extends Component {
    @property(CombatController)
    combat: CombatController | null = null;

    @property(MatchController)
    match: MatchController | null = null;

    private static current: GameAudioController | null = null;
    // Browser activation belongs to this application session and survives destruction of a scene host.
    private static browserActivated = false;

    /** Plays a configured cue on the active scene host when ready. */
    static play(cue: AudioCue): void { GameAudioController.current?.play(cue); }

    static playConfirm(): void { GameAudioController.current?.playConfirm(); }

    /** For a control that handles touches itself: in Cocos, a touch a node handles never reaches the global listeners. */
    static enableSound(): void { GameAudioController.current?.enableSound(); }

    private readonly assets = new AssetService();
    private readonly subscriptions: (() => void)[] = [];
    private audio: AudioService<AudioCue> | null = null;
    private readonly policy = new AudioCuePolicy();
    private readonly lifecycle = new LifecycleService();
    private elapsedSeconds = 0;
    // Bounded by the enemy pools (maxEnemies per prefab), not by the number of lives played.
    private readonly enemies = new Set<Node>();
    private unsubscribeMatch: (() => void) | null = null;
    private unsubscribeLifecycle: (() => void) | null = null;

    onLoad(): void {
        const combat = this.combat;
        const match = this.match;
        const player = combat?.player;
        if (!combat || !match || !player || !player.getComponent(HealthController)
            || !combat.getComponent(EnemySpawnController)) {
            throw new Error('GameAudioController requires combat with its player and enemy spawner, and a match.');
        }
        this.audio = new AudioService(this.node, { voices: VOICES_PER_CUE });
        this.audio.sfx.setVolume(SFX_VOLUME);
        GameAudioController.current = this;
        this.policy.unlocked = !sys.isBrowser || GameAudioController.browserActivated;
        this.audio.bgm.setVolume(MUSIC_VOLUME);
        this.audio.bgm.setPaused(!this.policy.unlocked);
        void this.loadSoundBank(this.audio);
        const health = player.getComponent(HealthController);
        const dash = player.getComponent(PlayerDash);
        const spawner = combat.getComponent(EnemySpawnController);
        if (health) this.subscriptions.push(health.events.on(HealthController.DAMAGED, result => this.onPlayerDamaged(result)));
        if (dash) this.subscriptions.push(dash.events.on(PlayerDash.STARTED, () => this.onDash()));
        this.subscriptions.push(combat.events.on(CombatController.SHOT_FIRED, sound => this.onShot(sound)));
        if (spawner) this.subscriptions.push(spawner.events.on(EnemySpawnController.SPAWNED, enemy => this.onEnemySpawned(enemy)));
        this.unsubscribeLifecycle = this.lifecycle.subscribe(paused => this.setPaused(paused));
        this.unsubscribeMatch = match.onEnded(result => this.onEnded(result));
        if (match.result) this.onEnded(match.result);
    }

    private async loadSoundBank(service: AudioService<AudioCue>): Promise<void> {
        try {
            const handle = await this.assets.load('config/sound-bank', JsonAsset);
            try {
                if (this.audio !== service) return;
                const bank: unknown = handle.asset.json;
                if (!isClipMap(bank)) {
                    error('sound-bank.json must map cue names to resource paths.');
                    return;
                }
                void this.loadMusic(service, bank.gameplayMusic);
                for (const cue of AUDIO_CUES) {
                    const path = bank[cue];
                    if (typeof path !== 'string' || !/^sfx\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(path)) {
                        error(`Invalid sound-bank path for "${cue}". Expected an extensionless sfx/ resource path.`);
                        continue;
                    }
                    void this.loadCue(service, cue, path);
                }
            } finally {
                handle.release();
            }
        } catch (failure) {
            if (this.audio === service) error('Could not load sound-bank.json.', failure);
        }
    }

    private async loadCue(service: AudioService<AudioCue>, cue: AudioCue, path: string): Promise<void> {
        try {
            const handle = await this.assets.load(path, AudioClip);
            try {
                if (this.audio === service) service.sfx.setClip(cue, handle.asset, CUE_DEFINITIONS[cue].gain);
            } finally {
                // SoundEffects retains its own reference while the cue is registered.
                handle.release();
            }
        } catch (failure) {
            if (this.audio === service) error(`Could not load sound "${cue}" from "${path}".`, failure);
        }
    }

    private async loadMusic(service: AudioService<AudioCue>, path: unknown): Promise<void> {
        if (typeof path !== 'string' || !/^music\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(path)) {
            error('sound-bank.gameplayMusic must be an extensionless music/ resource path.');
            return;
        }
        try {
            const handle = await this.assets.load(path, AudioClip);
            try {
                if (this.audio === service && !this.policy.ended) service.bgm.play(handle.asset, { loop: true });
            } finally {
                // MusicPlayer retains its own reference until the track stops.
                handle.release();
            }
        } catch (failure) {
            if (this.audio === service && !this.policy.ended) error('Could not load gameplay music from ' + path, failure);
        }
    }

    onEnable(): void {
        this.lifecycle.start();
        this.setPaused(this.lifecycle.paused);
        input.on(Input.EventType.MOUSE_UP, this.enableSound, this);
        input.on(Input.EventType.TOUCH_END, this.enableSound, this);
    }

    onDisable(): void {
        input.off(Input.EventType.MOUSE_UP, this.enableSound, this);
        input.off(Input.EventType.TOUCH_END, this.enableSound, this);
        this.lifecycle.stop();
        this.setPaused(true);
    }

    update(deltaSeconds: number): void { this.elapsedSeconds += deltaSeconds; }

    /** Called synchronously from a pointer/touch release or a UI button. Never replays dropped cues. */
    enableSound(): void {
        if (!this.enabledInHierarchy || !this.audio || this.policy.unlocked) return;
        if (sys.isBrowser) GameAudioController.browserActivated = true;
        this.policy.unlocked = true;
        this.audio.bgm.setPaused(this.policy.paused);
    }

    /** UI may confirm after the match has ended. A first click also activates browser audio. */
    playConfirm(): void {
        this.enableSound();
        this.play('confirm');
    }

    onDestroy(): void {
        if (GameAudioController.current === this) GameAudioController.current = null;
        this.onDisable();
        this.unsubscribeMatch?.();
        this.unsubscribeLifecycle?.();
        for (const unsubscribe of this.subscriptions.splice(0)) unsubscribe();
        this.assets.dispose();
        this.enemies.clear();
        this.audio?.clear();
        this.audio = null;
    }

    private play(cue: AudioCue): void {
        if (!this.enabledInHierarchy || !this.audio) return;
        if (this.policy.allow(cue, this.elapsedSeconds)) this.audio.sfx.play(cue);
    }

    private onShot(sound: ShotSound): void { this.play(SHOT_CUES[sound]); }
    private onDash(): void { this.play('dash'); }
    private onPlayerDamaged(result: DamageResult): void { if (!result.died) this.play('playerHurt'); }

    private onEnemySpawned(enemy: Node): void {
        if (this.enemies.has(enemy)) return;
        this.enemies.add(enemy);
        const health = enemy.getComponent(HealthController);
        if (health) this.subscriptions.push(health.events.on(HealthController.DAMAGED, result => this.onEnemyDamaged(result)));
    }

    private onEnemyDamaged(result: DamageResult): void {
        this.play(result.died ? 'enemyDestroyed' : 'enemyHurt');
    }

    private onEnded(result: MatchResult): void {
        if (this.policy.ended) return;
        this.policy.ended = true;
        this.audio?.stopAll();
        this.play(result.outcome);
    }

    private setPaused(paused: boolean): void {
        this.policy.paused = paused || !this.enabledInHierarchy;
        this.audio?.sfx.setPaused(this.policy.paused);
        this.audio?.bgm.setPaused(this.policy.paused || !this.policy.unlocked);
    }

}

function isClipMap(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
