import type Phaser from 'phaser';
import type { ArtFactory } from '../art/ArtFactory';
import { keys } from '../art/manifest';
import { balance } from '../config/balance';
import type { Cell, Pieces } from '../core/board';
import type { Piece } from '../core/pieces';
import { ease, type Animator } from './anim';
import type { Layers } from './layers';
import type { Orientation } from './orientation';
import { UNIT, wx, wy } from './space';

type Image = Phaser.GameObjects.Image;

interface Laid {
  image: Image;
  shade: Image;
}

/** Уложенные рельсы и то, как они падают, подпрыгивают и улетают */
export class TrackView {
  private readonly laid = new Map<Cell, Laid>();
  calm = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly art: ArtFactory,
    private readonly layers: Layers,
    private readonly anim: Animator,
    private readonly o: Orientation,
  ) {}

  /** Показать всё, что уже лежит, — без анимации */
  sync(pieces: Pieces): void {
    pieces.forEach((p, cell) => {
      if (p && !this.laid.has(cell)) this.put(cell, p, p.serial);
    });
  }

  private put(cell: Cell, piece: Piece, serial: number): Laid {
    const { x, y } = this.o.at(cell);
    const key = keys.track(this.o.piece(piece), serial);
    const shade = this.art.image(this.scene, `${key}:shadow`, wx(x), wy(y));
    // ближний кусок закрывает торец дальнего: шов — тонкая линия, в каком бы порядке ни клали
    const image = this.art.image(this.scene, key, wx(x), wy(y)).setDepth(y);
    this.layers.trackShade.add(shade);
    this.layers.track.add(image);
    const laid = { image, shade };
    this.laid.set(cell, laid);
    return laid;
  }

  /** Кусок падает сверху и подпрыгивает (план 9.2) */
  lay(cell: Cell, piece: Piece, serial: number, landed: () => void): void {
    this.laid.get(cell)?.image.destroy();
    this.laid.get(cell)?.shade.destroy();
    const { image, shade } = this.put(cell, piece, serial);
    const { y } = this.o.at(cell);
    if (this.calm) {
      this.anim.run(balance.anim.layCalmMs, (u) => image.setAlpha(u), { done: landed });
      return;
    }
    let struck = false;
    this.anim.run(
      balance.anim.layMs,
      (u) => {
        const h = (1 - u) * balance.anim.layDropCells;
        image.setY(wy(y, h)).setRotation((1 - u) * 0.12);
        shade.setAlpha(Math.max(0, 1 - h * 1.1));
        if (!struck && u >= 0.98) {
          struck = true;
          landed();
        }
      },
      {
        ease: ease.drop,
        key: `lay${cell}`,
        done: () => {
          image.setY(wy(y)).setRotation(0);
          shade.setAlpha(1);
        },
      },
    );
  }

  /** Старый кусок подпрыгивает и улетает в ящик */
  discard(cell: Cell, to: { x: number; y: number }): void {
    const old = this.laid.get(cell);
    if (!old) return;
    this.laid.delete(cell);
    old.shade.destroy();
    this.layers.track.remove(old.image);
    this.layers.effects.add(old.image.setDepth(0));
    this.fly(old.image, to, () => old.image.destroy());
  }

  /** Кусок, которого на поле не было, летит от `from` в ящик */
  toss(piece: Piece, from: { x: number; y: number }, to: { x: number; y: number }, done: () => void): void {
    const image = this.art.image(this.scene, keys.track(this.o.piece(piece), 0), from.x, from.y);
    this.layers.effects.add(image);
    this.fly(image, to, () => {
      image.destroy();
      done();
    });
  }

  private fly(image: Image, to: { x: number; y: number }, done: () => void): void {
    const { x, y, scale } = image;
    const spin = this.calm ? 0 : (to.x > x ? 1 : -1) * 2.6;
    this.anim.run(
      balance.anim.crateFlyMs,
      (u) => {
        const arc = this.calm ? 0 : Math.sin(u * Math.PI) * UNIT * 1.3;
        image
          .setPosition(x + (to.x - x) * u, y + (to.y - y) * u - arc)
          .setRotation(spin * u)
          .setScale(scale * (1 - u * 0.55))
          .setAlpha(u > 0.85 ? (1 - u) / 0.15 : 1);
      },
      { ease: ease.inOut, done },
    );
  }

  /** Кусок вздрагивает: сюда положить нельзя */
  shudder(cell: Cell): void {
    const it = this.laid.get(cell);
    if (!it || this.calm) return;
    const { x } = this.o.at(cell);
    this.anim.run(balance.anim.denyMs, (u) => it.image.setX(wx(x) + Math.sin(u * 28) * 6 * (1 - u)), {
      ease: ease.linear,
      key: `no${cell}`,
    });
  }

  cells(): Cell[] {
    return [...this.laid.keys()];
  }
}
