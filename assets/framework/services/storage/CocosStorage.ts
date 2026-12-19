import { sys } from 'cc';
import type { StorageAdapter } from './StorageService';

export const cocosStorage: StorageAdapter = {
    getItem: key => sys.localStorage.getItem(key),
    setItem: (key, value) => sys.localStorage.setItem(key, value),
    removeItem: key => sys.localStorage.removeItem(key),
};
