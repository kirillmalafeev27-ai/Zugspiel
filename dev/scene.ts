/** Стенд сцены без интерфейса: `scene.html?mode=menu|round&level=4&seed=3&bot=careful&t=30&samples=8` */
import Phaser from 'phaser';
import { Workshop } from '../src/art/Workshop';
import { balance } from '../src/config/balance';
import { levelById } from '../src/config/levels';
import { botMove } from '../src/core/bots';
import { generateLevel } from '../src/core/levelGen';
import { Round } from '../src/game/Round';
import { menuLevel } from '../src/render/menuLevel';
import { GROUND_Y } from '../src/render/space';
import { GameScene, cellSizeFor, type Viewport } from '../src/scenes/GameScene';
import { ToyEngine } from '../src/shared/toy3d/engine';
import { fontsReady } from './fonts';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => Number(q.get(k) ?? d);

async function run(): Promise<void> {
  await fontsReady();
  const engine = ToyEngine.create();
  if (!engine) throw new Error('нет WebGL2');
  const dpr = Math.min(devicePixelRatio, 2);
  const w = innerWidth;
  const h = innerHeight;
  const scene = new GameScene();
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent: document.body,
    width: w * dpr,
    height: h * dpr,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / dpr },
    backgroundColor: '#b99a6d',
    banner: false,
    audio: { noAudio: true },
    scene: [scene],
  });
  await new Promise<void>((r) => game.events.once(Phaser.Core.Events.READY, () => r()));
  await new Promise((r) => setTimeout(r, 50));
  const landscape = w / h >= 1.2;
  const view: Viewport = {
    w,
    h,
    dpr,
    landscape,
    field: { x: 0, y: num('top', 0), w: num('fw', w), h: num('fh', h) - num('top', 0) },
  };
  scene.setViewport(view);
  scene.look = { calm: q.has('calm'), low: q.has('low'), hints: !q.has('nohints') };
  const cell = cellSizeFor(view.field, scene.o.cols, scene.o.rows);
  const ppu = Math.round(Math.min(balance.quality.maxTexelsPerCell, cell * dpr));
  const shop = new Workshop(game.textures, engine);
  shop.samples = num('samples', 10);
  const level =
    q.get('mode') === 'menu' ? menuLevel : generateLevel(levelById(num('level', 4)), num('seed', 3));
  const cx = view.field.x + view.field.w / 2;
  const x0 = (scene.o.cols - 1) / 2 - cx / cell;
  const midY = scene.o.rows / 2 - 0.7;
  const t0 = performance.now();
  await shop.prepare(
    {
      ppu,
      o: scene.o,
      level,
      table: {
        x: x0 - 0.5,
        y: midY - h / cell / GROUND_Y / 1.6,
        w: w / cell + 1,
        h: (h / cell / GROUND_Y) * 1.3,
      },
      words: 'de',
      low: q.has('low'),
    },
    (u) => (document.title = `пекётся ${Math.round(u * 100)}%`),
  );
  const baked = Math.round(performance.now() - t0);
  scene.install(shop.art, shop.models);
  scene.artPpu = ppu;
  Object.assign(window, { scene, game, shop });
  if (q.get('mode') === 'menu') {
    scene.showMenu();
  } else {
    const config = levelById(num('level', 4));
    const round = new Round(config, level, { tMedSec: 5, accuracy: 0.8 });
    scene.showRound(round);
    const bot = q.get('bot');
    const step = (): void => {
      if (round.over) return;
      const m = botMove(round.state, (bot ?? 'careful') as 'careful');
      if (m) {
        round.act(m);
        round.act({ type: 'ANSWER', correct: true, timeMs: 3000 });
      }
    };
    const t = num('t', 0);
    if (t > 0) {
      round.running = true;
      if (bot) for (let i = 0; i < num('n', 6); i++) step();
      round.skip(t * 1000);
    }
    Object.assign(window, { round, step });
    if (q.has('run')) {
      round.start();
      if (bot) setInterval(step, num('every', 3000));
    }
    if (q.has('ghost')) round.act({ type: 'SET_INTENT', kind: 'lay', cell: num('ghost', 0) });
  }
  await new Promise((r) => setTimeout(r, num('wait', 600)));
  document.title = `ready ${baked}ms ppu ${ppu} cell ${Math.round(cell)}`;
}
run().catch((e: unknown) => {
  document.title = 'error';
  document.body.textContent = String(e instanceof Error ? e.stack : e);
});
