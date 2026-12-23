/** Верстак для рецептов: `art.html?set=rails&ppu=200&samples=32` — все предметы набора рядом на фетре */
import { ToyEngine, type BakeItem, type Tile } from '../src/shared/toy3d/engine';
import { sets } from './sets';
import { fontsReady } from './fonts';

const q = new URLSearchParams(location.search);
const ppu = Number(q.get('ppu') ?? 160);
const samples = Number(q.get('samples') ?? 24);
const wide = Number(q.get('w') ?? 1200);
const bg = q.get('bg') ?? '#3f7a3a';

async function run(): Promise<void> {
  await fontsReady();
  const list = sets[q.get('set') ?? 'rails']!();
  const engine = ToyEngine.create();
  if (!engine) throw new Error('нет WebGL2');
  const t0 = performance.now();
  const items: BakeItem[] = list.map((it, i) => ({ key: `i${i}`, ppu, ...it }));
  const tris = items.reduce((a, i) => a + ('triangleCount' in i.mesh ? i.mesh.triangleCount : 0), 0);
  const tiles = await engine.bake(items, { samples });
  const ms = Math.round(performance.now() - t0);
  const c = document.createElement('canvas');
  c.width = wide;
  c.height = 2400;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, c.height);
  const put = (t: Tile | undefined, x: number, y: number, k: number): void => {
    if (!t) return;
    const s = k / t.ppu;
    g.drawImage(t.page, t.x, t.y, t.w, t.h, x - t.ox * s, y - t.oy * s, t.w * s, t.h * s);
  };
  let x = 10;
  let y = 10;
  let row = 0;
  for (const it of items) {
    const t = tiles.get(it.key)!;
    const w = t.w + 20;
    if (x + w > c.width) {
      x = 10;
      y += row;
      row = 0;
    }
    put(tiles.get(`${it.key}:shadow`), x + t.ox, y + t.oy, it.ppu);
    put(t, x + t.ox, y + t.oy, it.ppu);
    x += w + it.ppu * 0.25;
    row = Math.max(row, t.h + 20);
  }
  const out = document.createElement('canvas');
  out.width = wide;
  out.height = y + row + 10;
  out.getContext('2d')!.drawImage(c, 0, 0);
  document.body.append(out);
  document.title = `ready ${ms}ms ${tris}tris`;
}
run().catch((e: unknown) => {
  document.title = 'error';
  document.body.textContent = String(e instanceof Error ? e.stack : e);
});
