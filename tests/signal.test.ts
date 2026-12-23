import { describe, expect, it } from 'vitest';
import { balance } from '../src/config/balance';
import { mulberry32 } from '../src/core/rng';
import { colorOf, signalOf, timeToFront } from '../src/core/signal';
import { findFrontOf } from '../src/core/track';
import { answerSec } from '../tools/simCore';
import { C, H, OPEN, V, at, find, lay, levelFrom, plainConfig, play, right, stateOn, tick } from './helpers';
import type { Piece } from '../src/core/pieces';

const level = levelFrom(OPEN);
const column = (from: number, to: number): [number, Piece][] =>
  Array.from({ length: from - to + 1 }, (_, i) => [at(level, 3, from - i), V] as [number, Piece]);

describe('обрыв (план 8.3)', () => {
  it('первая клетка перед паровозом, где путь кончается', () => {
    const s = stateOn(level, { pieces: column(7, 5) });
    expect(findFrontOf(level, s.pieces, s.train)).toMatchObject({
      kind: 'gap',
      cell: at(level, 3, 4),
      steps: 4,
    });
  });

  it('или не стыкуется', () => {
    const s = stateOn(level, { pieces: [...column(7, 5), [at(level, 3, 4), H]] });
    expect(findFrontOf(level, s.pieces, s.train)).toMatchObject({ kind: 'mismatch', cell: at(level, 3, 4) });
  });

  it('путь упёрся в стену — обрыв на последней клетке, которую ещё можно заменить', () => {
    const s = stateOn(level, {
      pieces: [
        [at(level, 3, 7), C(1)],
        [at(level, 4, 7), H],
        [at(level, 5, 7), H],
        [at(level, 6, 7), H],
      ],
    });
    expect(findFrontOf(level, s.pieces, s.train)).toMatchObject({
      kind: 'wall',
      cell: at(level, 6, 7),
      steps: 4,
    });
  });

  it('путь дотянут — обрыва нет, семафор уходит', () => {
    const s = stateOn(level, { pieces: column(7, 1) });
    expect(findFrontOf(level, s.pieces, s.train).kind).toBe('station');
    expect(signalOf(s).color).toBeNull();
  });
});

describe('семафор (план 2.7.1)', () => {
  it('пороги 0.40 и 0.75', () => {
    expect(colorOf(0.39)).toBe('green');
    expect(colorOf(0.4)).toBe('yellow');
    expect(colorOf(0.75)).toBe('yellow');
    expect(colorOf(0.76)).toBe('red');
  });

  it('время до обрыва считается по настоящему расписанию шагов с разгоном', () => {
    const config = plainConfig({ departA: 3, slowA: 3, fastA: 2 });
    const s0 = stateOn(level, { config, pieces: column(7, 3) });
    for (const wait of [0, 2.5, 3.1, 6, 9.7]) {
      const s = play(s0, tick(wait)).state;
      const predicted = timeToFront(s);
      // едем до крушения мелкими шагами и сверяем
      let t = 0;
      let cur = s;
      while (cur.train.status !== 'crashed') {
        cur = play(cur, tick(0.01)).state;
        t += 0.01;
      }
      expect(Math.abs(t - predicted)).toBeLessThan(0.03);
    }
  });

  it('точность игрока сдвигает цвет: кто чаще ошибается, раньше видит жёлтый', () => {
    const pieces = column(7, 7);
    const strong = play(stateOn(level, { pieces, accuracy: 1 }), tick(9.3)).state;
    const weak = play(stateOn(level, { pieces, accuracy: 0.5 }), tick(9.3)).state;
    expect(signalOf(strong).color).toBe('green');
    expect(signalOf(weak).color).toBe('yellow');
  });

  it('цвет приходит событием и меняется от зелёного к красному по мере приближения', () => {
    const s0 = stateOn(level, { pieces: column(7, 7) });
    let s = s0;
    const colors: (string | null)[] = [s0.signal];
    for (let i = 0; i < 1190; i++) {
      const r = play(s, tick(0.01));
      s = r.state;
      for (const e of r.events) if (e.type === 'SIGNAL') colors.push(e.color);
    }
    expect(colors).toEqual(['green', 'yellow', 'red']);
    const laid = play({ ...s, queue: { ...s.queue, current: 'straight' } }, lay(at(level, 3, 6), 0), right);
    expect(find(laid.events, 'SIGNAL')?.color).toBe('yellow');
  });

  it('пороги сходятся с моделью времени ответа: зелёный — меньше 5% опозданий, красный — больше 25%', () => {
    // «осталось столько единиц — успеет ли игрок дать хотя бы один верный ответ?»
    const lateShare = (r: number, p: number, medianSec: number): number => {
      const rng = mulberry32(Math.round(r * 1000 + p * 100 + medianSec));
      const unit = medianSec + balance.pace.unitOverheadSec;
      const left = (unit / p / r) as number;
      const n = 20000;
      let late = 0;
      for (let i = 0; i < n; i++) {
        let t = 0;
        for (;;) {
          t += answerSec(rng, medianSec);
          if (t > left) {
            late++;
            break;
          }
          if (rng() < p) break;
          t += balance.sim.wrongSec + balance.sim.swapSec;
        }
      }
      return late / n;
    };
    const { yellowFrom, redFrom } = balance.signal;
    for (const [p, median] of [
      [0.8, 5],
      [0.8, 3],
      [0.8, 8],
      [0.9, 5],
      [0.65, 5],
    ] as const) {
      // допуск плана: пороги сдвигаются не больше чем на 0.06
      expect(lateShare(yellowFrom - 0.06, p, median)).toBeLessThan(0.05);
      expect(lateShare(redFrom + 0.06, p, median)).toBeGreaterThan(0.25);
    }
    expect(lateShare(yellowFrom - 0.005, 0.8, 5)).toBeLessThan(0.055);
    expect(lateShare(redFrom + 0.005, 0.8, 5)).toBeGreaterThan(0.245);
  });
});
