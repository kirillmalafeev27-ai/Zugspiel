import type { SfxLang } from '../i18n/sfx.de';
import { isRecord, readJson, type Storage } from '../shared/storage';

/** Настройки игрока (план 11.5.6) */
export interface Settings {
  /** громкость, 0..1 */
  effects: number;
  ambient: number;
  muted: boolean;
  /** «меньше движения» */
  calm: boolean;
  quality: 'high' | 'low';
  /** подсказки — в пределах того, что разрешает уровень */
  hints: boolean;
  words: SfxLang;
}

const KEY = 'settings';

const checks: { [K in keyof Settings]: (v: unknown) => v is Settings[K] } = {
  effects: (v): v is number => typeof v === 'number' && v >= 0 && v <= 1,
  ambient: (v): v is number => typeof v === 'number' && v >= 0 && v <= 1,
  muted: (v): v is boolean => typeof v === 'boolean',
  calm: (v): v is boolean => typeof v === 'boolean',
  quality: (v): v is 'high' | 'low' => v === 'high' || v === 'low',
  hints: (v): v is boolean => typeof v === 'boolean',
  words: (v): v is SfxLang => v === 'de' || v === 'ru',
};

/**
 * Хранится только то, что игрок менял сам: пока он не трогал «меньше движения», режим следует за
 * системной настройкой, а автоматическое «быстро» живёт до конца сессии.
 */
export class SettingsStore {
  private readonly own: Partial<Settings>;
  private readonly session: Partial<Settings> = {};
  private readonly listeners = new Set<(now: Settings, before: Settings) => void>();

  constructor(
    private readonly storage: Storage,
    private readonly system: { reducedMotion: () => boolean },
  ) {
    const raw = readJson(storage, KEY, {}, isRecord);
    this.own = {};
    for (const key of Object.keys(checks) as (keyof Settings)[])
      if (checks[key](raw[key])) Object.assign(this.own, { [key]: raw[key] });
  }

  get now(): Settings {
    return {
      effects: 0.8,
      ambient: 0.5,
      muted: false,
      calm: this.system.reducedMotion(),
      quality: 'high',
      hints: true,
      words: 'de',
      ...this.own,
      ...this.session,
    };
  }

  /** игра сама перешла на «быстро» */
  get autoLow(): boolean {
    return this.session.quality === 'low';
  }

  set(patch: Partial<Settings>): void {
    const before = this.now;
    Object.assign(this.own, patch);
    for (const key of Object.keys(patch) as (keyof Settings)[]) delete this.session[key];
    this.storage.set(KEY, JSON.stringify(this.own));
    this.tell(before);
  }

  /** До конца сессии: игрок об этом не просил */
  setForSession(patch: Partial<Settings>): void {
    const before = this.now;
    Object.assign(this.session, patch);
    this.tell(before);
  }

  /** Системная настройка движения сменилась на ходу */
  refresh(before: Settings): void {
    this.tell(before);
  }

  onChange(f: (now: Settings, before: Settings) => void): void {
    this.listeners.add(f);
  }
  private tell(before: Settings): void {
    for (const f of this.listeners) f(this.now, before);
  }
}
