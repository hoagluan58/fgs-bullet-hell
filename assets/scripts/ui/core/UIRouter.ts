import type { Node, Prefab } from 'cc';
import type { AssetHandle } from '../../../framework/services/asset/AssetService';
import { UIService } from '../../../framework/services/ui/UIService';
import { UI_LAYERS } from './UIRoute';
import type { UIHandle, UILayerName, UIRoute } from './UIRoute';
import { bindViewClose } from './UIView';
import type { UIView } from './UIView';

/** Loads a prefab by its path inside assets/resources. The router releases the handle when the view closes. */
export type PrefabLoader = (prefabPath: string) => Promise<AssetHandle<Prefab>>;

// A route whose Data is void opens with no argument; any other needs its data.
type OpenArgs<Data> = [Data] extends [void] ? [] : [data: Data];

type Outcome = { readonly result: unknown } | { readonly error: unknown };

/** One view from open() until it closes. Types are erased here; open() is the only place that creates entries. */
interface OpenView {
    readonly route: UIRoute<unknown, unknown>;
    readonly data: unknown;
    readonly handle: UIHandle<unknown>;
    readonly settle: (outcome: Outcome) => void;
    view: UIView<unknown, unknown> | null;
    asset: AssetHandle<Prefab> | null;
    closed: boolean;
}

interface Layer {
    readonly node: Node;
    readonly ui: UIService;
}

/**
 * Opens views by route on fixed layers. A view's prefab is loaded when it opens and released when it closes, and
 * each route has at most one open view: opening it again returns the open one. Back dismisses the top view.
 */
export class UIRouter {
    private readonly layers: ReadonlyMap<UILayerName, Layer>;
    private readonly loadPrefab: PrefabLoader;
    // In opening order, so the last entry on a layer is the one drawn on top.
    private readonly entries: OpenView[] = [];
    private disposed = false;

    constructor(layerNodes: Readonly<Record<UILayerName, Node>>, loadPrefab: PrefabLoader) {
        this.layers = new Map(UI_LAYERS.map(name => [name, { node: layerNodes[name], ui: new UIService(layerNodes[name]) }]));
        this.loadPrefab = loadPrefab;
    }

    /** Opens the route's view with data (none for a route without data), or returns the handle of the one already open. */
    open<Data, Result>(route: UIRoute<Data, Result>, ...[data]: OpenArgs<Data>): UIHandle<Result> {
        if (this.disposed) throw new Error(`Cannot open "${route.prefabPath}": the UI router has shut down.`);
        const existing = this.entries.find(entry => entry.route === route);
        // A route object always has the same Result type, so its existing handle has this one.
        if (existing) return existing.handle as UIHandle<Result>;
        let settle: (outcome: Outcome) => void = () => {};
        const result = new Promise<Result | undefined>((resolve, reject) => {
            settle = outcome => 'error' in outcome ? reject(outcome.error) : resolve(outcome.result as Result | undefined);
        });
        const entry: OpenView = {
            route, data, settle, view: null, asset: null, closed: false,
            handle: { result, close: () => this.finish(entry, { result: undefined }) },
        };
        this.entries.push(entry);
        this.loadPrefab(route.prefabPath).then(asset => this.show(entry, asset), error => this.finish(entry, { error }));
        return entry.handle as UIHandle<Result>;
    }

    /** Dismisses the top view if it allows Back. Returns whether a view was open to receive Back. */
    back(): boolean {
        const top = this.topShownEntry();
        if (!top?.view) return false;
        if (top.view.closesOnBack) this.finish(top, { result: undefined });
        return true;
    }

    /** Dismisses every view and refuses new ones. Safe to repeat. */
    dispose(): void {
        this.disposed = true;
        for (const entry of Array.from(this.entries).reverse()) this.finish(entry, { result: undefined });
    }

    private show(entry: OpenView, asset: AssetHandle<Prefab>): void {
        entry.asset = asset;
        if (entry.closed) {
            asset.release();
            return;
        }
        const layer = this.layerOf(entry);
        const { prefabPath, view: viewType } = entry.route;
        try {
            const view = layer.ui.mount(asset.asset, root => root.getComponent(viewType));
            if (!view) throw new Error(`UI prefab "${prefabPath}" could not be mounted; its root needs ${viewType.name}.`);
            entry.view = view;
            // Prefabs keep whatever layer they were saved with; the layer's camera draws only its own.
            setLayerRecursively(view.node, layer.node.layer);
            bindViewClose(view, result => this.finish(entry, { result }));
            layer.ui.open(view.node);
            view.onOpen(entry.data);
        } catch (error) {
            this.finish(entry, { error });
        }
    }

    // Removes the view and releases its prefab before telling the opener, so the opener sees it gone.
    private finish(entry: OpenView, outcome: Outcome): void {
        if (entry.closed) return;
        entry.closed = true;
        this.entries.splice(this.entries.indexOf(entry), 1);
        const view = entry.view;
        try {
            if (view) {
                bindViewClose(view, null);
                view.onClose();
            }
        } finally {
            if (view) this.layerOf(entry).ui.unmount(view.node);
            entry.asset?.release();
            entry.settle(outcome);
        }
    }

    private topShownEntry(): OpenView | null {
        let top: OpenView | null = null;
        for (const entry of this.entries) {
            if (!entry.view) continue;
            // Later entries on the same layer are drawn above earlier ones.
            if (!top || UI_LAYERS.indexOf(entry.route.layer) >= UI_LAYERS.indexOf(top.route.layer)) top = entry;
        }
        return top;
    }

    private layerOf(entry: OpenView): Layer {
        const layer = this.layers.get(entry.route.layer);
        if (!layer) throw new Error(`Unknown UI layer "${entry.route.layer}".`);
        return layer;
    }
}

function setLayerRecursively(node: Node, layer: number): void {
    node.layer = layer;
    for (const child of node.children) setLayerRecursively(child, layer);
}
