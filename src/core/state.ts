import type { LevelConfig } from '../config/levels';
import { balance } from '../config/balance';
import { passBit, type Cell, type Level, type Pieces } from './board';
import type { GameEvent, SignalColor } from './events';
import type { Intent } from './intent';
import type { Piece } from './pieces';
import { createQueue, type Queue } from './queue';
import { denyReason, orientFor, perform } from './rules';
import { signalOf } from './signal';
import { probeStep } from './track';
import { cellTimeAt, speedRatio, type Train } from './train';

export interface Stats {
  laid: number;
  crated: number;
  replaced: number;
  correct: number;
  wrong: number;
  /** время ответов, мс */
  answerMs: readonly number[];
}

/** Состояние раунда — чистые данные. Время — в единицах темпа A. */
export interface GameState {
  config: LevelConfig;
  level: Level;
  /** секунд в одной единице A; фиксируется на старте раунда */
  unitSec: number;
  /** p — доля верных ответов игрока; фиксируется на старте раунда */
  accuracy: number;
  time: number;
  paused: boolean;
  pieces: Pieces;
  train: Train;
  queue: Queue;
  intent: Intent | null;
  /** готовое действие: верный ответ был, а намерения не было (план 2.3.5) */
  ready: boolean;
  groups: readonly { cell: Cell; boarded: boolean }[];
  stats: Stats;
  signal: SignalColor | null;
  serial: number;
  /** путь до вокзала замкнут в последний миг — тогда на прибытии звучит KNAPP! */
  closeCall: boolean;
}

export type Action =
  /** прошло dt миллисекунд реального времени */
  | { type: 'TICK'; dt: number }
  | { type: 'ANSWER'; correct: boolean; timeMs: number }
  /** `rot` — задать положение явно; без него — по умолчанию, а повторный выбор клетки поворачивает */
  | { type: 'SET_INTENT'; kind: 'lay'; cell: Cell; rot?: number }
  | { type: 'SET_INTENT'; kind: 'crate' }
  | { type: 'ROTATE' }
  | { type: 'CLEAR_INTENT' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' };

export interface Reduced {
  state: GameState;
  events: GameEvent[];
}

export interface RoundPace {
  /** медиана времени ответа, с */
  tMedSec: number;
  accuracy: number;
}

export const unitSecOf = (tMedSec: number): number => tMedSec + balance.pace.unitOverheadSec;

export function createState(config: LevelConfig, level: Level, pace: RoundPace): GameState {
  const departAt = config.departA;
  const state: GameState = {
    config,
    level,
    unitSec: unitSecOf(pace.tMedSec),
    accuracy: pace.accuracy,
    time: 0,
    paused: false,
    pieces: new Array<null>(level.cols * level.rows).fill(null),
    train: {
      status: 'depot',
      cell: level.depot,
      heading: level.startHeading,
      departAt,
      lastStepAt: departAt,
      nextStepAt: departAt + config.slowA * balance.train.firstStepShare,
      speedStep: 0,
      trail: [],
      cause: null,
    },
    // у очереди свой поток случайных чисел: генерация поля на неё не влияет
    queue: createQueue(level.seed ^ 0x5bd1e995, config.weights),
    intent: null,
    ready: false,
    groups: level.platforms.map((cell) => ({ cell, boarded: false })),
    stats: { laid: 0, crated: 0, replaced: 0, correct: 0, wrong: 0, answerMs: [] },
    signal: 'green',
    serial: 1,
    closeCall: false,
  };
  return { ...state, signal: signalOf(state).color };
}

export const isOver = (state: GameState): boolean =>
  state.train.status === 'arrived' || state.train.status === 'crashed';

/** Единственный способ изменить состояние (план 13.3.2) */
export function reduce(state: GameState, action: Action): Reduced {
  switch (action.type) {
    case 'TICK':
      return withSignal(tick(state, action.dt));
    case 'ANSWER':
      return withSignal(answer(state, action.correct, action.timeMs));
    case 'SET_INTENT':
      return withSignal(setIntent(state, action));
    case 'ROTATE':
      return rotate(state);
    case 'CLEAR_INTENT':
      return state.intent
        ? { state: { ...state, intent: null }, events: [{ type: 'INTENT' }] }
        : { state, events: [] };
    case 'PAUSE':
      return { state: isOver(state) ? state : { ...state, paused: true }, events: [] };
    case 'RESUME':
      return { state: { ...state, paused: false }, events: [] };
  }
}

/** Семафор пересчитывается после каждого события и на каждом тике */
function withSignal(r: Reduced): Reduced {
  if (isOver(r.state)) return r;
  const { color } = signalOf(r.state);
  if (color === r.state.signal) return r;
  return { state: { ...r.state, signal: color }, events: [...r.events, { type: 'SIGNAL', color }] };
}

function answer(state: GameState, correct: boolean, timeMs: number): Reduced {
  // пока действие готово, кнопки ответов неактивны: больше одного не накопить (план 2.3.5)
  if (state.paused || isOver(state) || state.ready) return { state, events: [] };
  const stats: Stats = {
    ...state.stats,
    correct: state.stats.correct + (correct ? 1 : 0),
    wrong: state.stats.wrong + (correct ? 0 : 1),
    answerMs: [...state.stats.answerMs, timeMs],
  };
  const answered: GameEvent = { type: 'ANSWERED', correct };
  const next = { ...state, stats };
  if (!correct) return { state: next, events: [answered] };

  const { intent } = next;
  // выбранная клетка могла стать недоступной — тогда действие становится готовым (план 2.3.8)
  if (!intent || (intent.kind === 'lay' && denyReason(next, intent.cell))) {
    return {
      state: { ...next, intent: null, ready: true },
      events: [answered, { type: 'READY', on: true }],
    };
  }
  const done = perform(next, intent);
  return { state: done.state, events: [answered, ...done.events] };
}

function setIntent(state: GameState, a: Extract<Action, { type: 'SET_INTENT' }>): Reduced {
  if (state.paused || isOver(state)) return { state, events: [] };

  let intent: Intent;
  if (a.kind === 'crate') {
    intent = { kind: 'crate' };
  } else {
    const { cell } = a;
    const denied = denyReason(state, cell);
    if (denied) return { state, events: [{ type: 'DENIED', reason: denied, cell }] };
    if (a.rot === undefined && state.intent?.kind === 'lay' && state.intent.cell === cell)
      return rotate(state);
    const order = orientFor(state, cell);
    const index = a.rot === undefined ? 0 : Math.max(0, order.indexOf(a.rot));
    intent = { kind: 'lay', cell, order, index };
  }

  if (state.ready) {
    // готовое действие выполняется в тот же миг (план 2.3.5)
    const done = perform(state, intent);
    return { state: done.state, events: [{ type: 'READY', on: false }, ...done.events] };
  }
  return { state: { ...state, intent }, events: [{ type: 'INTENT' }] };
}

function rotate(state: GameState): Reduced {
  const { intent } = state;
  if (state.paused || isOver(state) || intent?.kind !== 'lay') return { state, events: [] };
  const index = (intent.index + 1) % intent.order.length;
  return { state: { ...state, intent: { ...intent, index } }, events: [{ type: 'INTENT' }] };
}

/** Точность сравнения моментов времени: шаг в 1e-9 единицы — это наносекунды */
const EPS = 1e-9;

function tick(start: GameState, dtMs: number): Reduced {
  if (start.paused || isOver(start) || dtMs <= 0) return { state: start, events: [] };
  const events: GameEvent[] = [];
  const target = start.time + dtMs / 1000 / start.unitSec;
  let state = start;

  // отсчёт выезда: целые единицы, оставшиеся до отправления
  if (state.train.status === 'depot') {
    for (let n = balance.train.countdownA; n >= 1; n--) {
      const at = state.train.departAt - n;
      if (state.time < at && target >= at) events.push({ type: 'COUNTDOWN', n });
    }
    if (target >= state.train.departAt) {
      events.push({ type: 'DEPART' });
      state = { ...state, train: { ...state.train, status: 'moving' } };
    }
  }

  // шаги паровоза: на долгом тике их может быть несколько
  while (state.train.status === 'moving' && state.train.nextStepAt <= target + EPS) {
    state = step({ ...state, time: state.train.nextStepAt }, events);
  }
  if (isOver(state)) return { state, events };

  if (state.train.status === 'moving') {
    const ratio = speedRatio(state.config, target - state.train.departAt);
    const speedStep = Math.floor((ratio - 1) / balance.train.speedEventStep + EPS);
    if (speedStep > state.train.speedStep) {
      events.push({ type: 'SPEED', step: speedStep });
      state = { ...state, train: { ...state.train, speedStep } };
    }
  }
  return { state: { ...state, time: target }, events };
}

/** Паровоз пересекает границу следующей клетки (план 2.4.3–2.4.7) */
function step(state: GameState, events: GameEvent[]): GameState {
  const { train, level } = state;
  const r = probeStep(level, state.pieces, train.cell, train.heading);

  if (r.ok === 'station') {
    events.push({ type: 'ARRIVED', tight: state.closeCall });
    return {
      ...state,
      intent: null,
      train: {
        ...train,
        status: 'arrived',
        cell: r.cell,
        lastStepAt: state.time,
        trail: [...train.trail, { cell: r.cell, from: train.heading, to: train.heading }],
      },
    };
  }
  if (r.ok === false) {
    events.push({ type: 'CRASH', cause: r.reason });
    return { ...state, intent: null, train: { ...train, status: 'crashed', cause: r.reason } };
  }

  const { cell, exit } = r;
  const piece = state.pieces[cell]!;
  const again = piece.passed !== 0;
  const pieces = state.pieces.slice();
  pieces[cell] = { ...piece, passed: piece.passed | passBit(train.heading) };

  events.push({ type: 'STEP', cell, from: train.heading, to: exit });
  if (again) events.push({ type: 'CROSSING', cell });

  let { groups, intent } = state;
  const g = groups.findIndex((x) => x.cell === cell && !x.boarded);
  if (g >= 0) {
    groups = groups.map((x, i) => (i === g ? { ...x, boarded: true } : x));
    events.push({ type: 'BOARDED', cell, group: g });
  }
  if (intent?.kind === 'lay' && intent.cell === cell) {
    // паровоз въехал в клетку, где собирались заменить кусок: призрак исчезает (план 2.3.8)
    intent = null;
    events.push({ type: 'INTENT' });
  }

  return {
    ...state,
    pieces,
    groups,
    intent,
    train: {
      ...train,
      cell,
      heading: exit,
      lastStepAt: state.time,
      nextStepAt: state.time + cellTimeAt(state.config, state.time - train.departAt),
      trail: [...train.trail, { cell, from: train.heading, to: exit }],
    },
  };
}

/** Кусок, который ляжет по текущему намерению, — для призрака и ящика */
export function plannedPiece(state: GameState): (Piece & { cell: Cell }) | null {
  const { intent } = state;
  if (intent?.kind !== 'lay') return null;
  return { cell: intent.cell, kind: state.queue.current, rot: intent.order[intent.index]! };
}
