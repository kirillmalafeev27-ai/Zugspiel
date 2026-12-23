import { palette } from '../../config/palette';
import { MeshBuilder, brass, enamel, mixCss, paint, woodGrain } from '../../shared/woodKit';

/**
 * Ящик-очередь. Единица — как у клетки; крупная ячейка для текущего куска и две поменьше на
 * ступеньках. Вид сверху: на экране это лоток, лежащий у края стола.
 */
export function trayMesh(
  w: number,
  h: number,
  slots: readonly { x: number; y: number; w: number; h: number; z: number }[],
): MeshBuilder {
  const m = new MeshBuilder();
  const wood = palette.frame;
  m.use(woodGrain(wood.dark, { axis: 'x', seed: 0.2 })).box(w, h, 0.05, 0.02);
  const t = 0.075;
  m.use(woodGrain(wood.wood, { axis: 'x', seed: 0.5 }));
  for (const s of [-1, 1]) m.group({ at: [0, s * (h / 2 - t / 2), 0] }, () => m.box(w, t, 0.2, 0.026, 3));
  m.use(woodGrain(wood.wood, { axis: 'y', seed: 0.8 }));
  for (const s of [-1, 1]) m.group({ at: [s * (w / 2 - t / 2), 0, 0] }, () => m.box(t, h, 0.2, 0.026, 3));
  for (const s of slots) {
    m.use(paint(mixCss(palette.felt.dark, palette.deep.slot, 0.22), { rough: 0.9, coat: 0, grain: 0.3 }));
    m.group({ at: [s.x, s.y, 0.02] }, () => m.box(s.w, s.h, s.z, 0.03, 3));
  }
  m.use(brass(palette.loco.brass));
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      m.group({ at: [sx * (w / 2 - t / 2), sy * (h / 2 - t / 2), 0.196] }, () =>
        m.ellipsoid(0.02, 0.02, 0.01, 14),
      );
  void enamel;
  return m;
}
