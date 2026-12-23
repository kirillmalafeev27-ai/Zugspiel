import { balance } from '../config/balance';
import { Mixer, type MixerLevels } from '../shared/audio/mixer';
import { Ambience } from './ambience';
import { ChugVoice } from './chugVoice';
import { presets, tapeOf } from './presets';
import type { PlayOptions, Sound, SoundName } from './types';

/** У этих высота важна: ноты не «гуляют» */
const TUNED = new Set<SoundName>(['ding', 'bell', 'horn', 'star', 'whistle', 'tick']);
const RING_MS = 430;

/** Весь звук игры поверх общего микшера */
export class TrainSound implements Sound {
  readonly mixer = new Mixer(tapeOf);
  private readonly voice = new ChugVoice(this.mixer);
  private readonly room = new Ambience(this.mixer);
  private level: 'calm' | 'yellow' | 'red' = 'calm';
  private ring: ReturnType<typeof setInterval> | null = null;
  private rung = 0;
  private held = false;
  private warmed = false;

  /** Из обработчика жеста */
  unlock(): void {
    this.mixer.unlock();
    this.room.start();
    if (this.warmed) return;
    this.warmed = true;
    // ленты считаются по одной между кадрами
    const names = Object.keys(presets);
    const next = (): void => {
      const n = names.shift();
      if (!n) return;
      this.mixer.warm(n);
      setTimeout(next, 16);
    };
    setTimeout(next, 60);
  }

  set(levels: MixerLevels): void {
    this.mixer.set(levels);
  }

  play(name: SoundName, o: PlayOptions = {}): void {
    const jitter = TUNED.has(name) ? 1 : 0.95 + Math.random() * 0.1;
    this.mixer.play(name, { ...o, rate: (o.rate ?? 1) * jitter });
  }
  chug(speed: number, pan: number, accent: boolean): void {
    this.voice.chug(speed, pan, accent);
  }
  joint(speed: number, pan: number): void {
    this.voice.joint(speed, pan);
  }

  tension(level: 'calm' | 'yellow' | 'red'): void {
    if (level === this.level) return;
    this.level = level;
    this.apply();
  }

  /** На паузе переезд молчит, комната — тише */
  hold(on: boolean): void {
    if (on === this.held) return;
    this.held = on;
    this.apply();
  }

  /** Звучит немецкая фраза: паровоз и комната отступают */
  speaking(on: boolean): void {
    this.mixer.makeRoom(on ? balance.voice.duck : 1);
  }

  private apply(): void {
    const { level, held } = this;
    this.voice.tension = level === 'calm' ? 0 : 1;
    this.mixer.hush(held ? 0.7 : level === 'red' ? 0.6 : 1);
    const ringing = level === 'red' && !held;
    if (ringing && !this.ring) {
      this.rung = 0;
      const strike = (): void => {
        // первые удары зовут, дальше звонок отступает: игроку нужно думать
        const volume = 0.24 + 0.76 * Math.exp(-this.rung / 5);
        this.mixer.play('crossing', { volume, rate: this.rung % 2 ? 0.89 : 1 });
        this.rung++;
      };
      strike();
      this.ring = setInterval(strike, RING_MS);
    } else if (!ringing && this.ring) {
      clearInterval(this.ring);
      this.ring = null;
    }
  }

  sleep(on: boolean): void {
    this.mixer.sleep(on);
  }

  destroy(): void {
    if (this.ring) clearInterval(this.ring);
    this.ring = null;
    this.room.stop();
    this.mixer.destroy();
  }
}
