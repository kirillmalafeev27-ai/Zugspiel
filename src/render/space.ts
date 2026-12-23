import { UNIT } from '../art/ArtFactory';
import { GROUND_Y, HEIGHT_Y } from '../shared/toy3d/engine';

/** Клетки экрана → виртуальные единицы мира. z — высота над столом. */
export const wx = (x: number): number => x * UNIT;
export const wy = (y: number, z = 0): number => (y * GROUND_Y - z * HEIGHT_Y) * UNIT;
export const cellY = (worldY: number): number => worldY / (UNIT * GROUND_Y);
export { UNIT, GROUND_Y, HEIGHT_Y };
