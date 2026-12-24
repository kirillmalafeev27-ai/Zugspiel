/** Отладочная панель (план 13.7): только dev-сборка, клавиша ` */
import { balance } from '../config/balance';
import { botMove, botPlan } from '../core/bots';
import type { PieceKind } from '../core/pieces';
import { signalOf } from '../core/signal';
import { speedRatio } from '../core/train';
import { AiQuestionProvider } from '../shared/questions/AiQuestionProvider';
import type { App } from './App';

/** То, чем пользуются сквозные тесты: сама игра и бот, который знает хорошие ходы */
export interface DevTools {
  __train: App;
  __dev: { balance: typeof balance; botMove: typeof botMove };
}

/** Вернёт функцию «убрать за собой» */
export function attachDebug(app: App): () => void {
  Object.assign(window, { __train: app, __dev: { balance, botMove } } satisfies DevTools);
  const box = document.createElement('div');
  box.hidden = true;
  box.style.cssText =
    'position:absolute;left:6px;top:80px;z-index:9;padding:8px 10px;border-radius:8px;background:#1d2433e8;color:#dfe8ff;font:12px/1.45 ui-monospace,monospace;user-select:text;pointer-events:auto;max-width:260px';
  const text = document.createElement('pre');
  text.style.cssText = 'margin:0 0 6px;white-space:pre-wrap';
  box.append(text);
  app.root.append(box);

  const btn = (label: string, f: () => void): void => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText =
      'margin:2px;padding:3px 7px;border-radius:5px;background:#44527a;color:#fff;font:inherit;cursor:pointer';
    b.addEventListener('click', () => {
      f();
      b.blur();
    });
    box.append(b);
  };

  let halted = false;
  let showPath = false;
  const marks: HTMLElement[] = [];

  btn('стоп паровоз', () => {
    halted = !halted;
  });
  btn('до выезда 1 с', () =>
    app.round?.patch((s) =>
      s.train.status === 'depot' ? { ...s, time: Math.max(s.time, s.train.departAt - 1 / s.unitSec) } : s,
    ),
  );
  for (const [kind, name] of [
    ['straight', 'прямой'],
    ['curve', 'поворот'],
    ['cross', 'крестовина'],
  ] as const satisfies readonly (readonly [PieceKind, string])[])
    btn(`кусок: ${name}`, () =>
      app.round?.patch((s) => ({ ...s, intent: null, queue: { ...s.queue, current: kind } })),
    );
  btn('путь бота', () => {
    showPath = !showPath;
  });
  btn('открыть уровни', () => app.progress.openAll());
  btn('забыть уроки', () => window.localStorage.removeItem('train:progress'));
  btn('тест читаемости поля', () => window.open('?scene=board', '_blank'));

  const drawPath = (): void => {
    marks.splice(0).forEach((m) => m.remove());
    const { round, stage } = app;
    if (!showPath || !round || !stage) return;
    botPlan(round.state, 'careful')?.steps.forEach((s, i) => {
      const r = stage.scene.cellRect(s.cell);
      const m = document.createElement('div');
      m.style.cssText = `position:absolute;left:${r.x + r.w * 0.3}px;top:${r.y + r.h * 0.25}px;width:${r.w * 0.4}px;height:${r.h * 0.5}px;border-radius:50%;background:${s.need === 'laid' ? '#4ea8ffaa' : '#ff4ea8cc'};color:#fff;font:11px/1 monospace;display:grid;place-items:center;pointer-events:none;z-index:8`;
      m.textContent = String(i + 1);
      app.root.append(m);
      marks.push(m);
    });
  };

  const refresh = (): void => {
    const { round } = app;
    if (halted && round && round.state.train.status !== 'arrived')
      // время стоит, а отвечать и класть рельсы можно
      round.patch((s) => ({
        ...s,
        train: {
          ...s.train,
          departAt: s.train.departAt + 0.25 / s.unitSec,
          nextStepAt: s.train.nextStepAt + 0.25 / s.unitSec,
          lastStepAt: s.train.lastStepAt + 0.25 / s.unitSec,
        },
      }));
    if (box.hidden && !showPath) return;
    drawPath();
    const { quiz } = app;
    const book = quiz.paces.bookOf(quiz.topics?.expects ?? 'bank', quiz.config);
    const pace = quiz.paces.tracker(book).pace;
    const lines = [
      `FPS   ${app.quality.fps.toFixed(0)}`,
      `T_med ${pace.tMedSec.toFixed(2)} с   p ${pace.accuracy.toFixed(2)}   (${book})`,
    ];
    if (quiz.topics instanceof AiQuestionProvider) {
      const { queues, lastError } = quiz.topics;
      for (const s of queues) lines.push(`${s.key}: ${s.size}${s.busy ? ' …' : ''}${s.dead ? ' ✕' : ''}`);
      if (lastError) lines.push(lastError);
    }
    if (round) {
      const { state } = round;
      const sig = signalOf(state);
      const speed = speedRatio(state.config, state.time - state.train.departAt);
      lines.push(
        `сид   ${state.level.seed}`,
        `A     ${state.unitSec.toFixed(2)} с`,
        `ход   ${(speed / state.config.slowA / state.unitSec).toFixed(3)} кл/с (×${speed.toFixed(2)})`,
        `обрыв через ${sig.left.toFixed(2)} A = ${(sig.left * state.unitSec).toFixed(1)} с`,
        `семафор ${sig.color ?? 'ушёл'}  r ${Number.isFinite(sig.r) ? sig.r.toFixed(2) : '∞'}`,
        `режим ${app.mode}${halted ? '  СТОП' : ''}`,
      );
    }
    text.textContent = lines.join('\n');
  };
  const timer = setInterval(refresh, 250);
  const toggle = (e: KeyboardEvent): void => {
    if (e.code !== 'Backquote') return;
    box.hidden = !box.hidden;
    refresh();
  };
  window.addEventListener('keydown', toggle);
  return () => {
    clearInterval(timer);
    window.removeEventListener('keydown', toggle);
  };
}
