import type { UIView } from './UIView';

/**
 * Screen layers, bottom to top. A view on a higher layer always draws over lower ones and receives Back first.
 * screen: full-screen menus; popup: dialogs over them; overlay: loading and other blocking states.
 * Each scene's own HUD draws below all of them.
 */
export const UI_LAYERS = ['screen', 'popup', 'overlay'] as const;
export type UILayerName = typeof UI_LAYERS[number];

/** Where a view's prefab is and which layer it opens on. Declare one per view in UIRoutes. */
export interface UIRoute<Data, Result> {
    /** Path of the prefab inside assets/resources, without the extension. Loaded when the view first opens. */
    readonly prefabPath: string;
    readonly layer: UILayerName;
    /** The view component on the prefab's root. */
    readonly view: new () => UIView<Data, Result>;
}

export interface UIHandle<Result> {
    /**
     * Settles once, when the view closes: with the view's result, with undefined if it was dismissed, or with an
     * error if it could not open.
     */
    readonly result: Promise<Result | undefined>;
    /** Dismisses the view, or cancels it while it is still loading. Safe to repeat. */
    close(): void;
}
