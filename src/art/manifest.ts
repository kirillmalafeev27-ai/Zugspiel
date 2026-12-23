import type { Level } from '../core/board';
import { DIRS, ROTATIONS, type Piece, type PieceKind } from '../core/pieces';
import type { Orientation } from '../render/orientation';
import type { BakeItem } from '../shared/toy3d/engine';
import { palette } from '../config/palette';
import { DEPOT_CLOCK_R, GATE_FRAMES, depotMesh, gateMesh, type Out } from './recipes/depot';
import { HOUSE_KINDS, houseMesh } from './recipes/house';
import { matMesh, matSideMesh, type Side } from './recipes/mat';
import { personMesh, stationMasterMesh, type PersonPose } from './recipes/people';
import { platformMesh, platformSignMesh } from './recipes/platform';
import { duckMesh, pondMesh, type PondShape } from './recipes/pond';
import { semaphoreArmMesh, semaphoreLampMesh, semaphorePostMesh } from './recipes/semaphore';
import { STATION_CLOCK_R, clockHandMesh, stationMesh, stationPortalMesh } from './recipes/station';
import { chipMesh, confettiMesh, puffMesh } from './recipes/steam';
import { paintPotMesh, spoolMesh, tableMesh, toyBlockMesh } from './recipes/table';
import { cursorMesh, ghostMesh, hintMesh, trackMesh } from './recipes/track';
import { TREE_SIZES, treeMesh } from './recipes/tree';

/**
 * Ключи всех текстур мира (план 7.3.2). Сцены просят картинку по ключу и не знают, откуда она:
 * чтобы заменить процедурный арт рисованным, достаточно положить PNG под тем же ключом
 * (см. ArtFactory.override).
 */
export const keys = {
  track: (p: Piece, variant: number): string => `track:${p.kind}:${p.rot}:${variant % TRACK_VARIANTS}`,
  ghost: (p: Piece): string => `ghost:${p.kind}:${p.rot}`,
  hint: (p: Piece): string => `hint:${p.kind}:${p.rot}`,
  cursor: 'cursor',
  tree: (size: number, variant: number): string => `tree:${size}:${variant % TREE_VARIANTS}`,
  house: (kind: number): string => `house:${kind % HOUSE_KINDS}`,
  person: (i: number, pose: PersonPose): string => `person:${i}:${pose}`,
  master: (pose: 'idle' | 'up' | 'whistle'): string => `master:${pose}`,
  platform: 'platform',
  platformSign: 'platform:sign',
  post: 'semaphore:post',
  arm: 'semaphore:arm',
  lamp: (c: 'green' | 'yellow' | 'red'): string => `semaphore:${c}`,
  duck: (left: boolean): string => (left ? 'duck:left' : 'duck:right'),
  gate: (frame: number): string => `gate:${frame}`,
  depot: (part: 'back' | 'front'): string => `depot:${part}`,
  depotHand: 'depot:hand',
  station: (part: 'back' | 'front' | 'portal'): string => `station:${part}`,
  stationHand: 'station:hand',
  mat: 'mat',
  matSide: 'mat:side',
  table: 'table',
  pond: (i: number): string => `pond:${i}`,
  puff: (i: number): string => `puff:${i % PUFFS}`,
  chip: (i: number): string => `chip:${i % CHIPS}`,
  confetti: (i: number): string => `confetti:${i % CONFETTI}`,
  prop: (i: number): string => `prop:${i % PROPS}`,
} as const;

export const TRACK_VARIANTS = 2;
export const TREE_VARIANTS = 2;
export const PUFFS = 4;
export const CHIPS = 5;
export const CONFETTI = 5;
export const PROPS = 5;

const KINDS: readonly PieceKind[] = ['straight', 'curve', 'cross'];
export const allPieces = (): Piece[] =>
  KINDS.flatMap((kind) => Array.from({ length: ROTATIONS[kind] }, (_, rot): Piece => ({ kind, rot })));

type Recipe = Omit<BakeItem, 'ppu'>;

/** Арт, который не зависит ни от уровня, ни от поворота поля */
export function commonRecipes(): Recipe[] {
  const out: Recipe[] = [];
  for (const p of allPieces()) {
    for (let v = 0; v < TRACK_VARIANTS; v++)
      out.push({ key: keys.track(p, v), mesh: trackMesh(p, (0.17 + v * 0.43 + p.rot * 0.21) % 1) });
    out.push({ key: keys.ghost(p), mesh: ghostMesh(p), shadow: false });
    if (p.kind !== 'cross') out.push({ key: keys.hint(p), mesh: hintMesh(p), shadow: false });
  }
  TREE_SIZES.forEach((_, s) => {
    for (let v = 0; v < TREE_VARIANTS; v++)
      out.push({ key: keys.tree(s, v), mesh: treeMesh(s, 5 + s + v * 45) });
  });
  for (let k = 0; k < HOUSE_KINDS; k++) out.push({ key: keys.house(k), mesh: houseMesh(k, 7 + k) });
  for (let i = 0; i < 6; i++)
    for (const pose of ['stand', 'wave', 'jump'] as const)
      out.push({ key: keys.person(i, pose), mesh: personMesh(i, pose) });
  for (const pose of ['idle', 'up', 'whistle'] as const)
    out.push({ key: keys.master(pose), mesh: stationMasterMesh(pose) });
  out.push(
    { key: keys.platform, mesh: platformMesh() },
    { key: keys.platformSign, mesh: platformSignMesh() },
    { key: keys.post, mesh: semaphorePostMesh() },
    { key: keys.arm, mesh: semaphoreArmMesh(), shadow: false },
    { key: keys.cursor, mesh: cursorMesh(), shadow: false },
    { key: keys.depotHand, mesh: clockHandMesh(DEPOT_CLOCK_R), shadow: false },
    { key: keys.stationHand, mesh: clockHandMesh(STATION_CLOCK_R), shadow: false },
    { key: keys.duck(false), mesh: duckMesh(false) },
    { key: keys.duck(true), mesh: duckMesh(true) },
  );
  for (const c of ['green', 'yellow', 'red'] as const)
    out.push({ key: keys.lamp(c), mesh: semaphoreLampMesh(c), shadow: false });
  return out;
}

/** Летучая мелочь: вата, стружка, конфетти — отдельным листом */
export function particleRecipes(): Recipe[] {
  return [
    ...Array.from({ length: PUFFS }, (_, i) => ({ key: keys.puff(i), mesh: puffMesh(i + 1), shadow: false })),
    ...Array.from({ length: CHIPS }, (_, i) => ({ key: keys.chip(i), mesh: chipMesh(i + 1), shadow: false })),
    ...Array.from({ length: CONFETTI }, (_, i) => ({
      key: keys.confetti(i),
      mesh: confettiMesh(i),
      shadow: false,
    })),
  ];
}

export const outOf = (o: Orientation): Out => (o.landscape ? 1 : 0);
export const sideOf = (o: Orientation): Side => (o.landscape ? 'w' : 's');

/** Арт, который зависит от поворота поля */
export function orientedRecipes(o: Orientation): Recipe[] {
  const out = outOf(o);
  return [
    { key: keys.mat, mesh: matMesh(o.cols, o.rows, 11, sideOf(o)) },
    { key: keys.depot('back'), mesh: depotMesh(out, 'back') },
    { key: keys.depot('front'), mesh: depotMesh(out, 'front') },
    ...Array.from({ length: GATE_FRAMES }, (_, i) => ({
      key: keys.gate(i),
      mesh: gateMesh(out, i / (GATE_FRAMES - 1)),
    })),
  ];
}

/** Что у вокзала на экране: ось пути и какие концы лежат внутри поля */
export function stationView(level: Level, o: Orientation): { axis: 0 | 1; open: boolean[] } {
  const axis = (o.landscape ? 1 - level.station.axis : level.station.axis) as 0 | 1;
  const { x, y } = o.at(level.station.cell);
  const ends = axis === 0 ? DIRS.filter((d) => d % 2 === 0) : DIRS.filter((d) => d % 2 === 1);
  const open = ends.map((d) => {
    const nx = x + [0, 1, 0, -1][d]!;
    const ny = y + [-1, 0, 1, 0][d]!;
    return nx >= 0 && ny >= 0 && nx < o.cols && ny < o.rows;
  });
  return { axis, open };
}

/** Пруд на экране: опорная клетка и смещения остальных */
export function pondView(
  cells: readonly number[],
  o: Orientation,
): { x: number; y: number; shape: PondShape } {
  const at = cells.map((c) => o.at(c));
  const base = at[0]!;
  return { ...base, shape: at.map((p): [number, number] => [p.x - base.x, p.y - base.y]) };
}

/** Арт конкретного поля: вокзал, пруды, прорезь в рамке */
export function levelRecipes(level: Level, o: Orientation): Recipe[] {
  const s = stationView(level, o);
  const depot = o.at(level.depot);
  const out: Recipe[] = [
    { key: keys.station('back'), mesh: stationMesh(s.axis, s.open, 'back') },
    { key: keys.station('front'), mesh: stationMesh(s.axis, s.open, 'front') },
    { key: keys.matSide, mesh: matSideMesh(o.cols, o.rows, sideOf(o), o.landscape ? depot.y : depot.x) },
    ...level.ponds.map((cells, i) => ({
      key: keys.pond(i),
      mesh: pondMesh(pondView(cells, o).shape, level.seed + i * 17),
    })),
  ];
  if (s.axis === 0) out.push({ key: keys.station('portal'), mesh: stationPortalMesh() });
  return out;
}

/** Мастерская вокруг коврика */
export function propRecipes(): Recipe[] {
  return [
    { key: keys.prop(0), mesh: spoolMesh() },
    { key: keys.prop(1), mesh: paintPotMesh(palette.people.blue, true) },
    { key: keys.prop(2), mesh: paintPotMesh(palette.cars.cream, false) },
    { key: keys.prop(3), mesh: toyBlockMesh(palette.people.purple, 1) },
    { key: keys.prop(4), mesh: toyBlockMesh(palette.people.blue, 5) },
  ];
}

export const tableRecipe = (x: number, y: number, w: number, h: number): Recipe => ({
  key: keys.table,
  mesh: tableMesh(x, y, w, h, 4),
  shadow: false,
  exposure: 0.82,
});
