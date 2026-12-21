// Where the browser keeps its data. Normal / offroad mode: this computer (localStorage).
// Military mode: memory only, so nothing is ever written to disk and it's gone when you leave.

export interface Store {
  read<T>(key: string, fallback: T): T;
  write(key: string, value: unknown): void;
}

export function createStore(prefix: string, persistent: boolean): Store {
  if (!persistent) {
    const memory = new Map<string, unknown>();
    return {
      read: <T,>(key: string, fallback: T) => (memory.has(key) ? (memory.get(key) as T) : fallback),
      write: (key, value) => void memory.set(key, value),
    };
  }
  return {
    read<T>(key: string, fallback: T): T {
      try {
        const raw = localStorage.getItem(prefix + key);
        return raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        return fallback;
      }
    },
    write(key, value) {
      try {
        localStorage.setItem(prefix + key, JSON.stringify(value));
      } catch {
        // storage full or unavailable: keep working in memory
      }
    },
  };
}
