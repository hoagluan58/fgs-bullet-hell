import { director } from 'cc';

export type SceneProgress = (finished: number, total: number) => void;
export type SceneResult =
    | { status: 'ok' | 'busy' | 'disposed' }
    | { status: 'error'; error: unknown };

export class SceneService {
    private disposed = false;
    private finish: ((result: SceneResult) => void) | undefined;

    preload(name: string, progress?: SceneProgress): Promise<SceneResult> {
        return this.run(finish => {
            director.preloadScene(name, (finished, total) => {
                if (this.finish === finish) progress?.(finished, total);
            }, error => finish(error ? { status: 'error', error } : { status: 'ok' }));
        });
    }

    load(name: string): Promise<SceneResult> {
        return this.run(finish => {
            const started = director.loadScene(name, error => finish(error ? { status: 'error', error } : { status: 'ok' }));
            if (!started) finish({ status: 'error', error: new Error(`Could not start loading scene "${name}".`) });
        });
    }

    dispose(): void {
        this.disposed = true;
        this.finish?.({ status: 'disposed' });
    }

    private run(start: (finish: (result: SceneResult) => void) => void): Promise<SceneResult> {
        if (this.disposed) return Promise.resolve({ status: 'disposed' });
        if (this.finish) return Promise.resolve({ status: 'busy' });
        return new Promise(resolve => {
            const finish = (result: SceneResult): void => {
                if (this.finish !== finish) return;
                this.finish = undefined;
                resolve(result);
            };
            this.finish = finish;
            try {
                start(finish);
            } catch (error) {
                finish({ status: 'error', error });
            }
        });
    }
}
