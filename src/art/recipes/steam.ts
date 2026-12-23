import { palette } from '../../config/palette';
import { MeshBuilder, beech, brass, cottonPuff, enamel, mulberry32, type V3 } from '../../shared/woodKit';

/** Комочек ваты из трубы */
export function puffMesh(seed: number): MeshBuilder {
  const m = new MeshBuilder();
  cottonPuff(m, mulberry32(seed), 0.2, palette.steam);
  return m;
}

/** Завиток стружки, вылетающий из-под уложенного куска */
export function chipMesh(seed: number): MeshBuilder {
  const rng = mulberry32(seed);
  const m = new MeshBuilder();
  m.use(beech(palette.track.light, { grain: 0.5 }));
  const turns = 0.7 + rng() * 1.1;
  const r0 = 0.05 + rng() * 0.03;
  const pts: { p: V3; side: V3; w: number }[] = [];
  for (let i = 0; i <= 18; i++) {
    const u = i / 18;
    const a = u * turns * Math.PI * 2;
    const r = r0 * (1 - u * 0.62);
    pts.push({
      p: [Math.cos(a) * r, (u - 0.5) * 0.03, 0.06 + Math.sin(a) * r],
      side: [0, 1, 0],
      w: 0.034 + rng() * 0.004,
    });
  }
  m.group({ rz: rng() * 6.28 }, () => m.ribbon(pts));
  return m;
}

/** Крашеные кружочки и ромбики — салют на прибытии */
export function confettiMesh(i: number): MeshBuilder {
  const m = new MeshBuilder();
  const colors = [
    palette.people.blue,
    palette.cars.cream,
    palette.people.purple,
    palette.loco.brass,
    palette.people.white,
  ];
  const color = colors[i % colors.length]!;
  m.use(color === palette.loco.brass ? brass(color) : enamel(color));
  if (i % 2) m.cylinder(0.045, 0.016, 0.005, 18);
  else m.group({ rz: 0.7 }, () => m.box(0.075, 0.075, 0.016, 0.005));
  return m;
}
