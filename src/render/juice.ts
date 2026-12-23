import { bellRate } from '../audio/presets';
import type { Sound } from '../audio/types';
import { balance } from '../config/balance';
import type { Cell } from '../core/board';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import type { Sfx } from '../i18n/sfx.de';
import { ease, type Animator } from './anim';
import type { HintsView } from './HintsView';
import type { Orientation } from './orientation';
import type { Particles } from './Particles';
import { UNIT, wx, wy } from './space';
import type { TrackView } from './TrackView';
import type { TrainView } from './TrainView';
import type { Rect, Words } from './Words';
import type { WorldView } from './WorldView';

export interface JuiceParts {
  world: WorldView;
  track: TrackView;
  train: TrainView;
  hints: HintsView;
  particles: Particles;
  words: Words;
  anim: Animator;
  o: Orientation;
  sound: Sound;
  /** середина панели мира по x — от неё считается панорама */
  pan(x: number): number;
  shake(px: number): void;
  /** где в мире лежат ящик и текущий кусок (они нарисованы в DOM) */
  crateAt(): { x: number; y: number };
  heldAt(): { x: number; y: number };
}

/**
 * Сочность (план 9): на каждое событие — картинка, слово, звук и иногда камера. Состояние здесь
 * только читается, и ни одна реакция не держит ввод или паровоз.
 */
export class Juice {
  calm = false;
  private sinceTschu = 0;
  private sinceWord = 0;
  private red = false;

  constructor(private readonly p: JuiceParts) {}

  /** Прямоугольники, которые слова обходят: паровоз, клетка обрыва, семафор */
  private avoid(): Rect[] {
    const { train, hints } = this.p;
    const out: Rect[] = [];
    const box = (x: number, y: number, w: number, up: number, down: number): Rect => ({
      x0: x - w * UNIT,
      x1: x + w * UNIT,
      y0: y - up * UNIT,
      y1: y + down * UNIT,
    });
    out.push(box(wx(train.loco.x), wy(train.loco.y), 0.62, 0.95, 0.42));
    const s = hints.semaphore.at;
    if (s) out.push(box(wx(s.x + 0.4), wy(s.y + 0.37), 0.55, 1.05, 0.45));
    return out;
  }

  say(word: Sfx | `digit${number}`, x: number, y: number, o?: { size?: number; hold?: number }): void {
    this.sinceWord = 0;
    this.p.words.show(word, x, y, this.avoid(), o);
  }

  private at(cell: Cell): { x: number; y: number } {
    const p = this.p.o.at(cell);
    return { x: wx(p.x), y: wy(p.y) };
  }

  /** «LOS!»: ворота распахиваются, машинист машет */
  start(): void {
    const { world, sound, train } = this.p;
    const { x, y } = { x: wx(train.loco.x), y: wy(train.loco.y) };
    world.openGate();
    sound.play('gate', { pan: this.p.pan(x) });
    this.say('los', x, y - UNIT * 0.3, { size: 1.25 });
  }

  handle(events: readonly GameEvent[], state: GameState): void {
    for (const e of events) this.one(e, state);
  }

  private one(e: GameEvent, state: GameState): void {
    const { p } = this;
    const { world, track, train, particles, sound, anim } = p;
    switch (e.type) {
      case 'LAID': {
        const { x, y } = this.at(e.cell);
        if (e.replaced) track.discard(e.cell, p.crateAt());
        world.join(e.cell, null);
        const serial = state.pieces[e.cell]?.serial ?? 0;
        track.lay(e.cell, e.piece, serial, () => {
          world.join(e.cell, e.piece);
          particles.chips(x, y + UNIT * 0.1, this.calm ? 3 : 8);
          sound.play(e.replaced ? 'swap' : 'lay', { pan: p.pan(x) });
          if (e.tight) sound.play('steam', { pan: p.pan(x), volume: 0.5 });
          p.shake(1);
        });
        this.say(e.tight ? 'knapp' : e.replaced ? 'tausch' : 'klack', x, y, { hold: 0.8 });
        world.arrange(e.cell, e.piece);
        break;
      }
      case 'CRATED': {
        const to = p.crateAt();
        track.toss(e.piece, p.heldAt(), to, () => {
          sound.play('crate', { pan: p.pan(to.x) });
          particles.chips(to.x, to.y, 4);
        });
        this.say('weg', to.x, to.y + UNIT * 1.6, { hold: 0.9 });
        break;
      }
      case 'COUNTDOWN': {
        world.masterPose('up');
        sound.play('tick', { rate: e.n === 1 ? 1.25 : 1 });
        const m = world.masterAt;
        this.say((['eins', 'zwei', 'drei'] as const)[e.n - 1]!, wx(m.x), wy(m.y) - UNIT * 0.4, {
          size: 0.86,
        });
        this.say(`digit${e.n}`, wx(train.loco.x), wy(train.loco.y) - UNIT * 0.35, { size: 1 });
        break;
      }
      case 'DEPART': {
        const c = train.chimney;
        world.openGate(true);
        world.masterPose('whistle');
        anim.after(balance.anim.masterLeaveAfterMs, () => world.masterLeave());
        sound.play('whistle', { pan: p.pan(c.x) });
        particles.cloud(c.x, c.y, this.calm ? 2 : 6, 0.8);
        this.say('abfahrt', c.x, c.y, { size: 1.1 });
        p.shake(2);
        break;
      }
      case 'SPEED':
        this.say('schneller', wx(train.loco.x), wy(train.loco.y));
        if (train.mood === 'ride') this.moodFor('fast', balance.anim.moodFastMs);
        break;
      case 'SIGNAL': {
        const moving = state.train.status === 'moving';
        const color = e.color ?? 'green';
        sound.tension(color === 'red' ? 'red' : color === 'yellow' ? 'yellow' : 'calm');
        this.red = color === 'red';
        if (this.red) {
          const s = p.hints.semaphore.at;
          if (s) this.say('achtung', wx(s.x), wy(s.y));
        }
        if (moving) train.mood = this.red ? 'panic' : 'ride';
        break;
      }
      case 'BOARDED':
        this.board(e.group, e.cell);
        break;
      case 'CROSSING': {
        const { x, y } = this.at(e.cell);
        particles.sparkles(x, y, 12);
        sound.joint(1.4, p.pan(x));
        sound.play('sparkle', { pan: p.pan(x) });
        this.say('kreuzung', x, y);
        break;
      }
      case 'ARRIVED':
        this.arrive(state, e.tight);
        break;
      case 'CRASH':
        this.crash();
        break;
      case 'DENIED': {
        const { x, y } = this.at(e.cell);
        sound.play('deny', { pan: p.pan(x) });
        if (e.reason === 'passed') track.shudder(e.cell);
        particles.sparkles(x, y, 2, 0.2);
        break;
      }
      default:
        break;
    }
  }

  /** Настроение на время, потом — снова дорога */
  private moodFor(mood: 'fast' | 'greet', ms: number): void {
    const { train, anim } = this.p;
    train.mood = mood;
    anim.after(
      ms,
      () => {
        if (train.mood === mood) train.mood = this.red ? 'panic' : 'ride';
      },
      'mood',
    );
  }

  private board(group: number, cell: Cell): void {
    const { world, train, sound, particles, anim, pan } = this.p;
    const { x, y } = this.at(cell);
    this.say('einsteigen', x, y);
    sound.play('steps', { pan: pan(x) });
    this.moodFor('greet', balance.anim.moodGreetMs);
    const car = train.pegs.findIndex((c) => c.every((v) => v === 0));
    const slot = car < 0 ? group : car;
    let seated = 0;
    world.board(
      group,
      (i) => train.seat(slot, i),
      (i) => {
        train.pegs[slot]![i] = 1;
        const s = train.seat(slot, i);
        sound.play('ding', { pan: pan(s.x), rate: bellRate(seated) });
        if (!this.calm)
          anim.run(balance.anim.pegHopMs, (u) => (train.pegHop[slot]![i] = Math.sin(u * Math.PI) * 0.14), {
            ease: ease.linear,
          });
        if (++seated === 3) {
          particles.sparkles(s.x, s.y - UNIT * 0.3, 10);
          sound.play('cheer', { pan: pan(s.x) });
          this.say('juhu', s.x, s.y);
        }
      },
    );
  }

  private arrive(state: GameState, tight: boolean): void {
    const { train, sound, particles, anim, pan } = this.p;
    train.mood = 'arrive';
    const { x, y } = this.at(state.level.station.cell);
    sound.tension('calm');
    sound.play('horn', { pan: pan(x) });
    anim.after(balance.anim.bellAfterMs, () => sound.play('bell', { pan: pan(x) }));
    this.say(tight ? 'knapp' : 'angekommen', x, y, { size: 1.15, hold: 1.7 });
    anim.after(balance.anim.confettiAfterMs, () =>
      particles.confetti(x, y - UNIT * 0.3, this.calm ? 10 : 36),
    );
  }

  private crash(): void {
    const { train, sound, particles, anim, pan, shake, o } = this.p;
    const { x, y } = train.loco;
    // падать туда, где больше места: к середине поля
    const side = Math.cos(train.loco.a) * (o.rows / 2 - y) - Math.sin(train.loco.a) * (o.cols / 2 - x);
    train.crash(side);
    const px = wx(x);
    const py = wy(y);
    sound.tension('calm');
    sound.play('crack', { pan: pan(px) });
    this.say('entgleist', px, py, { size: 1.12, hold: 1.3 });
    anim.after(balance.anim.boomAfterMs, () => {
      sound.play('boom', { pan: pan(px) });
      sound.play('steam', { pan: pan(px) });
      particles.cloud(px, py - UNIT * 0.2, this.calm ? 4 : 14, 1.35);
      shake(6);
    });
    anim.after(balance.anim.ojeAfterMs, () => this.say('oje', px + UNIT * 0.4, py, { hold: 1.2 }));
  }

  update(dt: number, moving: boolean): void {
    this.sinceTschu += dt * 1000;
    this.sinceWord += dt * 1000;
    const { chuffWordEveryMs, chuffWordQuietMs } = balance.anim;
    if (moving && this.sinceTschu > chuffWordEveryMs && this.sinceWord > chuffWordQuietMs) {
      this.sinceTschu = 0;
      const c = this.p.train.chimney;
      this.say('tschu', c.x, c.y, { size: 0.72 });
    }
  }
}
