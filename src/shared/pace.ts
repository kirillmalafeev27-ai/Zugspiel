import { balance } from '../config/balance';
import { isRecord, readJson, type Storage } from './storage';

/** Темп игрока (план 3): общий для серии, хранится под ключом `series:pace` */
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

export class PaceTracker {
  static readonly KEY = 'series:pace';
  private readonly memory: Memory;

  constructor(private readonly storage: Storage) {
    this.memory = readJson(storage, PaceTracker.KEY, { times: [], marks: [] }, isMemory);
  }

  /** Значения для нового раунда. Внутри раунда темп не меняется. */
  get pace(): Pace {
    const p = balance.pace;
    const { times, marks } = this.memory;
    const accuracy = marks.length ? marks.filter(Boolean).length / marks.length : p.accuracyDefault;
    return {
      tMedSec: clamp(median(times) ?? p.tMedDefaultSec, p.tMedMinSec, p.tMedMaxSec),
      accuracy: clamp(accuracy, p.accuracyMin, p.accuracyMax),
    };
  }

  add(timeMs: number, correct: boolean): void {
    const { times, marks } = this.memory;
    times.push(timeMs / 1000);
    marks.push(correct);
    times.splice(0, times.length - balance.pace.tMedWindow);
    marks.splice(0, marks.length - balance.pace.accuracyWindow);
    this.storage.set(PaceTracker.KEY, JSON.stringify(this.memory));
  }
}
