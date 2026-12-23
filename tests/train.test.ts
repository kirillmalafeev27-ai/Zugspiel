import { describe, expect, it } from 'vitest';
import { levels } from '../src/config/levels';
import { balance } from '../src/config/balance';
import { generateLevel } from '../src/core/levelGen';
import { starsOf } from '../src/core/rules';
import { createState, isOver, reduce, type Action, type GameState } from '../src/core/state';
import { cellTimeAt } from '../src/core/train';
import type { Piece } from '../src/core/pieces';
import {
  C,
  H,
  OPEN,
  V,
  X,
  at,
  crate,
  find,
  lay,
  levelFrom,
  plainConfig,
  play,
  right,
  stateOn,
  tick,
  typesOf,
  wrong,
} from './helpers';

const level = levelFrom(OPEN);
const column = (from: number, to: number): [number, Piece][] => {
  const out: [number, Piece][] = [];
  for (let r = from; r >= to; r--) out.push([at(level, 3, r), V]);
  return out;
};

describe('паровоз (план 2.4)', () => {
  it('стоит в депо departA единиц и выезжает; за 3 единицы идёт отсчёт', () => {
    const s0 = stateOn(level, { pieces: column(7, 1) });
    const before = play(s0, tick(6.9));
    expect(before.state.train.status).toBe('depot');
    expect(typesOf(before.events)).not.toContain('COUNTDOWN');
    const count = play(before.state, tick(0.2), tick(1), tick(1));
    expect(count.events.filter((e) => e.type === 'COUNTDOWN').map((e) => 'n' in e && e.n)).toEqual([3, 2, 1]);
    const go = play(count.state, tick(1));
    expect(typesOf(go.events)).toContain('DEPART');
    expect(go.state.train.status).toBe('moving');
  });

  it('разгоняется от slowA до fastA за 20 единиц и дальше едет ровно', () => {
    for (const cfg of levels) {
      expect(cellTimeAt(cfg, 0)).toBeCloseTo(cfg.slowA);
      expect(cellTimeAt(cfg, balance.train.rampA / 2)).toBeCloseTo((cfg.slowA + cfg.fastA) / 2);
      expect(cellTimeAt(cfg, balance.train.rampA)).toBeCloseTo(cfg.fastA);
      expect(cellTimeAt(cfg, 500)).toBeCloseTo(cfg.fastA);
    }
  });

  it('на каждые 10% прибавки скорости приходит событие SPEED', () => {
    const config = plainConfig({ departA: 1, slowA: 3, fastA: 2 });
    const long = levelFrom(OPEN);
    const s0 = stateOn(long, { config, pieces: column(7, 1) });
    let s: GameState = s0;
    const steps: number[] = [];
    while (!isOver(s)) {
      const r = reduce(s, tick(0.05));
      s = r.state;
      for (const e of r.events) if (e.type === 'SPEED') steps.push(e.step);
    }
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps).toEqual(steps.map((_, i) => i + 1));
  });

  it('пустой фетр впереди — рельсы кончились', () => {
    const { state, events } = play(stateOn(level, { pieces: [[at(level, 3, 7), V]] }), tick(20));
    expect(state.train.status).toBe('crashed');
    expect(find(events, 'CRASH')?.cause).toBe('gap');
  });

  it('кусок без входа с этой стороны — рельсы не стыкуются', () => {
    const { events } = play(
      stateOn(level, {
        pieces: [
          [at(level, 3, 7), V],
          [at(level, 3, 6), H],
        ],
      }),
      tick(20),
    );
    expect(find(events, 'CRASH')?.cause).toBe('mismatch');
  });

  it('край поля, препятствие, депо и чужая сторона вокзала — стена', () => {
    const toEdge = stateOn(level, {
      pieces: [
        [at(level, 3, 7), C(1)],
        [at(level, 4, 7), H],
        [at(level, 5, 7), H],
        [at(level, 6, 7), H],
      ],
    });
    expect(find(play(toEdge, tick(40)).events, 'CRASH')?.cause).toBe('wall');

    const tree = levelFrom(
      OPEN.replace('.......\n  ...D...', '.......\n  ...D...').replace(
        /\.{7}\n {2}\.{7}\n {2}\.\.\.D/,
        '...T...\n  .......\n  ...D',
      ),
    );
    const toTree = stateOn(tree, { pieces: [[at(tree, 3, 7), V]] });
    expect(find(play(toTree, tick(40)).events, 'CRASH')?.cause).toBe('wall');

    // разворот петлёй обратно в депо
    const back = stateOn(level, {
      pieces: [
        [at(level, 3, 7), X],
        [at(level, 3, 6), C(1)],
        [at(level, 4, 6), C(2)],
        [at(level, 4, 7), C(3)],
      ],
    });
    const loop = play(back, tick(60));
    // по крестовине — поперёк, дальше на запад пусто
    expect(find(loop.events, 'CRASH')?.cause).toBe('gap');

    // вокзал с осью «запад-восток»: снизу не въехать
    const sideways = levelFrom(OPEN, 1);
    const up = stateOn(sideways, { pieces: column(7, 1) });
    const r = play(up, tick(60));
    expect(find(r.events, 'CRASH')?.cause).toBe('wall');
  });

  it('пройденная клетка — стена, но крестовину можно проехать дважды поперёк', () => {
    // петля: вверх через крестовину, вправо, вниз, влево — и поперёк первой крестовины
    const ring: [number, Piece][] = [
      [at(level, 3, 7), V],
      [at(level, 3, 6), X],
      [at(level, 3, 5), C(1)],
      [at(level, 4, 5), C(2)],
      [at(level, 4, 6), C(3)],
      [at(level, 2, 6), H],
    ];
    const { state, events } = play(stateOn(level, { pieces: ring }), tick(60));
    expect(typesOf(events)).toContain('CROSSING');
    expect(state.pieces[at(level, 3, 6)]!.passed).toBe(3);
    // за крестовиной путь продолжился до обрыва в (1,6)
    expect(state.train.cell).toBe(at(level, 2, 6));
    expect(find(events, 'CRASH')?.cause).toBe('gap');

    // то же, но вместо крестовины прямой: упёрлись в уже пройденное
    const solid = ring.map(([c, p]) => [c, c === at(level, 3, 6) ? V : p] as [number, Piece]);
    expect(find(play(stateOn(level, { pieces: solid }), tick(60)).events, 'CRASH')?.cause).toBe('wall');
  });

  it('въезд на вокзал вдоль оси — прибытие, с любого конца', () => {
    const { state, events } = play(stateOn(level, { pieces: column(7, 1) }), tick(60));
    expect(state.train.status).toBe('arrived');
    expect(typesOf(events)).toContain('ARRIVED');
    expect(starsOf(state)).toBe(1);

    const side = levelFrom(
      `
      .......
      ...S...
      .......
      .......
      .......
      .......
      .......
      .......
      ...D...
    `,
      1,
    );
    const west: [number, Piece][] = [
      [at(side, 3, 7), C(2)],
      [at(side, 2, 7), C(0)],
      ...[6, 5, 4, 3, 2].map((r) => [at(side, 2, r), V] as [number, Piece]),
      [at(side, 2, 1), C(1)],
    ];
    expect(play(stateOn(side, { pieces: west }), tick(80)).state.train.status).toBe('arrived');
  });

  it('пассажиры садятся, когда паровоз въезжает на платформу; звёзд — по группам', () => {
    const line = levelFrom(`
      ...S...
      .......
      .......
      ...o...
      .......
      ...o...
      .......
      .......
      ...D...
    `);
    const s0 = stateOn(line, { pieces: column(7, 1) });
    const first = play(s0, tick(10 + 2 * 2 + 0.01));
    expect(first.events.filter((e) => e.type === 'BOARDED')).toHaveLength(1);
    expect(first.state.groups.filter((g) => g.boarded)).toHaveLength(1);
    const done = play(first.state, tick(60));
    expect(done.state.train.status).toBe('arrived');
    expect(starsOf(done.state)).toBe(3);
  });

  it('на паузе стоят паровоз, отсчёт и разгон, действия не принимаются', () => {
    const s0 = stateOn(level, { pieces: column(7, 4) });
    const paused = play(s0, tick(8.5), { type: 'PAUSE' });
    const waited = play(paused.state, tick(100), tick(100), right, lay(at(level, 1, 1)));
    expect(waited.state.time).toBeCloseTo(8.5);
    expect(waited.events).toEqual([]);
    const back = play(waited.state, { type: 'RESUME' }, tick(1.6));
    expect(back.state.train.status).toBe('moving');
  });

  it('паровоз не ждёт ни ошибки, ни готового действия', () => {
    const s0 = stateOn(level, { pieces: column(7, 7) });
    const { state } = play(s0, tick(10.5), wrong, right, tick(2));
    expect(state.train.status).toBe('crashed');
  });

  it('путь, замкнутый в последний миг, отмечается на прибытии', () => {
    const s0 = stateOn(level, { pieces: column(7, 2) });
    const gap = at(level, 3, 1);
    const late = { ...s0, queue: { ...s0.queue, current: 'straight' as const } };
    // въезд в (3,1) — на 22-й секунде
    const tight = play(late, tick(21.8), lay(gap, 0), right, tick(30));
    expect(find(tight.events, 'ARRIVED')?.tight).toBe(true);
    const calm = play(late, tick(5), lay(gap, 0), right, tick(60));
    expect(find(calm.events, 'ARRIVED')?.tight).toBe(false);
  });
});

describe('детерминизм (план 13.3.5)', () => {
  const journal = (seed: number): Action[] => {
    const out: Action[] = [];
    let x = seed;
    const next = (n: number): number => {
      x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff;
      return x % n;
    };
    for (let i = 0; i < 400; i++) {
      const k = next(6);
      if (k <= 1) out.push(tick((1 + next(30)) / 10));
      else if (k === 2) out.push(lay(next(63)));
      else if (k === 3) out.push(right);
      else if (k === 4) out.push(next(4) ? right : wrong);
      else out.push(next(3) ? { type: 'ROTATE' } : crate);
    }
    return out;
  };

  it('одинаковые сид и журнал дают одинаковый результат', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const cfg = levels[seed % levels.length]!;
      const run = (): string =>
        JSON.stringify(
          play(createState(cfg, generateLevel(cfg, seed), { tMedSec: 5, accuracy: 0.8 }), ...journal(seed)),
        );
      expect(run()).toBe(run());
    }
  });

  it('дробление времени на кадры не меняет исход', () => {
    const cfg = levels[3]!;
    for (let seed = 1; seed <= 10; seed++) {
      const s0 = createState(cfg, generateLevel(cfg, seed), { tMedSec: 5, accuracy: 0.8 });
      const whole = play(s0, tick(400));
      let s = s0;
      const events: string[] = [];
      for (let i = 0; i < 400 * 20; i++) {
        const r = reduce(s, tick(0.05));
        s = r.state;
        events.push(...typesOf(r.events).filter((t) => t !== 'SIGNAL'));
      }
      expect(s.train.cell).toBe(whole.state.train.cell);
      expect(s.train.status).toBe(whole.state.train.status);
      expect(events).toEqual(typesOf(whole.events).filter((t) => t !== 'SIGNAL'));
    }
  });

  it('reduce не меняет исходное состояние', () => {
    const s0 = stateOn(level, { pieces: column(7, 5) });
    const copy = JSON.stringify(s0);
    play(s0, lay(at(level, 1, 1)), right, tick(30), crate, right);
    expect(JSON.stringify(s0)).toBe(copy);
  });
});
