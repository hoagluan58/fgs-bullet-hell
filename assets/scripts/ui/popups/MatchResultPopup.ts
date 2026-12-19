import { _decorator, Button, isValid } from 'cc';
import { UIView } from '../core/UIView';

const { ccclass, property } = _decorator;

/** What the player chose on an end-of-match popup. */
export type MatchResultChoice = 'restart';

export interface MatchResultData {
    readonly onConfirm: () => void;
}

/**
 * View for an end-of-match popup. Its title and message are set in each prefab; it closes with 'restart' when the
 * Restart button is clicked, and knows nothing about the match.
 */
@ccclass('MatchResultPopup')
export class MatchResultPopup extends UIView<MatchResultData | undefined, MatchResultChoice> {
    @property(Button)
    restartButton: Button | null = null;

    private onConfirm: (() => void) | null = null;

    onOpen(data?: MatchResultData): void { this.onConfirm = data?.onConfirm ?? null; }
    onClose(): void { this.onConfirm = null; }

    // The match is over and frozen behind the popup, so Back has nothing to return to.
    get closesOnBack(): boolean { return false; }

    onLoad(): void {
        if (!this.restartButton) throw new Error(`MatchResultPopup on "${this.node.name}" is missing its restartButton.`);
        this.restartButton.node.on(Button.EventType.CLICK, this.onRestartClicked, this);
    }

    onDestroy(): void {
        const buttonNode = this.restartButton?.node;
        // Destroying the popup destroys the button, a child, before this component; its listeners went with it.
        if (buttonNode && isValid(buttonNode)) buttonNode.off(Button.EventType.CLICK, this.onRestartClicked, this);
    }

    private onRestartClicked(): void {
        this.onConfirm?.();
        this.close('restart');
    }
}
