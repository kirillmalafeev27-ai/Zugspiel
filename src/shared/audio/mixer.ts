import { RATE, Tape, decay } from './synth';

export type Bus = 'effects' | 'ambient';

export interface PlayOptions {
  /** −1 — слева, 1 — справа */
  pan?: number;
  /** множитель высоты */
  rate?: number;
  volume?: number;
  /** задержка, с */
  delay?: number;
  bus?: Bus;
  /** срез верхов, Гц: далёкий или приглушённый звук */
  soften?: number;
}

export interface MixerLevels {
  effects: number;
  ambient: number;
  muted: boolean;
}

/** Сколько голосов звучит разом: лавина стуков не должна хрипеть */
const MAX_VOICES = 26;
/** Ползунок линейный, слух — нет */
const curve = (v: number): number => v * v;

/**
 * Микшер серии: две шины (эффекты и комната), общий выключатель и немного эха комнаты.
 * До первого жеста игрока AudioContext не создаётся — браузер не ругается, а игра просто молчит.
 */
export class Mixer {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private buses!: Record<Bus, GainNode>;
  private duck!: GainNode;
  private room!: GainNode;
  /** всё, кроме голоса: отступает, пока звучит фраза */
  private world!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly voices = new Set<AudioBufferSourceNode>();
  private levels: MixerLevels = { effects: 0.8, ambient: 0.5, muted: false };
  private asleep = false;
  private dead = false;

  constructor(private readonly tapes: (name: string) => Tape | null) {}

  /** Вызывать из обработчика жеста. Повторные вызовы безвредны. */
  unlock(): void {
    if (this.dead) return;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx({ latencyHint: 'interactive' });
      } catch {
        return;
      }
      this.wire(this.ctx);
    }
    if (!this.asleep && this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
  }

  get live(): boolean {
    return this.ctx?.state === 'running';
  }
  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private wire(ctx: AudioContext): void {
    this.master = ctx.createGain();
    // громкие совпадения (крушение, гудок поверх колокола) подбирает компрессор
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -12;
    glue.knee.value = 10;
    glue.ratio.value = 5;
    glue.attack.value = 0.004;
    glue.release.value = 0.16;
    this.master.connect(glue).connect(ctx.destination);
    this.world = ctx.createGain();
    this.world.connect(this.master);

    const effects = ctx.createGain();
    const ambient = ctx.createGain();
    this.duck = ctx.createGain();
    effects.connect(this.world);
    ambient.connect(this.duck).connect(this.world);
    this.buses = { effects, ambient };

    // эхо небольшой комнаты с ковром
    const echo = ctx.createConvolver();
    echo.buffer = this.roomTone(ctx);
    this.room = ctx.createGain();
    this.room.gain.value = 0.16;
    effects.connect(this.room);
    this.room.connect(echo).connect(this.world);
    const airy = ctx.createGain();
    airy.gain.value = 0.34;
    this.duck.connect(airy).connect(echo);
    this.apply(0);
  }

  private roomTone(ctx: AudioContext): AudioBuffer {
    const n = Math.round(0.7 * RATE);
    const b = ctx.createBuffer(2, n, RATE);
    for (const side of [0, 1]) {
      const t = new Tape(0.7, 71 + side * 13);
      t.noise(0.004, 0.69, { pass: 'low', freq: (u) => 5200 * (1 - u) + 700 }, (s) => decay(s, 0.12));
      for (let i = 0; i < 7; i++) {
        const at = 0.006 + t.rand() * 0.05;
        t.add(at, 0.0006, () => 0.5 * (1 - at * 12));
      }
      t.master(0.5);
      b.copyToChannel(t.data, side);
    }
    return b;
  }

  set(levels: MixerLevels): void {
    this.levels = { ...levels };
    this.apply(0.06);
  }

  private apply(glide: number): void {
    if (!this.ctx) return;
    const { effects, ambient, muted } = this.levels;
    const to = (g: GainNode, v: number): void => {
      if (glide === 0) g.gain.value = v;
      else g.gain.setTargetAtTime(v, this.ctx!.currentTime, glide);
    };
    to(this.master, muted ? 0 : 0.9);
    to(this.buses.effects, curve(effects));
    to(this.buses.ambient, curve(ambient));
  }

  /** Приглушить комнату: 1 — как есть */
  hush(level: number, seconds = 0.5): void {
    if (this.ctx) this.duck.gain.setTargetAtTime(level, this.ctx.currentTime, seconds / 3);
  }

  /** Отодвинуть все звуки игры ради голоса: 1 — как есть */
  makeRoom(level: number, seconds = 0.25): void {
    if (this.ctx) this.world.gain.setTargetAtTime(level, this.ctx.currentTime, seconds / 3);
  }

  /** Посчитать звук заранее, чтобы первый удар не запнулся */
  warm(name: string): void {
    if (this.ctx) this.buffer(name);
  }

  private buffer(name: string): AudioBuffer | null {
    const ready = this.buffers.get(name);
    if (ready) return ready;
    const tape = this.tapes(name);
    if (!tape || !this.ctx) return null;
    const b = this.ctx.createBuffer(1, tape.data.length, RATE);
    b.copyToChannel(tape.data, 0);
    this.buffers.set(name, b);
    return b;
  }

  /** Сыграть звук; вернёт функцию «оборвать» */
  play(name: string, o: PlayOptions = {}): () => void {
    const nothing = (): void => undefined;
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running' || this.levels.muted || (o.volume ?? 1) <= 0) return nothing;
    if (this.voices.size >= MAX_VOICES) return nothing;
    const buffer = this.buffer(name);
    if (!buffer) return nothing;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = o.rate ?? 1;
    const gain = ctx.createGain();
    gain.gain.value = o.volume ?? 1;
    let tail: AudioNode = src;
    if (o.soften) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.soften;
      tail = tail.connect(f);
    }
    tail = tail.connect(gain);
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      tail = tail.connect(p);
    }
    tail.connect(this.buses[o.bus ?? 'effects']);
    this.voices.add(src);
    src.onended = () => {
      this.voices.delete(src);
      tail.disconnect();
    };
    src.start(ctx.currentTime + (o.delay ?? 0));
    return () => {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
      try {
        src.stop(ctx.currentTime + 0.25);
      } catch {
        // уже отзвучал
      }
    };
  }

  /** Разобрать запись голоса (mp3). null — звука ещё или уже нет, либо запись не читается */
  async decode(bytes: ArrayBuffer): Promise<AudioBuffer | null> {
    return (await this.ctx?.decodeAudioData(bytes).catch(() => null)) ?? null;
  }

  /**
   * Сказать фразу: голос идёт мимо шин и эха, поэтому не зависит от ползунков комнаты. Играет из того
   * же AudioContext, что и вся игра, — отдельного разрешения браузера ему не нужно.
   */
  say(buffer: AudioBuffer, onEnd: () => void): () => void {
    const { ctx } = this;
    if (!ctx || ctx.state !== 'running') {
      onEnd();
      return () => undefined;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.master);
    src.onended = () => {
      src.disconnect();
      onEnd();
    };
    src.start();
    return () => {
      try {
        src.stop();
      } catch {
        // уже отзвучал
      }
    };
  }

  /** Вкладка скрыта — тишина */
  sleep(on: boolean): void {
    this.asleep = on;
    if (!this.ctx || this.dead) return;
    (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined);
  }

  destroy(): void {
    this.dead = true;
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.buffers.clear();
    this.voices.clear();
  }
}
