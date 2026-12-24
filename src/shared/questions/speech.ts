import { balance } from '../../config/balance';
import type { Mixer } from '../audio/mixer';
import type { LiveVoice, QuizApi } from './quizApi';

/**
 * Голос немецкой фразы в аудировании. По очереди пробуются: запись с сервера игры, голос самого
 * источника (Claude на странице), голос браузера. Не вышло ни у кого — панель покажет фразу текстом.
 */
export class Speaker {
  private readonly records = new Map<string, Promise<AudioBuffer | null>>();
  private readonly browser: LiveVoice | null = browserVoice(() => this.loudness());
  private ticket = 0;
  private cut: (() => void) | null = null;
  private refused = false;
  /** фраза звучит — остальным звукам стоит отступить */
  onSpeaking: (on: boolean) => void = () => undefined;

  constructor(
    private readonly api: Pick<QuizApi, 'speech' | 'voice'>,
    private readonly mixer: Pick<Mixer, 'decode' | 'say'>,
    /** громкость 0…1; ноль — звук выключен */
    private readonly loudness: () => number,
  ) {}

  /** Голоса не будет: звук выключен или озвучку запретили */
  get mute(): boolean {
    return this.refused || this.loudness() <= 0;
  }

  /** Загрузить запись заранее: фраза зазвучит вместе с вопросом */
  prepare(text: string): void {
    if (!this.mute) void this.record(text);
  }

  /** Произнести; новая фраза обрывает старую. 'silent' — услышать её нельзя, 'tap' — нужен жест */
  async speak(text: string): Promise<'spoken' | 'silent' | 'tap'> {
    this.stop();
    if (this.mute) return 'silent';
    const mine = ++this.ticket;
    const buffer = await this.record(text);
    if (mine !== this.ticket) return 'spoken';
    this.onSpeaking(true);
    try {
      if (buffer) {
        await new Promise<void>((resolve) => {
          const stop = this.mixer.say(buffer, resolve);
          this.cut = () => (stop(), resolve());
        });
        return 'spoken';
      }
      for (const voice of [this.api.voice, this.browser]) {
        if (!voice) continue;
        this.cut = () => voice.stop();
        const how = await voice.say(text);
        if (mine !== this.ticket) return 'spoken';
        if (how === 'spoken' || how === 'tap') return how;
        if (how === 'refused') {
          this.refused = true;
          break;
        }
      }
      return 'silent';
    } finally {
      if (mine === this.ticket) this.quiet();
    }
  }

  stop(): void {
    this.ticket++;
    this.cut?.();
    this.quiet();
  }
  private quiet(): void {
    this.cut = null;
    this.onSpeaking(false);
  }

  private record(text: string): Promise<AudioBuffer | null> {
    const { records } = this;
    const old = records.get(text);
    if (old) return old;
    const fresh = Promise.resolve(this.api.speech?.(text) ?? null)
      .then((bytes) => bytes && this.mixer.decode(bytes))
      .catch(() => null)
      .then((buffer) => {
        // неудачу не запоминаем: в другой раз может получиться
        if (!buffer) records.delete(text);
        return buffer;
      });
    records.set(text, fresh);
    for (const key of [...records.keys()].slice(0, -balance.voice.keep)) records.delete(key);
    return fresh;
  }
}

/** Голос браузера. Немецкого голоса может не быть вовсе — тогда он молчит, и это видно по тишине */
function browserVoice(loudness: () => number): LiveVoice | null {
  const synth = typeof window === 'undefined' ? undefined : window.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null;
  // список голосов приходит не сразу: первый запрос его будит
  synth.getVoices();
  const german = (): SpeechSynthesisVoice | undefined =>
    synth.getVoices().find((v) => /^de\b/i.test(v.lang.replace('_', '-')));
  return {
    say: (text) =>
      new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'de-DE';
        u.rate = balance.voice.browserRate;
        u.volume = loudness();
        const voice = german();
        if (voice) u.voice = voice;
        const silent = setTimeout(() => {
          synth.cancel();
          resolve('failed');
        }, balance.voice.silentMs);
        u.onstart = () => clearTimeout(silent);
        u.onend = () => (clearTimeout(silent), resolve('spoken'));
        u.onerror = (e) => (clearTimeout(silent), resolve(e.error === 'not-allowed' ? 'tap' : 'failed'));
        synth.speak(u);
      }),
    stop: () => synth.cancel(),
  };
}
