import { Component, instantiate, isValid, Node, Prefab } from 'cc';

export class UIService {
    private readonly panels = new Map<Node, Prefab>();
    private readonly stack: Node[] = [];

    constructor(private readonly layer: Node) {}

    mount<View extends Component>(prefab: Prefab, resolve: (node: Node) => View | null): View | null {
        if (!prefab.data || !isValid(this.layer, true)) return null;
        const node = instantiate(prefab);
        let view: View | null;
        try {
            view = resolve(node);
        } catch (error) {
            node.destroy();
            throw error;
        }
        if (!view) {
            node.destroy();
            return null;
        }
        node.active = false;
        prefab.addRef();
        this.layer.addChild(node);
        this.panels.set(node, prefab);
        return view;
    }

    open(node: Node): boolean {
        if (!this.panels.has(node) || !isValid(node, true)) return false;
        if (this.stack.indexOf(node) >= 0) return true;
        this.stack.push(node);
        node.setSiblingIndex(this.layer.children.length - 1);
        node.active = true;
        return true;
    }

    close(node: Node): boolean {
        const index = this.stack.indexOf(node);
        if (index < 0) return false;
        this.stack.splice(index, 1);
        if (isValid(node, true)) node.active = false;
        return true;
    }

    back(): boolean {
        const node = this.stack[this.stack.length - 1];
        return node ? this.close(node) : false;
    }

    unmount(node: Node): void {
        const prefab = this.panels.get(node);
        if (!prefab) return;
        this.panels.delete(node);
        this.close(node);
        if (isValid(node, true)) {
            node.active = false;
            node.destroy();
        }
        prefab.decRef();
    }

    clear(): void {
        for (const node of this.panels.keys()) this.unmount(node);
    }
}
