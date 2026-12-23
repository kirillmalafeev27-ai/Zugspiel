import { describe, expect, it } from 'vitest';
import {
  DIRS,
  E,
  N,
  ROTATIONS,
  S,
  W,
  exitOf,
  opposite,
  rotFor,
  sidesOf,
  type PieceKind,
} from '../src/core/pieces';

describe('куски рельсов (план 2.2)', () => {
  it('у прямого 2 положения, у поворота 4, у крестовины одно', () => {
    expect(ROTATIONS).toEqual({ straight: 2, curve: 4, cross: 1 });
  });

  it('прямой соединяет противоположные стороны', () => {
    expect(exitOf({ kind: 'straight', rot: 0 }, N)).toBe(N);
    expect(exitOf({ kind: 'straight', rot: 0 }, S)).toBe(S);
    expect(exitOf({ kind: 'straight', rot: 0 }, E)).toBeNull();
    expect(exitOf({ kind: 'straight', rot: 1 }, W)).toBe(W);
    expect(exitOf({ kind: 'straight', rot: 1 }, N)).toBeNull();
  });

  it('поворот соединяет соседние стороны и работает в обе стороны', () => {
    // rot 1: восток — юг. Въехали с юга (курс на север) — выедем на восток.
    expect(exitOf({ kind: 'curve', rot: 1 }, N)).toBe(E);
    expect(exitOf({ kind: 'curve', rot: 1 }, W)).toBe(S);
    expect(exitOf({ kind: 'curve', rot: 1 }, E)).toBeNull();
    expect(exitOf({ kind: 'curve', rot: 1 }, S)).toBeNull();
    // rot 2: юг — запад
    expect(exitOf({ kind: 'curve', rot: 2 }, N)).toBe(W);
    // каждый поворот пускает ровно с двух сторон
    for (let rot = 0; rot < 4; rot++) {
      expect(DIRS.filter((d) => exitOf({ kind: 'curve', rot }, d) !== null)).toHaveLength(2);
    }
  });

  it('крестовина пропускает насквозь в любом направлении', () => {
    for (const d of DIRS) expect(exitOf({ kind: 'cross', rot: 0 }, d)).toBe(d);
  });

  it('проезд обратим: назад по тому же куску приедешь туда, откуда въехал', () => {
    for (const kind of ['straight', 'curve', 'cross'] as PieceKind[]) {
      for (let rot = 0; rot < ROTATIONS[kind]; rot++) {
        for (const d of DIRS) {
          const out = exitOf({ kind, rot }, d);
          if (out === null) continue;
          expect(exitOf({ kind, rot }, opposite(out))).toBe(opposite(d));
          expect(sidesOf({ kind, rot })).toContain(opposite(d));
          expect(sidesOf({ kind, rot })).toContain(out);
        }
      }
    }
  });

  it('rotFor находит положение под нужный манёвр', () => {
    expect(rotFor('straight', N, N)).toBe(0);
    expect(rotFor('straight', N, E)).toBeNull();
    expect(rotFor('curve', N, E)).toBe(1);
    expect(rotFor('curve', E, N)).toBe(3);
    expect(rotFor('cross', W, W)).toBe(0);
  });
});
