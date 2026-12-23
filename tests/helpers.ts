import type { Cell, Level, Placed, Terrain } from '../src/core/board';
import { cellAt, neighbor } from '../src/core/board';
import type { Dir, Piece } from '../src/core/pieces';
import { createState, reduce, type Action, type GameState, type Reduced } from '../src/core/state';
import type { GameEvent } from '../src/core/events';
import { levelById, type LevelConfig } from '../src/config/levels';
import { freeDistance } from '../src/core/route';
import { stationEnds } from '../src/core/levelGen';

/**
 * Поле из картинки. `.` фетр, `T` деревце, `H` домик, `P` пруд, `D` депо, `S` вокзал,
 * `o` платформа. Ось вокзала задаётся отдельно: 0 — «север-юг», 1 — «запад-восток».
 */
export function levelFrom(map: string, axis: 0 | 1 = 0): Level {
  const lines = map
    .trim()
    .split('\n')
    .map((l) => l.trim());
  const rows = lines.length;
  const cols = lines[0]!.length;
  const names: Record<string, Terrain> = {
    '.': 'felt',
    o: 'felt',
    T: 'tree',
    H: 'house',
    P: 'pond',
    D: 'depot',
    S: 'station',
  };
  const chars = lines.join('');
  const terrain = [...chars].map((c) => names[c]!);
  const depot = chars.indexOf('D');
  const level: Level = {
    id: 1,
    seed: 1,
    cols,
    rows,
    terrain,
    depot,
    start: 0,
    startHeading: 0,
    station: { cell: chars.indexOf('S'), axis },
    platforms: [...chars].flatMap((c, i) => (c === 'o' ? [i] : [])),
    ponds: [],
    pathLength: 0,
  };
  const start = neighbor(level, depot, 0)!;
  const ready = { ...level, start };
  return { ...ready, pathLength: freeDistance(ready, start, stationEnds(ready)) };
}

/** Пустое поле 7 × 9: депо снизу посередине, вокзал сверху над ним */
export const OPEN = `
  ...S...
  .......
  .......
  .......
  .......
  .......
  .......
  .......
  ...D...
`;

export const at = (level: Level, col: number, row: number): Cell => cellAt(level, col, row);

export const V: Piece = { kind: 'straight', rot: 0 };
export const H: Piece = { kind: 'straight', rot: 1 };
export const X: Piece = { kind: 'cross', rot: 0 };
/** Поворот, соединяющий сторону `rot` со следующей по часовой */
export const C = (rot: number): Piece => ({ kind: 'curve', rot });

/** Быстрые и круглые числа: одна единица A — одна секунда */
export const plainConfig = (over: Partial<LevelConfig> = {}): LevelConfig => ({
  ...levelById(1),
  departA: 10,
  slowA: 2,
  fastA: 2,
  hints: 'none',
  ...over,
});

export interface Setup {
  config?: LevelConfig;
  accuracy?: number;
  pieces?: [Cell, Piece][];
}

/** Состояние с одной единицей A = 1 с и уже уложенными кусками */
export function stateOn(
  level: Level,
  { config = plainConfig(), accuracy = 1, pieces = [] }: Setup = {},
): GameState {
  const base = createState(config, level, { tMedSec: 0.55, accuracy });
  const laid: (Placed | null)[] = base.pieces.slice();
  pieces.forEach(([cell, piece], i) => {
    laid[cell] = { ...piece, passed: 0, serial: i + 1 };
  });
  return { ...base, pieces: laid };
}

/** Проиграть журнал действий; события собираются по порядку */
export function play(state: GameState, ...actions: Action[]): Reduced {
  const events: GameEvent[] = [];
  for (const a of actions) {
    const r = reduce(state, a);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

export const tick = (sec: number): Action => ({ type: 'TICK', dt: sec * 1000 });
export const right: Action = { type: 'ANSWER', correct: true, timeMs: 1000 };
export const wrong: Action = { type: 'ANSWER', correct: false, timeMs: 1000 };
export const lay = (cell: Cell, rot?: number): Action =>
  rot === undefined
    ? { type: 'SET_INTENT', kind: 'lay', cell }
    : { type: 'SET_INTENT', kind: 'lay', cell, rot };
export const crate: Action = { type: 'SET_INTENT', kind: 'crate' };

/** Подменить очередь, чтобы тест не зависел от сида */
export const withQueue = (state: GameState, ...kinds: Piece['kind'][]): GameState => ({
  ...state,
  queue: { ...state.queue, current: kinds[0]!, next: [kinds[1] ?? 'straight', kinds[2] ?? 'curve'] },
});

export const typesOf = (events: readonly GameEvent[]): string[] => events.map((e) => e.type);
export const find = <T extends GameEvent['type']>(
  events: readonly GameEvent[],
  type: T,
): Extract<GameEvent, { type: T }> | undefined =>
  events.find((e): e is Extract<GameEvent, { type: T }> => e.type === type);

export type { Dir };
