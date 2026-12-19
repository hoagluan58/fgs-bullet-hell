import { instantiate, isValid, Node, Prefab, Quat, Vec3 } from 'cc';

export interface PoolOptions {
    readonly maxIdle: number;
    readonly setup?: (node: Node) => void;
    readonly reset?: (node: Node) => void;
}

interface Entry {
    readonly node: Node;
    readonly position: Vec3;
    readonly rotation: Quat;
    readonly scale: Vec3;
}

/** A single prefab pool. Create one instance for each prefab being reused. */
export class PoolService {
    private readonly active = new Map<Node, Entry>();
    private readonly idle: Entry[] = [];
    private readonly maxIdle: number;
    private disposed = false;

    constructor(private readonly prefab: Prefab, private readonly options: PoolOptions) {
        if (!Number.isSafeInteger(options.maxIdle) || options.maxIdle < 0) {
            throw new RangeError('maxIdle must be a nonnegative integer.');
        }
        this.maxIdle = options.maxIdle;
        prefab.addRef();
    }

    spawn(parent: Node): Node {
        if (this.disposed) throw new Error('PoolService has been disposed.');
        if (!isValid(parent, true)) throw new Error('PoolService requires a valid parent.');
        const entry = this.take();
        const { node } = entry;
        this.active.set(node, entry);
        try {
            node.active = false;
            node.layer = parent.layer;
            node.setPosition(entry.position);
            node.setRotation(entry.rotation);
            node.setScale(entry.scale);
            parent.addChild(node);
            this.options.setup?.(node);
            if (this.active.get(node) !== entry || !isValid(node, true)) {
                throw new Error('Pool setup invalidated the node.');
            }
            node.active = true;
            return node;
        } catch (error) {
            this.active.delete(node);
            if (isValid(node, true)) node.destroy();
            throw error;
        }
    }

    recycle(node: Node): boolean {
        const entry = this.active.get(node);
        if (!entry) return false;
        this.active.delete(node);
        if (!isValid(node, true)) return false;
        try {
            node.active = false;
            this.options.reset?.(node);
            if (!isValid(node, true)) return true;
            node.removeFromParent();
            if (this.disposed || this.idle.length >= this.maxIdle) node.destroy();
            else this.idle.push(entry);
            return true;
        } catch (error) {
            if (isValid(node, true)) node.destroy();
            throw error;
        }
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        try {
            for (const { node } of this.idle) if (isValid(node, true)) node.destroy();
            for (const node of this.active.keys()) {
                if (!isValid(node, true)) continue;
                node.active = false;
                node.destroy();
            }
        } finally {
            this.idle.length = 0;
            this.active.clear();
            this.prefab.decRef();
        }
    }

    private take(): Entry {
        for (let entry = this.idle.pop(); entry; entry = this.idle.pop()) {
            if (isValid(entry.node, true)) return entry;
        }
        const node = instantiate(this.prefab);
        return { node, position: node.position.clone(), rotation: node.rotation.clone(), scale: node.scale.clone() };
    }
}
