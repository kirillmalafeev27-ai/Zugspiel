import { palette } from '../config/palette';
import { WORD_CAMERA, type BakeItem } from '../shared/toy3d/engine';
import { MeshBuilder, woodLetters } from '../shared/woodKit';
import { glyphs } from './glyphs';

/** Высота букв слова-звука и цифр отсчёта, в клетках */
export const WORD_SIZE = 0.5;
export const DIGIT_SIZE = 0.8;

const P = palette;
/** Крашеные бруски слов: ни зелёных, ни жёлтых, ни красных — эти цвета у семафора */
const SETS: readonly (readonly string[])[] = [
  [P.people.white],
  [P.cars.cream, P.people.white],
  [P.people.white, P.pond.varnish],
];

/**
 * Слово из деревянных букв. Единица модели — высота заглавной буквы; на экране она равна `size`
 * клеток, поэтому и чёткость берётся под этот размер (масштаб ставит Words).
 */
export function wordItem(
  key: string,
  text: string,
  ppu: number,
  size: number,
  colors?: readonly string[],
): BakeItem {
  const m = new MeshBuilder();
  const seed = [...text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  woodLetters(m, glyphs(text).list, colors ?? SETS[seed % SETS.length]!, { seed, side: P.frame.light });
  return { key, mesh: m, ppu: ppu * size, camera: WORD_CAMERA, shadow: true, exposure: 0.9 };
}

/** Название игры в меню: каждая буква — своего цвета игрушечной краски */
export const TITLE_COLORS = [
  P.loco.body,
  P.people.blue,
  P.cars.cream,
  P.people.purple,
  P.people.brown,
  P.cars.blue,
  P.people.white,
];
