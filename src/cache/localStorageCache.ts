import type { CacheAdapter } from 'peertube-federated-search';

/**
 * Browser `localStorage` + in-memory LRU cache adapter implementing the
 * `CacheAdapter` contract from `peertube-federated-search`.
 */
export function createLocalStorageLruCache<T>(options: {
  prefix: string;
  maxEntries?: number;
}): CacheAdapter<T> {
  const { prefix, maxEntries = 200 } = options;
  const indexKey = `${prefix}lru`;
  const memory = new Map<string, T>();

  const readIndex = (): string[] => {
    try {
      const raw = localStorage.getItem(indexKey);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  };

  const writeIndex = (index: string[]) => {
    try {
      localStorage.setItem(indexKey, JSON.stringify(index));
    } catch {
      // Ignore storage quota errors
    }
  };

  return {
    get(key: string): T | null {
      const hit = memory.get(key);
      if (hit !== undefined) return hit;
      try {
        const raw = localStorage.getItem(`${prefix}${key}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as T;
        memory.set(key, parsed);
        return parsed;
      } catch {
        return null;
      }
    },

    set(key: string, value: T): void {
      memory.set(key, value);
      try {
        const index = readIndex().filter((k) => k !== key);
        index.push(key);
        while (index.length > maxEntries) {
          const evicted = index.shift();
          if (evicted) {
            localStorage.removeItem(`${prefix}${evicted}`);
            memory.delete(evicted);
          }
        }
        localStorage.setItem(`${prefix}${key}`, JSON.stringify(value));
        writeIndex(index);
      } catch {
        // Ignore storage quota errors
      }
    },

    delete(key: string): void {
      memory.delete(key);
      try {
        localStorage.removeItem(`${prefix}${key}`);
        writeIndex(readIndex().filter((k) => k !== key));
      } catch {
        // Ignore storage errors
      }
    },
  };
}
