import { MAX_BONES } from '../shared/toy3d/glsl';
import {
  IDENTITY,
  applyPoint,
  compose,
  poseMat,
  scaling,
  translation,
  type Mat,
  type Pose,
  type V3,
} from '../shared/toy3d/vec';

/** Кости живой модели: матрицы 3×4 построчно, как их ждёт шейдер */
export class Rig {
  readonly bones = new Float32Array(MAX_BONES * 12);

  set(bone: number, m: Mat): void {
    const o = bone * 12;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) this.bones[o + r * 4 + c] = m[c * 3 + r]!;
  }

  hide(bone: number): void {
    this.bones.fill(0, bone * 12, bone * 12 + 12);
  }
}

/** Преобразование `pose` вокруг точки `pivot` */
export const about = (pivot: V3, pose: Pose): Mat =>
  compose(translation(...pivot), compose(poseMat(pose), translation(-pivot[0], -pivot[1], -pivot[2])));

export const chain = (...m: Mat[]): Mat => m.reduce((a, b) => compose(a, b), IDENTITY);

export { applyPoint, poseMat, scaling, translation, type Mat, type V3 };
