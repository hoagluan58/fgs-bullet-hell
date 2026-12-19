import { _decorator, Component, error } from 'cc';
import { MatchController } from '../../match/MatchController';
import type { MatchResult } from '../../match/MatchController';
import type { MatchOutcome } from '../../match/MatchModel';
import { UIRoot } from '../core/UIRoot';
import type { UIHandle, UIRoute } from '../core/UIRoute';
import type { UIRouter } from '../core/UIRouter';
import type { MatchResultChoice } from './MatchResultPopup';
import { UIRoutes } from '../UIRoutes';
import { GameAudioController } from '../../audio/GameAudioController';
import type { MatchResultData } from './MatchResultPopup';

const { ccclass, property } = _decorator;

// A record, so adding an outcome fails to compile until it has a popup.
const POPUP_BY_OUTCOME: Readonly<Record<MatchOutcome, UIRoute<MatchResultData | undefined, MatchResultChoice>>> = {
    survived: UIRoutes.matchSurvived,
    defeated: UIRoutes.matchDefeated,
};

/** Opens the popup for the match's outcome when it ends, and restarts the match when the player chooses to. */
@ccclass('MatchResultController')
export class MatchResultController extends Component {
    @property(MatchController)
    match: MatchController | null = null;

    private router: UIRouter | null = null;
    private popup: UIHandle<MatchResultChoice> | null = null;
    private unsubscribe: (() => void) | null = null;

    onLoad(): void {
        if (!this.match) throw new Error(`MatchResultController on "${this.node.name}" is missing its match reference.`);
    }

    start(): void {
        const match = this.match;
        if (!match) return;
        this.router = UIRoot.router;
        this.unsubscribe = match.onEnded(result => this.show(result));
        if (match.result) this.show(match.result);
    }

    // The popup lives on the persistent UI root, so close it if this scene goes away first.
    onDestroy(): void {
        this.unsubscribe?.();
        this.unsubscribe = null;
        this.popup?.close();
        this.popup = null;
    }

    private show(result: MatchResult): void {
        const match = this.match;
        if (!match || !this.router) return;
        this.popup = this.router.open(POPUP_BY_OUTCOME[result.outcome], { onConfirm: GameAudioController.playConfirm });
        this.popup.result.then(choice => {
            if (choice === 'restart') match.restart();
        }, reason => error('Could not show the match result popup.', reason));
    }
}
