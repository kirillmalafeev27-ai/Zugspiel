/** Хранилище игры. В песочнице и приватном режиме localStorage может быть запрещён — тогда помним до перезагрузки. */
export interface Storage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return { get: (k) => map.get(k) ?? null, set: (k, v) => void map.set(k, v) };
}

export function localStorageWith(prefix: string): Storage {
  const spare = memoryStorage();
  return {
    get(key) {
      try {
        return window.localStorage.getItem(prefix + key) ?? spare.get(key);
      } catch {
        return spare.get(key);
      }
    },
    set(key, value) {
      spare.set(key, value);
      try {
        window.localStorage.setItem(prefix + key, value);
      } catch {
        // переполнено или запрещено — останется в памяти
      }
    },
  };
}

/** Прочитать JSON, доверяя только своей форме: чужое или битое значение заменяется запасным */
export function readJson<T>(s: Storage, key: string, fallback: T, valid: (v: unknown) => v is T): T {
  const raw = s.get(key);
  if (raw === null) return fallback;
  try {
    const v: unknown = JSON.parse(raw);
    return valid(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
