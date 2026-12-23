import { canPass, neighbor, passBit, type Cell, type Level, type Pieces } from './board';
import { axisOf, exitOf, type Dir } from './pieces';
import type { Train } from './train';

/**
 * Обрыв — первое место перед паровозом, где путь кончается или не стыкуется.
 * `cell` — клетка, куда нужно положить кусок. Если путь упёрся в стену, это последняя
 * не пройденная клетка перед ней (её ещё можно заменить) или null, если чинить уже нечего.
 */
export interface Front {
  kind: 'gap' | 'mismatch' | 'wall' | 'station';
  cell: Cell | null;
  /** курс, которым паровоз въедет в `cell` */
  heading: Dir;
  /** через сколько шагов паровоз въедет в `cell`; 1 — следующим шагом */
  steps: number;
}

export type StepResult =
  | { ok: true; cell: Cell; exit: Dir }
  | { ok: false; reason: 'gap' | 'mismatch' | 'wall'; cell: Cell | null }
  | { ok: 'station'; cell: Cell };

/** Что будет, если паровоз из `cell` поедет курсом `heading` (план 2.4.4) */
export function probeStep(level: Level, pieces: Pieces, cell: Cell, heading: Dir): StepResult {
  const next = neighbor(level, cell, heading);
  if (next === null) return { ok: false, reason: 'wall', cell: null };
  if (next === level.station.cell) {
    return axisOf(heading) === level.station.axis
      ? { ok: 'station', cell: next }
      : { ok: false, reason: 'wall', cell: next };
  }
  if (level.terrain[next] !== 'felt') return { ok: false, reason: 'wall', cell: next };
  const piece = pieces[next];
  if (!piece) return { ok: false, reason: 'gap', cell: next };
  const exit = exitOf(piece, heading);
  if (piece.passed !== 0 && !(exit !== null && canPass(piece, heading))) {
    return { ok: false, reason: 'wall', cell: next };
  }
  if (exit === null) return { ok: false, reason: 'mismatch', cell: next };
  return { ok: true, cell: next, exit };
}

/**
 * Пройти по уложенным рельсам до обрыва или вокзала. `onStep` получает каждую клетку,
 * по которой паровоз ещё проедет.
 */
export function findFrontOf(
  level: Level,
  pieces: Pieces,
  train: Pick<Train, 'cell' | 'heading'>,
  onStep?: (cell: Cell) => void,
): Front {
  // отмечаем проезд по копии: крестовину в запасе пути тоже можно пройти только дважды и поперёк
  const ahead = pieces.slice();
  let { cell, heading } = train;
  let steps = 0;
  let last: { cell: Cell; heading: Dir; steps: number } | null = null;

  for (;;) {
    const r = probeStep(level, ahead, cell, heading);
    steps++;
    if (r.ok === 'station') return { kind: 'station', cell: r.cell, heading, steps };
    if (r.ok === false) {
      if (r.reason === 'gap' || r.reason === 'mismatch') {
        return { kind: r.reason, cell: r.cell, heading, steps };
      }
      return last ? { kind: 'wall', ...last } : { kind: 'wall', cell: null, heading, steps };
    }
    onStep?.(r.cell);
    const piece = ahead[r.cell]!;
    // чинить можно только клетку, по которой паровоз ещё не проезжал — ни раньше, ни в этом запасе
    if (piece.passed === 0) last = { cell: r.cell, heading, steps };
    else if (last?.cell === r.cell) last = null;
    ahead[r.cell] = { ...piece, passed: piece.passed | passBit(heading) };
    cell = r.cell;
    heading = r.exit;
  }
}
