import { balance } from '../config/balance';
import { isRecord, readJson, type Storage } from './storage';

/** Темп игрока (план 3): общий для серии. У вопросов банка ключ `series:pace`, у заданий — свои */
export interface Pace {
  tMedSec: number;
  accuracy: number;
}
interface Memory {
  /** время последних ответов, с */
  times: number[];
  /** верно ли ответили: последние 30 */
  marks: boolean[];
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

export function median(list: readonly number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const isMemory = (v: unknown): v is Memory =>
  isRecord(v) &&
  Array.isArray(v.times) &&
  v.times.every((t) => typeof t === 'number' && Number.isFinite(t)) &&
  Array.isArray(v.marks) &&
  v.marks.every((m) => typeof m === 'boolean');

export interface PaceRules {
  tMedDefaultSec: number;
  tMedMinSec: number;
  tMedMaxSec: number;
  accuracyDefault: number;
}

export class PaceTracker {
  static readonly KEY = 'series:pace';
  private readonly memory: Memory;

  constructor(
    private readonly storage: Storage,
    private readonly rules: PaceRules = balance.pace,
    private readonly key: string = PaceTracker.KEY,
  ) {
    this.memory = readJson(storage, key, { times: [], marks: [] }, isMemory);
  }

  /** Есть ли по чему судить: ученик здесь уже отвечал */
  get known(): boolean {
    return this.memory.times.length > 0;
  }

  /** Значения для нового раунда. Внутри раунда темп не меняется. */
  get pace(): Pace {
    const { accuracyMin, accuracyMax } = balance.pace;
    const p = this.rules;
    const { times, marks } = this.memory;
    const accuracy = marks.length ? marks.filter(Boolean).length / marks.length : p.accuracyDefault;
    return {
      tMedSec: clamp(median(times) ?? p.tMedDefaultSec, p.tMedMinSec, p.tMedMaxSec),
      accuracy: clamp(accuracy, accuracyMin, accuracyMax),
    };
  }

  add(timeMs: number, correct: boolean): void {
    const { times, marks } = this.memory;
    times.push(timeMs / 1000);
    marks.push(correct);
    times.splice(0, times.length - balance.pace.tMedWindow);
    marks.splice(0, marks.length - balance.pace.accuracyWindow);
    this.storage.set(this.key, JSON.stringify(this.memory));
  }
}
