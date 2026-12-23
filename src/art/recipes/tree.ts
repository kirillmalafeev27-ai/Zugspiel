import { palette } from '../../config/palette';
import { MeshBuilder, mulberry32, spanbaum } from '../../shared/woodKit';

/** Три высоты деревца; у каждого сида — свои завитки */
export const TREE_SIZES = [
  { height: 0.78, radius: 0.36 },
  { height: 0.98, radius: 0.38 },
  { height: 1.18, radius: 0.36 },
] as const;

export function treeMesh(size: number, seed: number): MeshBuilder {
  const m = new MeshBuilder();
  spanbaum(m, mulberry32(seed), TREE_SIZES[size]!, { ...palette.tree, deep: palette.deep.crown });
  return m;
}
