import type { Cell } from './board';
import type { Dir, Piece, PieceKind } from './pieces';

export type CrashCause = 'gap' | 'mismatch' | 'wall';
export type SignalColor = 'green' | 'yellow' | 'red';
export type DenyReason = 'passed' | 'obstacle';

/** События ядра. Вид подписан на них и никогда не меняет состояние напрямую (план 13.3). */
export type GameEvent =
  | { type: 'LAID'; cell: Cell; piece: Piece; replaced: Piece | null; tight: boolean }
  | { type: 'CRATED'; piece: Piece }
  | { type: 'QUEUE'; current: PieceKind; next: readonly PieceKind[] }
  | { type: 'INTENT' }
  | { type: 'READY'; on: boolean }
  | { type: 'ANSWERED'; correct: boolean }
  | { type: 'COUNTDOWN'; n: number }
  | { type: 'DEPART' }
  | { type: 'STEP'; cell: Cell; from: Dir; to: Dir }
  | { type: 'SPEED'; step: number }
  | { type: 'SIGNAL'; color: SignalColor | null }
  | { type: 'BOARDED'; cell: Cell; group: number }
  | { type: 'CROSSING'; cell: Cell }
  | { type: 'ARRIVED'; tight: boolean }
  | { type: 'CRASH'; cause: CrashCause }
  | { type: 'DENIED'; reason: DenyReason; cell: Cell };
