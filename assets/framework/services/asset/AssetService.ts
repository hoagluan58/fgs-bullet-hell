import { Asset, assetManager, resources, type AssetManager } from 'cc';

export interface AssetHandle<Value extends Asset> {
    readonly asset: Value;
    release(): void;
}

type AssetType<Value extends Asset> = new () => Value;

export class AssetService {
    private disposed = false;
    private readonly pending = new Map<string, Map<AssetType<Asset>, Promise<Asset>>>();
    private readonly bundles = new Map<string, Promise<AssetManager.Bundle>>();

    async load<Value extends Asset>(path: string, type: AssetType<Value>, bundle?: string): Promise<AssetHandle<Value>> {
        this.checkActive();
        const key = JSON.stringify([bundle, path]);
        const requests = this.pending.get(key) ?? new Map<AssetType<Asset>, Promise<Asset>>();
        this.pending.set(key, requests);
        let request = requests.get(type);
        if (!request) {
            request = (async () => {
                try {
                    const source = await this.getBundle(bundle);
                    this.checkActive();
                    return await new Promise<Value>((resolve, reject) => {
                        source.load(path, type, (error, asset) => error ? reject(error) : resolve(asset));
                    });
                } finally {
                    requests.delete(type);
                    if (requests.size === 0) this.pending.delete(key);
                }
            })();
            requests.set(type, request);
        }
        const asset = await request;
        this.checkActive();
        if (!(asset instanceof type)) throw new Error(`Unexpected asset type for "${path}".`);
        asset.addRef();
        let released = false;
        return { asset, release: () => {
            if (released) return;
            released = true;
            asset.decRef();
        } };
    }

    async preload<Value extends Asset>(path: string, type: AssetType<Value>, bundle?: string): Promise<void> {
        this.checkActive();
        const source = await this.getBundle(bundle);
        this.checkActive();
        await new Promise<void>((resolve, reject) => {
            source.preload(path, type, error => error ? reject(error) : resolve());
        });
        this.checkActive();
    }

    dispose(): void {
        this.disposed = true;
    }

    private checkActive(): void {
        if (this.disposed) throw new Error('AssetService has been disposed.');
    }

    private getBundle(name?: string): Promise<AssetManager.Bundle> {
        if (name === undefined) return Promise.resolve(resources);
        const loaded = assetManager.getBundle(name);
        if (loaded) return Promise.resolve(loaded);
        const pending = this.bundles.get(name);
        if (pending) return pending;
        const request = new Promise<AssetManager.Bundle>((resolve, reject) => {
            assetManager.loadBundle(name, (error, bundle) => error ? reject(error) : resolve(bundle));
        });
        // Share the request while it runs. A failed bundle can then be requested again.
        const forget = (): void => { this.bundles.delete(name); };
        request.then(forget, forget);
        this.bundles.set(name, request);
        return request;
    }
}
