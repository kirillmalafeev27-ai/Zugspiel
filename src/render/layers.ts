import type Phaser from 'phaser';

/** Слои мира снизу вверх (план 7.6) */
export interface Layers {
  table: Phaser.GameObjects.Layer;
  felt: Phaser.GameObjects.Layer;
  /** подсветка клеток и пятно света от семафора */
  glow: Phaser.GameObjects.Layer;
  trackShade: Phaser.GameObjects.Layer;
  track: Phaser.GameObjects.Layer;
  ghost: Phaser.GameObjects.Layer;
  shadows: Phaser.GameObjects.Layer;
  objects: Phaser.GameObjects.Layer;
  effects: Phaser.GameObjects.Layer;
  light: Phaser.GameObjects.Layer;
  words: Phaser.GameObjects.Layer;
}

const ORDER = [
  'table',
  'felt',
  'glow',
  'trackShade',
  'track',
  'ghost',
  'shadows',
  'objects',
  'effects',
  'light',
  'words',
] as const;

export function createLayers(scene: Phaser.Scene): Layers {
  const out = {} as Record<(typeof ORDER)[number], Phaser.GameObjects.Layer>;
  ORDER.forEach((name, i) => {
    out[name] = scene.add.layer().setDepth(i);
  });
  return out;
}

export const destroyLayers = (l: Layers): void => {
  for (const name of ORDER) l[name].destroy();
};
