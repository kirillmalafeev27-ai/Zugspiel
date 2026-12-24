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

  // ── дальше — мелочи, которых в плане нет: их видно, только если приглядеться ──

  /** белила и сажа: ими осветляют кромки и чередуют доски */
  white: '#ffffff',
  black: '#000000',
  /** дерево без краски, но и не бук: палочки, пол будки, стружка, торцы букв */
  plain: { stick: '#caa06a', floor: '#7a5c40', shavings: '#e9d7b4', block: '#d9b98a' },
  /** слоновая кость: буквы вывесок, ободки табличек, стекло фонаря */
  ivory: { letter: '#fdf6e6', lamp: '#fbf3e0', beam: '#e9dfc8', rim: '#e9dcc0', line: '#f3e6c8' },
  metal: { spoke: '#8f8a80', needle: '#c9ccd2', tin: '#b9bcc0', ferrule: '#d9c08a', slot: '#6d4d1c' },
  lacquer: { coal: '#1d1c1f', shield: '#201f22', keyhole: '#3a2a14', glass: '#dfe8ee' },
  face: { eye: '#1d1714', mouth: '#8a4436' },
  hair: {
    dark: '#4a3020',
    brown: '#6b4a2a',
    black: '#2f2420',
    chestnut: '#7a4e2c',
    umber: '#3a2a20',
    grey: '#8d8a86',
    hero: '#5a3a24',
  },
  hats: { bowler: '#33302f', top: '#2b2a33', straw: '#cdb48a', visor: '#26262b' },
  suitcase: '#6f5a4c',
  /** чем притемняют: щели стола, лунки, гнёзда в лотке, глубина кроны */
  deep: {
    deck: '#1c2a3c',
    table: '#3a2716',
    seat: '#120c08',
    slot: '#0e1c0d',
    crown: '#0c2a18',
    carved: '#101010',
  },
  /** чем высветляют крыши: на тёмном фетре скат не должен сливаться в пятно */
  roofLight: { tile: '#c4b3a4', chimney: '#c8a58a' },
  /** краска линз: такая, чтобы после «проявки» на экране вышел ровно цвет огня */
  lens: { green: '#38a961', yellow: '#d79a3d', red: '#e0322d' },

  /** доски интерфейса; берёза брусков светлее и холоднее бука рельсов */
  ui: {
    birch: '#eddcbc',
    plaque: '#f4e8cd',
    card: '#efe0c2',
    bubble: '#f4e8d0',
    goodStain: '#3a6b48',
    badStain: '#7a3428',
  },

  /** задник на экране тем: фанерные облака и холмы */
  diorama: { sky: '#a9cbd8', cloud: '#fbf4e6', far: '#9db59a', near: '#6f9a72', grass: '#48744c' },

  /** свет комнаты: лампа, сумерки к краям, вечернее окно, пылинки и блики */
  glow: {
    lamp: ['#ffc470', '#ffb05c', '#ff9646'],
    dusk: ['#ffffff', '#fffaf0', '#ead6bd', '#a98a75', '#6a5257', '#44354a'],
    window: '#96baff',
    mote: ['#fff4d6', '#ffeec8'],
    glint: ['#fffcf0', '#fff0c8', '#ffe2a0'],
    ray: '#fff4d6',
    ripple: '#ebf6ff',
    spark: '#fff8e2',
  },
  /** стол, пока он ещё не испечён */
  backdrop: '#b99a6d',
} as const;

/** Число 0xRRGGBB для Phaser */
export const hex = (css: string): number => parseInt(css.slice(1), 16);

/** Тот же цвет, но прозрачный: для градиентов на Canvas 2D */
export const fade = (css: string, alpha: number): string => {
  const n = hex(css);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
};
