/**
 * Симуляция ботами на настоящем движке правил, без графики (план 14).
 *
 *   npm run sim                                  — все уровни, все боты
 *   npm run sim -- --level 4 --runs 2000         — один уровень
 *   npm run sim -- --bot careful --p 0.65 --median 8
 */
import { levels, levelById } from '../src/config/levels';
import { BOTS, type BotKind } from '../src/core/bots';
import { runMany, type SimReport } from './simCore';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

const runs = Number(arg('runs') ?? 400);
const p = Number(arg('p') ?? 0.8);
const median = Number(arg('median') ?? 5);
const seed = Number(arg('seed') ?? 1);
const picked = arg('level');
const list = picked ? picked.split(',').map((id) => levelById(Number(id))) : levels;
const bots = (arg('bot')?.split(',') as BotKind[] | undefined) ?? BOTS;

const pct = (x: number): string => `${Math.round(x * 100)}`.padStart(3);
const NAMES: Record<BotKind, string> = {
  careful: 'осторожный',
  direct: 'прямой',
  greedy: 'жадный',
  frontOnly: 'только перед паровозом',
};

console.log(`Раундов: ${runs}, p = ${p}, медиана ответа ${median} с\n`);
console.log(
  ['Ур.', 'Бот'.padEnd(23), ' ★', ' ★★', '★★★', 'обрыв/стык/стена', 'уложено', 'ящик', 'замен', 'минут'].join(
    ' | ',
  ),
);
for (const cfg of list) {
  for (const bot of bots) {
    const r: SimReport = runMany(cfg, bot, { runs, p, medianSec: median, seed });
    console.log(
      [
        (cfg.endless ? '∞' : String(cfg.id)).padEnd(3),
        NAMES[bot].padEnd(23),
        pct(r.win),
        pct(r.two),
        pct(r.three),
        `${pct(r.causes.gap)} / ${pct(r.causes.mismatch)} / ${pct(r.causes.wall)}`.padEnd(16),
        r.laid.toFixed(1).padStart(7),
        r.crated.toFixed(1).padStart(4),
        r.replaced.toFixed(1).padStart(5),
        (r.seconds / 60).toFixed(1).padStart(5),
      ].join(' | '),
    );
  }
}
