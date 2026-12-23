import { beforeEach, describe, expect, it, vi } from 'vitest';
import { balance } from '../src/config/balance';
import { Round } from '../src/game/Round';
import type { GameEvent } from '../src/core/events';
import { OPEN, V, at, levelFrom, plainConfig } from './helpers';

const level = levelFrom(OPEN);
const pace = { tMedSec: 0.55, accuracy: 1 };
let now = 0;

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});

const make = (): { round: Round; events: GameEvent[] } => {
  const round = new Round(plainConfig(), level, pace);
  const events: GameEvent[] = [];
  round.on((list) => events.push(...list));
  return { round, events };
};
const frames = (round: Round, ms: number, step = 16): void => {
  for (let t = 0; t < ms; t += step) {
    now += step;
    round.advance();
  }
};

describe('раунд в реальном времени', () => {
  it('до «LOS!» всё стоит', () => {
    const { round } = make();
    frames(round, 2000);
    expect(round.state.time).toBe(0);
    round.start();
    frames(round, 1000, 10);
    expect(round.state.time * round.state.unitSec).toBeCloseTo(1, 5);
  });

  it('длинный кадр не съедает секунды (план 2.6.3)', () => {
    const { round } = make();
    round.start();
    now += 5000;
    round.advance();
    expect(round.state.time * round.state.unitSec).toBeCloseTo(balance.maxFrameMs / 1000, 5);
  });

  it('на паузе время стоит, после неё не навёрстывается', () => {
    const { round } = make();
    round.start();
    frames(round, 500, 10);
    round.act({ type: 'PAUSE' });
    const { time } = round.state;
    frames(round, 3000);
    expect(round.state.time).toBe(time);
    round.act({ type: 'RESUME' });
    now += 10;
    round.advance();
    expect((round.state.time - time) * round.state.unitSec).toBeCloseTo(0.01, 5);
  });

  it('кусок, положенный за миг до въезда, считается (план 2.3.7)', () => {
    const { round, events } = make();
    round.patch((s) => ({ ...s, queue: { ...s.queue, current: 'straight' } }));
    round.start();
    // до первого шага остаётся 5 мс, кадр давно не приходил
    const left = (round.state.train.nextStepAt - round.state.time) * round.state.unitSec * 1000;
    frames(round, left - 85, 1);
    now += 80;
    round.act({ type: 'SET_INTENT', kind: 'lay', cell: level.start, rot: 0 });
    round.act({ type: 'ANSWER', correct: true, timeMs: 1 });
    now += 60;
    round.advance();
    expect(events.some((e) => e.type === 'CRASH')).toBe(false);
    expect(events.some((e) => e.type === 'STEP')).toBe(true);
  });

  it('«полный ход» работает, только когда путь замкнут', () => {
    const { round } = make();
    round.start();
    round.fast = true;
    frames(round, 200, 10);
    expect(round.state.time * round.state.unitSec).toBeCloseTo(0.2, 5);
    round.patch((s) => {
      const pieces = s.pieces.slice();
      for (let r = 1; r <= 7; r++) pieces[at(level, 3, r)] = { ...V, passed: 0, serial: r };
      return { ...s, pieces };
    });
    expect(round.closed).toBe(true);
    const from = round.state.time;
    frames(round, 200, 10);
    expect((round.state.time - from) * round.state.unitSec).toBeCloseTo(0.2 * balance.train.fullSteam, 5);
  });

  it('отписка перестаёт слушать', () => {
    const round = new Round(plainConfig(), level, pace);
    const heard = vi.fn();
    const off = round.on(heard);
    round.act({ type: 'SET_INTENT', kind: 'crate' });
    off();
    round.act({ type: 'CLEAR_INTENT' });
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
