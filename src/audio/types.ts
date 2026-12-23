/** Звуки этой игры (план 10.3) */
export type SoundName =
  | 'pick'
  | 'turn'
  | 'lay'
  | 'swap'
  | 'crate'
  | 'gate'
  | 'whistle'
  | 'tick'
  | 'horn'
  | 'bell'
  | 'crossing'
  | 'steps'
  | 'ding'
  | 'cheer'
  | 'crack'
  | 'boom'
  | 'steam'
  | 'wrong'
  | 'right'
  | 'deny'
  | 'press'
  | 'star'
  | 'sparkle';

export interface PlayOptions {
  /** −1 — слева, 1 — справа */
  pan?: number;
  /** множитель высоты */
  rate?: number;
  volume?: number;
  /** задержка, с */
  delay?: number;
}

/** Сцена знает о звуке только это */
export interface Sound {
  play(name: SoundName, o?: PlayOptions): void;
  /** один «чух»: сила 0..1 и отношение скорости к стартовой */
  chug(speed: number, pan: number, accent: boolean): void;
  /** перестук на стыке */
  joint(speed: number, pan: number): void;
  /** напряжение по семафору: громче перестук, звонок переезда, тише эмбиент (план 10.5) */
  tension(level: 'calm' | 'yellow' | 'red'): void;
}

export const silence: Sound = {
  play: () => undefined,
  chug: () => undefined,
  joint: () => undefined,
  tension: () => undefined,
};
