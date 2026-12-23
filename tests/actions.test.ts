import { describe, expect, it } from 'vitest';
import { plannedPiece } from '../src/core/state';
import {
  C,
  H,
  OPEN,
  V,
  at,
  crate,
  find,
  lay,
  levelFrom,
  play,
  right,
  stateOn,
  tick,
  typesOf,
  withQueue,
  wrong,
} from './helpers';

const level = levelFrom(OPEN);
const start = at(level, 3, 7);

describe('действия и намерение (план 2.3)', () => {
  it('верный ответ кладёт текущий кусок на выбранную клетку в выбранном положении', () => {
    const s0 = withQueue(stateOn(level), 'curve', 'cross', 'straight');
    const { state, events } = play(s0, lay(start, 2), right);
    expect(state.pieces[start]).toMatchObject({ kind: 'curve', rot: 2, passed: 0 });
    expect(state.stats.laid).toBe(1);
    expect(state.queue.current).toBe('cross');
    expect(state.queue.next[0]).toBe('straight');
    expect(state.intent).toBeNull();
    expect(typesOf(events)).toContain('LAID');
  });

  it('повторный тап по той же клетке поворачивает: у поворота четыре положения по кругу', () => {
    const s0 = withQueue(stateOn(level), 'curve');
    const cell = at(level, 1, 3);
    const seen: number[] = [];
    let s = play(s0, lay(cell)).state;
    for (let i = 0; i < 4; i++) {
      seen.push(plannedPiece(s)!.rot);
      s = play(s, lay(cell)).state;
    }
    expect(new Set(seen).size).toBe(4);
    expect(plannedPiece(s)!.rot).toBe(seen[0]);
  });

  it('у прямого два положения, крестовина не поворачивается', () => {
    const cell = at(level, 1, 3);
    let s = play(withQueue(stateOn(level), 'straight'), lay(cell)).state;
    const first = plannedPiece(s)!.rot;
    s = play(s, { type: 'ROTATE' }).state;
    expect(plannedPiece(s)!.rot).not.toBe(first);
    s = play(s, { type: 'ROTATE' }).state;
    expect(plannedPiece(s)!.rot).toBe(first);

    s = play(withQueue(stateOn(level), 'cross'), lay(cell), lay(cell)).state;
    expect(plannedPiece(s)!.rot).toBe(0);
  });

  it('тап по другой клетке переносит намерение и начинает с положения по умолчанию', () => {
    const s0 = withQueue(stateOn(level), 'curve');
    const a = play(s0, lay(at(level, 1, 3)), lay(at(level, 1, 3)), lay(at(level, 5, 3))).state;
    expect(a.intent).toMatchObject({ kind: 'lay', cell: at(level, 5, 3), index: 0 });
  });

  it('ящик стоит одного верного ответа, кусок пропадает', () => {
    const s0 = withQueue(stateOn(level), 'curve', 'cross');
    const { state, events } = play(s0, crate, right);
    expect(find(events, 'CRATED')?.piece.kind).toBe('curve');
    expect(state.stats).toMatchObject({ crated: 1, laid: 0, correct: 1 });
    expect(state.queue.current).toBe('cross');
    expect(state.pieces.every((p) => p === null)).toBe(true);
  });

  it('намерение можно снять', () => {
    const { state } = play(stateOn(level), lay(start), { type: 'CLEAR_INTENT' });
    expect(state.intent).toBeNull();
  });

  it('неверный ответ ничего не делает: намерение и очередь остаются', () => {
    const s0 = play(withQueue(stateOn(level), 'curve'), lay(start)).state;
    const { state, events } = play(s0, wrong);
    expect(state.pieces[start]).toBeNull();
    expect(state.intent).toEqual(s0.intent);
    expect(state.queue).toEqual(s0.queue);
    expect(state.stats).toMatchObject({ wrong: 1, correct: 0 });
    expect(typesOf(events)).toEqual(['ANSWERED']);
  });

  it('верный ответ без намерения копится и выполняется, как только намерение задано', () => {
    const ready = play(stateOn(level), right);
    expect(ready.state.ready).toBe(true);
    expect(find(ready.events, 'READY')?.on).toBe(true);

    const done = play(ready.state, lay(start, 0));
    expect(done.state.pieces[start]).not.toBeNull();
    expect(done.state.ready).toBe(false);
    expect(done.state.intent).toBeNull();
    expect(find(done.events, 'READY')?.on).toBe(false);

    expect(play(ready.state, crate).state.stats.crated).toBe(1);
  });

  it('больше одного готового действия накопить нельзя', () => {
    const { state } = play(stateOn(level), right, right, right, wrong);
    expect(state.ready).toBe(true);
    expect(state.stats).toMatchObject({ correct: 1, wrong: 0 });
    const one = play(state, lay(start, 0)).state;
    expect(one.stats.laid).toBe(1);
    expect(one.ready).toBe(false);
  });

  it('замена: старый кусок выбрасывается, на его место ложится новый', () => {
    const s0 = withQueue(stateOn(level, { pieces: [[start, H]] }), 'straight');
    const { state, events } = play(s0, lay(start, 0), right);
    expect(state.pieces[start]).toMatchObject(V);
    expect(find(events, 'LAID')?.replaced).toEqual(H);
    expect(state.stats).toMatchObject({ laid: 1, replaced: 1, crated: 0 });
  });

  it('на препятствие, депо и вокзал класть нельзя', () => {
    const blocked = levelFrom(`
      ...S...
      .......
      ..T....
      ..HP...
      .......
      .......
      .......
      .......
      ...D...
    `);
    for (const cell of [
      at(blocked, 2, 2),
      at(blocked, 2, 3),
      at(blocked, 3, 3),
      blocked.depot,
      blocked.station.cell,
    ]) {
      const { state, events } = play(stateOn(blocked), lay(cell));
      expect(state.intent).toBeNull();
      expect(find(events, 'DENIED')?.reason).toBe('obstacle');
    }
  });

  it('на пройденную клетку класть нельзя', () => {
    const s0 = stateOn(level, {
      pieces: [
        [start, V],
        [at(level, 3, 6), V],
      ],
    });
    const { state, events } = play(s0, tick(10.5), lay(start));
    expect(state.train.cell).toBe(start);
    expect(state.intent).toBeNull();
    expect(find(events, 'DENIED')?.reason).toBe('passed');
  });

  it('паровоз въехал на выбранную клетку: призрак исчезает, верный ответ становится готовым действием', () => {
    const s0 = stateOn(level, {
      pieces: [
        [start, V],
        [at(level, 3, 6), V],
      ],
    });
    const chosen = play(s0, lay(start)).state;
    expect(chosen.intent).not.toBeNull();
    const { state } = play(chosen, tick(10.5), right);
    expect(state.intent).toBeNull();
    expect(state.ready).toBe(true);
    expect(state.stats.laid).toBe(0);
  });

  it('кусок, положенный за миг до въезда, считается', () => {
    const s0 = withQueue(stateOn(level, { pieces: [[start, V]] }), 'straight');
    // въезд в (3,6) — на 12-й секунде
    const { state, events } = play(s0, tick(11.999), lay(at(level, 3, 6), 0), right, tick(0.01));
    expect(state.train.status).toBe('moving');
    expect(state.train.cell).toBe(at(level, 3, 6));
    expect(find(events, 'LAID')?.tight).toBe(true);
  });

  it('после конца раунда действия не принимаются', () => {
    const over = play(stateOn(level), tick(11)).state;
    expect(over.train.status).toBe('crashed');
    expect(play(over, lay(start), right).state).toBe(over);
  });

  it('повороты по часовой стрелке доступны и явным положением', () => {
    const s0 = withQueue(stateOn(level), 'curve');
    for (let rot = 0; rot < 4; rot++) {
      expect(play(s0, lay(start, rot), right).state.pieces[start]).toMatchObject(C(rot));
    }
  });
});
