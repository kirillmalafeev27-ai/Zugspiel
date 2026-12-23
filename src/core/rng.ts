/**
 * Сидированный генератор mulberry32. Чистая форма (`rngNext`) хранит состояние
 * одним числом — его удобно держать в GameState; замыкание `mulberry32` — для генераторов.
 */
export function rngNext(state: number): { value: number; state: number } {
  const next = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(next ^ (next >>> 15), 1 | next);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: next };
}

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let state = seed | 0;
  return () => {
    const r = rngNext(state);
    state = r.state;
    return r.value;
  };
}

export const randInt = (rng: Rng, min: number, max: number): number =>
  min + Math.floor(rng() * (max - min + 1));

export const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;

export function shuffle<T>(rng: Rng, list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
