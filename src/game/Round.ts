import { balance } from '../config/balance';
import type { LevelConfig } from '../config/levels';
import type { Level } from '../core/board';
import type { GameEvent } from '../core/events';
import { createState, isOver, reduce, type Action, type GameState, type RoundPace } from '../core/state';
import { findFrontOf } from '../core/track';

export type RoundListener = (events: readonly GameEvent[], state: GameState) => void;

/**
 * Раунд в реальном времени: держит состояние, раздаёт события и следит, чтобы часы игры и часы
 * игрока не расходились. Ответ и выбор клетки засчитываются в момент клика (план 2.3.7).
 */
export class Round {
  state: GameState;
  /** до «LOS!» всё стоит */
  running = false;
  /** «полный ход»: путь замкнут, ждать нечего */
  fast = false;
  /** вопрос ещё не пришёл: часы стоят, а выбирать клетки можно */
  held = false;
  private last = 0;
  private readonly listeners = new Set<RoundListener>();
  playedMs = 0;

  constructor(
    readonly config: LevelConfig,
    readonly level: Level,
    pace: RoundPace,
  ) {
    this.state = createState(config, level, pace);
  }

  /** До старта выяснилось, что вопросы будут другого вида: раунд тот же, единица времени другая */
  repace(pace: RoundPace): void {
    if (!this.running) this.state = createState(this.config, this.level, pace);
  }

  on(listener: RoundListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(now = performance.now()): void {
    this.running = true;
    this.last = now;
  }

  get over(): boolean {
    return isOver(this.state);
  }

  /** Путь до вокзала замкнут — можно прибавить ходу */
  get closed(): boolean {
    const { level, pieces, train } = this.state;
    return !this.over && findFrontOf(level, pieces, train).kind === 'station';
  }

  /** Догнать настоящее время. Кадр не длиннее 100 мс: подвисание не съедает секунды (план 2.6.3) */
  advance(now = performance.now()): void {
    const dt = Math.min(balance.maxFrameMs, Math.max(0, now - this.last));
    this.last = now;
    if (!this.running || this.held || this.state.paused || this.over) return;
    this.playedMs += dt;
    this.apply({ type: 'TICK', dt: dt * (this.fast && this.closed ? this.steam : 1) });
  }

  /** «Полный ход» на глаз один и тот же, какой бы длинной ни была единица времени */
  private get steam(): number {
    const { fullSteam, fullSteamUnitSec } = balance.train;
    return fullSteam * Math.max(1, this.state.unitSec / fullSteamUnitSec);
  }

  /** Действие игрока: сначала время доводится до мига клика */
  act(action: Exclude<Action, { type: 'TICK' }>): void {
    if (this.running && action.type !== 'RESUME') this.advance();
    if (action.type === 'RESUME') this.last = performance.now();
    this.apply(action);
  }

  /** Для отладки и тестов: прокрутить время целиком */
  skip(ms: number): void {
    for (let left = ms; left > 0 && !this.over; left -= balance.maxFrameMs)
      this.apply({ type: 'TICK', dt: Math.min(left, balance.maxFrameMs) });
  }

  private apply(action: Action): void {
    const { state, events } = reduce(this.state, action);
    if (state === this.state && events.length === 0) return;
    this.state = state;
    if (events.length || action.type !== 'TICK') for (const l of [...this.listeners]) l(events, state);
  }

  /** Отладка: подменить состояние целиком */
  patch(change: (s: GameState) => GameState): void {
    this.state = change(this.state);
    for (const l of [...this.listeners]) l([], this.state);
  }
}
