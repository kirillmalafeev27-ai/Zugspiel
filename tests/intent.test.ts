import { describe, expect, it } from 'vitest';
import { exitOf, sidesOf } from '../src/core/pieces';
import { orientFor } from '../src/core/rules';
import { E, N, W } from '../src/core/pieces';
import { C, H, OPEN, V, at, levelFrom, stateOn, withQueue } from './helpers';

const level = levelFrom(OPEN);

describe('положение по умолчанию (план 2.3.3)', () => {
  it('на клетке обрыва первыми идут положения, которые продолжают путь', () => {
    const front = at(level, 3, 6);
    const s = stateOn(level, { pieces: [[at(level, 3, 7), V]] });
    expect(orientFor(withQueue(s, 'straight'), front)[0]).toBe(0);

    const order = orientFor(withQueue(s, 'curve'), front);
    expect(order).toHaveLength(4);
    // оба первых положения пускают поезд, идущий на север
    expect(exitOf(C(order[0]!), N)).not.toBeNull();
    expect(exitOf(C(order[1]!), N)).not.toBeNull();
    expect(exitOf(C(order[2]!), N)).toBeNull();
  });

  it('из двух продолжений первым идёт то, чей выход ближе к вокзалу', () => {
    const left = levelFrom(OPEN.replace('...S...', 'S......'));
    const s = withQueue(stateOn(left, { pieces: [[at(left, 3, 7), V]] }), 'curve');
    expect(exitOf(C(orientFor(s, at(left, 3, 6))[0]!), N)).toBe(W);
    const rightward = levelFrom(OPEN.replace('...S...', '......S'));
    const s2 = withQueue(stateOn(rightward, { pieces: [[at(rightward, 3, 7), V]] }), 'curve');
    expect(exitOf(C(orientFor(s2, at(rightward, 3, 6))[0]!), N)).toBe(E);
  });

  it('если один из выходов ведёт в стену, он вторым', () => {
    const walled = levelFrom(`
      S......
      .......
      .......
      .......
      .......
      ..T....
      ..T....
      .......
      ...D...
    `);
    // вокзал слева, но слева от обрыва дерево: первым должен быть поворот вправо
    const s = withQueue(stateOn(walled, { pieces: [[at(walled, 3, 7), V]] }), 'curve');
    expect(exitOf(C(orientFor(s, at(walled, 3, 6))[0]!), N)).toBe(E);
  });

  it('на другой клетке первым идёт положение, которое соединяется с соседним куском', () => {
    const s = stateOn(level, { pieces: [[at(level, 1, 4), H]] });
    // справа от горизонтального прямого: прямой тоже встаёт горизонтально
    expect(orientFor(withQueue(s, 'straight'), at(level, 2, 4))[0]).toBe(1);
    // а поворот смотрит одной стороной на соседа
    const rot = orientFor(withQueue(s, 'curve'), at(level, 2, 4))[0]!;
    expect(sidesOf(C(rot))).toContain(W);
  });

  it('вдали от всего кусок продолжает прямую от ближайшего лежащего', () => {
    const s = stateOn(level, {
      pieces: [
        [at(level, 3, 7), V],
        [at(level, 0, 3), H],
      ],
    });
    // та же строка, левее лежит кусок: прямая идёт на восток
    expect(orientFor(withQueue(s, 'straight'), at(level, 2, 3))[0]).toBe(1);
    // та же колонка, снизу лежит кусок: прямая идёт на север
    expect(orientFor(withQueue(s, 'straight'), at(level, 3, 5))[0]).toBe(0);
  });

  it('остальные положения идут по часовой стрелке и не повторяются', () => {
    const s = withQueue(stateOn(level), 'curve');
    for (let cell = 0; cell < 56; cell++) {
      if (level.terrain[cell] !== 'felt') continue;
      const order = orientFor(s, cell);
      expect([...order].sort()).toEqual([0, 1, 2, 3]);
      const tail = cell === level.start ? order.slice(1) : order;
      for (let i = 1; i < tail.length; i++) {
        const turned = (tail[i]! - tail[i - 1]! + 4) % 4;
        expect(turned).toBeGreaterThan(0);
      }
    }
  });
});
