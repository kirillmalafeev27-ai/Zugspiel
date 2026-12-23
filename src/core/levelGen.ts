import { balance } from '../config/balance';
import type { LevelConfig } from '../config/levels';
import { neighbor, type Cell, type Level, type Terrain } from './board';
import { DIRS, N, type Dir } from './pieces';
import { mulberry32, pick, randInt, shuffle, type Rng } from './rng';
import { freeDistance, isBuildable, searchRoute } from './route';

/** Клетки у концов вокзала, лежащие внутри поля (план 2.1.2) */
export function stationEnds(level: Level): Cell[] {
  const dirs: Dir[] = level.station.axis === 0 ? [0, 2] : [1, 3];
  return dirs.map((d) => neighbor(level, level.station.cell, d)).filter((c): c is Cell => c !== null);
}

/** Генератор уровня (план 5). Один сид — всегда одно и то же поле. */
export function generateLevel(
  cfg: LevelConfig,
  seed: number,
  warn: (message: string) => void = () => {},
): Level {
  const rng = mulberry32(seed);
  let [min, max] = cfg.path;
  for (let round = 0; ; round++) {
    for (let i = 0; i < balance.levelGen.attempts; i++) {
      const level = attempt(cfg, seed, rng, min, max);
      if (level) return level;
    }
    min = Math.max(1, min - 1);
    max += 1;
    warn(`Уровень ${cfg.id}, сид ${seed}: поле не нашлось, диапазон пути расширен до ${min}–${max}`);
    if (round > 12) throw new Error(`Уровень ${cfg.id}, сид ${seed}: поле не сгенерировано`);
  }
}

function attempt(cfg: LevelConfig, seed: number, rng: Rng, min: number, max: number): Level | null {
  const { cols, rows } = balance.field;
  const at = (c: number, r: number): Cell => r * cols + c;
  const terrain: Terrain[] = new Array<Terrain>(cols * rows).fill('felt');

  const depotCol = randInt(rng, 1, cols - 2);
  const depot = at(depotCol, rows - 1);
  const start = at(depotCol, rows - 2);
  terrain[depot] = 'depot';

  const stationCell = at(randInt(rng, 0, cols - 1), randInt(rng, 0, balance.levelGen.stationRows - 1));
  const axis = randInt(rng, 0, 1) as 0 | 1;
  terrain[stationCell] = 'station';

  const level: Level = {
    id: cfg.id,
    seed,
    cols,
    rows,
    terrain,
    depot,
    start,
    startHeading: N,
    station: { cell: stationCell, axis },
    platforms: [],
    ponds: [],
    pathLength: 0,
  };
  const ends = stationEnds(level);
  if (ends.length === 0) return null;

  const reserved = new Set<Cell>([depot, start, stationCell, ...ends]);
  const freeCells = (): Cell[] => terrain.flatMap((t, i) => (t === 'felt' && !reserved.has(i) ? [i] : []));

  // пруды: случайное блуждание от первой клетки
  const ponds: Cell[][] = [];
  for (let p = 0; p < cfg.ponds; p++) {
    const size = randInt(rng, balance.levelGen.pondCells[0], balance.levelGen.pondCells[1]);
    const options = freeCells();
    if (!options.length) return null;
    const pond = [pick(rng, options)];
    terrain[pond[0]!] = 'pond';
    while (pond.length < size) {
      const grow = pond.flatMap((c) =>
        DIRS.map((d) => neighbor(level, c, d)).filter(
          (n): n is Cell => n !== null && terrain[n] === 'felt' && !reserved.has(n),
        ),
      );
      if (!grow.length) return null;
      const next = pick(rng, grow);
      terrain[next] = 'pond';
      pond.push(next);
    }
    ponds.push(pond);
  }

  for (const cell of shuffle(rng, freeCells()).slice(0, cfg.props)) {
    terrain[cell] = rng() < 0.62 ? 'tree' : 'house';
  }

  const pathLength = freeDistance(level, start, ends);
  if (pathLength < min || pathLength > max) return null;

  const platforms = placePlatforms(level, rng, freeCells());
  return platforms && { ...level, ponds, platforms, pathLength };
}

/**
 * Платформы: две свободные клетки не рядом друг с другом. Путь через каждую и через обе сразу
 * должен существовать — иначе ★★ или ★★★ на этом поле были бы недостижимы. За одной группой
 * завернуть дёшево, за обеими — заметный крюк: так пассажиры остаются настоящим выбором.
 */
function placePlatforms(level: Level, rng: Rng, free: Cell[]): Cell[] | null {
  const { platformMinStepsFromStart, nearDetour, bothDetour } = balance.levelGen;
  const empty = new Array<null>(level.terrain.length).fill(null);
  const costOf = (visit: Cell[]): number => {
    const route = searchRoute(level, empty, level.start, level.startHeading, visit);
    return route && isBuildable(route) ? route.cost : Infinity;
  };
  const direct = costOf([]);
  const spots = shuffle(rng, free)
    .filter((cell) => freeDistance(level, level.start, [cell]) >= platformMinStepsFromStart)
    .map((cell) => ({ cell, extra: costOf([cell]) - direct }))
    .filter((s) => s.extra < Infinity);

  for (const near of spots) {
    if (near.extra > nearDetour) continue;
    for (const far of spots) {
      if (far === near || DIRS.some((d) => neighbor(level, near.cell, d) === far.cell)) continue;
      const both = costOf([near.cell, far.cell]) - direct;
      if (both >= bothDetour[0] && both <= bothDetour[1]) return [near.cell, far.cell];
    }
  }
  return null;
}
