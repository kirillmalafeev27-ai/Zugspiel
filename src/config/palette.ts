/** Все цвета игры (план 7.2). Цвета закреплены за смыслом — см. план 7.1. */
export const palette = {
  table: '#e9dcc3',
  tableGrain: '#d6c3a0',
  frame: { wood: '#a8784a', light: '#c99a66', dark: '#7a5432' },
  // фетр темнее, чем в плане: так бук, призрак и крыло семафора проходят тест 8.4
  felt: { base: '#306434', light: '#4e8c47', dark: '#264f27', stitch: '#7fb673' },
  track: { wood: '#e2c08d', light: '#f3dcb0', dark: '#b8925c', groove: '#6b4a2a' },
  ghost: '#ffffff',

  pond: { felt: '#3f78b8', varnish: '#a9d4f5', rim: '#2e5a8a' },
  tree: { crown: '#2f7a3e', curl: '#6ab86f', trunk: '#8a5a33' },
  house: { wall: '#f3ead7', roof: '#6b4a3a', window: '#ffe2a0', frame: '#4a3020' },
  depot: { wall: '#d9c6a3', roof: '#5a4636', door: '#6b4a2a' },
  station: { wall: '#f6efe0', roof: '#4f6f8f', clock: '#ffffff', sign: '#2b3a55', buffer: '#3b3b3b' },

  // паровоз и вагоны
  loco: { body: '#2f5d4a', cab: '#22413a', brass: '#d8b45a', wheels: '#3a3a3a', chimney: '#1f1f1f' },
  cars: { blue: '#3f6fa8', cream: '#efe3c6', roof: '#5a4a3a' },

  // человечки — без зелёного, жёлтого и красного
  people: {
    blue: '#4f74b8',
    purple: '#7a5aa6',
    brown: '#8a5a3a',
    white: '#f4efe6',
    skin: '#f2c9a0',
    cheek: '#e89a8a',
  },
  hero: { cap: '#2f4f7a', scarf: '#ff7a1a', coat: '#3b4a5e', skin: '#f2c094' },
  stationMaster: { coat: '#2b3a55', cap: '#2b3a55', wand: '#ffffff' },

  // семафор — единственные светящиеся огни
  signal: {
    green: '#3ddc84',
    yellow: '#ffd23f',
    red: '#ff3b30',
    post: '#3b3b3b',
    arm: '#f4f4f4',
    armStripe: '#3b3b3b',
  },

  steam: '#ffffff',
  good: '#3ddc84',
  bad: '#ff4d4d',
} as const;

/** Число 0xRRGGBB для Phaser */
export const hex = (css: string): number => parseInt(css.slice(1), 16);
