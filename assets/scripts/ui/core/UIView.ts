import { Component } from 'cc';

type CloseRequest = (result: unknown) => void;

// Filled only by UIRouter through bindViewClose, so a view always closes through the router that opened it.
const closeRequests = new WeakMap<Component, CloseRequest>();

/**
 * Base for every screen, popup and overlay that UIRouter opens. Data is what the opener passes to open(); Result is
 * what the view hands back when it closes itself. A view that is dismissed instead (by Back, by its opener, or
 * because the router shut down) gives its opener undefined.
 */
export abstract class UIView<Data = void, Result = void> extends Component {
    /** Whether Back and Escape dismiss this view. Return false for views that need an explicit choice. */
    get closesOnBack(): boolean { return true; }

    /** Called each time the view opens, after onLoad, with the opener's data. */
    onOpen(data: Data): void {}

    /** Called once just before the view is removed, however it closes. */
    onClose(): void {}

    /** Closes this view and gives the opener the result. Does nothing once the view has closed. */
    protected close(result?: Result): void {
        closeRequests.get(this)?.(result);
    }
}

/** For UIRouter only: sends a view's close() to the router entry that opened it, or disconnects it with null. */
export function bindViewClose(view: Component, request: CloseRequest | null): void {
    if (request) closeRequests.set(view, request);
    else closeRequests.delete(view);
}
