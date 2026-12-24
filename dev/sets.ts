import type { BakeItem } from '../src/shared/toy3d/engine';
import { trackMesh } from '../src/art/recipes/track';
import { treeMesh } from '../src/art/recipes/tree';
import { houseMesh } from '../src/art/recipes/house';
import { personMesh, stationMasterMesh } from '../src/art/recipes/people';

type Item = Omit<BakeItem, 'key' | 'ppu'> & { ppu?: number };

export const sets: Record<string, () => Item[]> = {
  rails: () => [
    { mesh: trackMesh({ kind: 'straight', rot: 0 }, 0.1) },
    { mesh: trackMesh({ kind: 'straight', rot: 1 }, 0.5) },
    { mesh: trackMesh({ kind: 'curve', rot: 0 }, 0.3) },
    { mesh: trackMesh({ kind: 'curve', rot: 1 }, 0.7) },
    { mesh: trackMesh({ kind: 'curve', rot: 2 }, 0.2) },
    { mesh: trackMesh({ kind: 'curve', rot: 3 }, 0.9) },
    { mesh: trackMesh({ kind: 'cross', rot: 0 }, 0.4) },
  ],
  trees: () => [0, 1, 2].flatMap((s) => [{ mesh: treeMesh(s, 5 + s) }, { mesh: treeMesh(s, 50 + s) }]),
  houses: () => [0, 1, 2, 3, 4].map((k) => ({ mesh: houseMesh(k, 7 + k) })),
  people: () => [
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ mesh: personMesh(i, 'stand') })),
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ mesh: personMesh(i, i % 2 ? 'wave' : 'waveHigh') })),
    { mesh: stationMasterMesh('idle') },
    { mesh: stationMasterMesh('up') },
    { mesh: stationMasterMesh('whistle') },
  ],
};
import { locoMesh } from '../src/art/recipes/loco';
import { carMesh } from '../src/art/recipes/cars';
import { MeshBuilder } from '../src/shared/woodKit';
import { compose, rotation } from '../src/shared/toy3d/vec';
void compose;
void rotation;
void MeshBuilder;
sets.train = () => [{ mesh: locoMesh() }, { mesh: carMesh(0) }, { mesh: carMesh(1) }];
import { stationMesh, stationPortalMesh } from '../src/art/recipes/station';
import { paintPotMesh, spoolMesh, tableMesh, toyBlockMesh } from '../src/art/recipes/table';
import { palette } from '../src/config/palette';
import { depotMesh, gateMesh } from '../src/art/recipes/depot';
import { platformMesh, platformSignMesh } from '../src/art/recipes/platform';
import { semaphoreArmMesh, semaphoreLampMesh, semaphorePostMesh } from '../src/art/recipes/semaphore';
import { duckMesh, pondMesh } from '../src/art/recipes/pond';
sets.station = () => [
  { mesh: stationMesh(1, [true, true], 'back') },
  { mesh: stationMesh(1, [true, true], 'front') },
  { mesh: stationMesh(0, [false, true], 'back') },
  { mesh: stationMesh(0, [true, true], 'front') },
  { mesh: stationPortalMesh() },
];
sets.depot = () => [
  { mesh: depotMesh(0, 'back') },
  { mesh: depotMesh(0, 'front') },
  { mesh: depotMesh(1, 'back') },
  { mesh: depotMesh(1, 'front') },
  { mesh: gateMesh(0, 0) },
  { mesh: gateMesh(0, 1) },
  { mesh: gateMesh(1, 0) },
  { mesh: gateMesh(1, 1) },
];
sets.table = () => [
  { mesh: spoolMesh() },
  { mesh: paintPotMesh(palette.people.blue, true) },
  { mesh: paintPotMesh(palette.cars.cream, false) },
  { mesh: toyBlockMesh(palette.people.purple, 1) },
  { mesh: toyBlockMesh(palette.people.blue, 5) },
  { mesh: matSideMesh(7, 9, 's', 3) },
  { mesh: tableMesh(0, 0, 9, 5, 4), shadow: false },
];
sets.small = () => [
  { mesh: platformMesh() },
  { mesh: platformSignMesh() },
  { mesh: semaphorePostMesh() },
  { mesh: semaphoreArmMesh() },
  { mesh: semaphoreLampMesh('green'), shadow: false },
  { mesh: semaphoreLampMesh('yellow'), shadow: false },
  { mesh: semaphoreLampMesh('red'), shadow: false },
  { mesh: duckMesh() },
  {
    mesh: pondMesh(
      [
        [0, 0],
        [1, 0],
        [1, 1],
      ],
      3,
    ),
  },
  {
    mesh: pondMesh(
      [
        [0, 0],
        [0, 1],
      ],
      4,
    ),
  },
];
import { chipMesh, confettiMesh, puffMesh } from '../src/art/recipes/steam';
import { matMesh, matSideMesh } from '../src/art/recipes/mat';
import { trayMesh } from '../src/art/recipes/crate';
import { TOP_CAMERA } from '../src/shared/toy3d/engine';
import { glyphs } from '../src/art/glyphs';
import { woodLetters } from '../src/shared/woodKit';
sets.fx = () => [
  ...[1, 2, 3, 4].map((i) => ({ mesh: puffMesh(i) })),
  ...[1, 2, 3, 4, 5].map((i) => ({ mesh: chipMesh(i) })),
  ...[0, 1, 2, 3, 4].map((i) => ({ mesh: confettiMesh(i) })),
  {
    mesh: trayMesh(2.6, 1.3, [
      { x: -0.6, y: 0, w: 1.0, h: 1.0, z: 0.05 },
      { x: 0.35, y: 0, w: 0.62, h: 0.62, z: 0.08 },
      { x: 0.95, y: 0, w: 0.5, h: 0.5, z: 0.11 },
    ]),
    camera: TOP_CAMERA,
  },
];
sets.mat = () => [{ mesh: matMesh(7, 9, 1) }];
sets.words = () =>
  ['Паровоз', 'KLACK!', 'ABFAHRT!', 'TSCHU-TSCHU'].map((t, i) => {
    const m = new MeshBuilder();
    woodLetters(
      m,
      glyphs(t).list,
      i === 0 ? ['#2f5d4a', '#4f74b8', '#efe3c6', '#7a5aa6', '#8a5a3a', '#4f74b8', '#2f5d4a'] : ['#f4efe6'],
      { seed: i + 3 },
    );
    return { mesh: m, camera: TOP_CAMERA };
  });
import { FIELD_CAMERA, FRONT_CAMERA, WORD_CAMERA } from '../src/shared/toy3d/engine';
import {
  crateBoxMesh,
  driverPortraitMesh,
  knobMesh,
  levelCubeMesh,
  lockMesh,
  skinMesh,
  starMesh,
  carPictureMesh,
  personPictureMesh,
} from '../src/art/recipes/ui';
const flat = { camera: TOP_CAMERA };
sets.ui = () => [
  { mesh: skinMesh('board', 5.8, 5), ...flat },
  { mesh: skinMesh('sign', 5.4, 1.2), ...flat },
  { mesh: skinMesh('plaque', 5.2, 0.6), ...flat },
  { mesh: skinMesh('bar', 2.6, 0.9), ...flat },
  { mesh: skinMesh('bar:good', 2.6, 0.9), ...flat },
  { mesh: skinMesh('bar:bad', 2.6, 0.9), ...flat },
  { mesh: skinMesh('tray', 2.5, 1.02), ...flat },
  { mesh: skinMesh('pegs', 1.1, 0.8), ...flat },
  { mesh: skinMesh('clock', 0.8, 0.8), ...flat },
  { mesh: skinMesh('button:blue', 3.6, 0.95), ...flat },
  { mesh: skinMesh('button:birch', 2.6, 0.85), ...flat },
  { mesh: skinMesh('button:purple', 2.6, 0.85), ...flat },
  { mesh: skinMesh('round', 0.75, 0.75), ...flat },
  { mesh: skinMesh('round:birch', 0.75, 0.75), ...flat },
];
sets.ui2 = () => [
  { mesh: skinMesh('card', 4.6, 3.4), ...flat },
  { mesh: skinMesh('photo', 3, 2.2), ...flat },
  { mesh: skinMesh('bubble', 4, 1.6), ...flat },
  { mesh: skinMesh('groove', 3, 0.3), ...flat },
  { mesh: skinMesh('chip', 1.4, 0.5), ...flat },
  { mesh: crateBoxMesh(), camera: FIELD_CAMERA },
  { mesh: levelCubeMesh('1', palette.people.blue, 3, true), camera: FIELD_CAMERA },
  { mesh: levelCubeMesh('4', palette.people.purple, 1, true), camera: FIELD_CAMERA },
  { mesh: levelCubeMesh('6', palette.people.brown, 0, false), camera: FIELD_CAMERA },
  { mesh: levelCubeMesh('∞', palette.loco.body, 2, true), camera: FIELD_CAMERA },
  { mesh: lockMesh(), camera: FIELD_CAMERA },
  { mesh: starMesh(true), camera: WORD_CAMERA },
  { mesh: starMesh(false), camera: WORD_CAMERA },
  { mesh: driverPortraitMesh(), camera: FRONT_CAMERA, ppu: 300 },
  { mesh: carPictureMesh(0, 2), camera: FIELD_CAMERA },
  { mesh: personPictureMesh(1), camera: FRONT_CAMERA },
  { mesh: knobMesh(), ...flat },
];
import {
  SCENERY,
  WAGONS,
  hornMesh,
  driverWheelMesh,
  pilotWheelMesh,
  profileLocoMesh,
  rodMesh,
  wagonMesh,
  wagonWheelMesh,
} from '../src/art/recipes/topics';
import { SIDE_CAMERA } from '../src/shared/toy3d/engine';
const side = { camera: SIDE_CAMERA };
sets.topics = () => [
  { mesh: profileLocoMesh(), ...side },
  { mesh: driverWheelMesh(), ...side },
  { mesh: pilotWheelMesh(), ...side },
  { mesh: rodMesh(), ...side },
  ...WAGONS.map((_, i) => ({ mesh: wagonMesh(i), ...side })),
  { mesh: wagonWheelMesh(), ...side },
  { mesh: hornMesh(), ...side, ppu: 260 },
  { mesh: hornMesh(), camera: FRONT_CAMERA, ppu: 260 },
  ...Object.values(SCENERY).map((f) => ({ mesh: f(), ...side })),
];
sets.ui3 = () => [
  { mesh: skinMesh('drawer', 5, 0.72), ...flat },
  { mesh: skinMesh('ticket', 4.7, 0.84), ...flat },
  { mesh: skinMesh('window', 5.4, 1.6), ...flat },
  { mesh: skinMesh('meadow', 5.2, 2.1), ...flat },
  { mesh: skinMesh('meadow', 7, 2.1), ...flat },
];
