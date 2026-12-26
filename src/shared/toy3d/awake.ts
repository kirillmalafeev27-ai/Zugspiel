/**
 * Когда видеокарте можно давать работу. iPad не пускает к ней приложение в фоне: Safari 17–26
 * выбрасывает такую работу молча — без ошибки и без потери контекста, а более новые версии
 * отбирают контекст WebGL целиком. Поэтому рисование ждёт, пока игра на экране, а контекст на месте.
 */

/** Сколько ждать отобранный контекст, мс. Safari пробует вернуть его раз в секунду. */
const RESTORE_MS = 10_000;
const TICK_MS = 200;
/** Столько кадров анимации подряд значат, что страницу видно, что бы ни говорил `document.hidden` */
const FRAMES = 4;

/** Дождаться, пока страница окажется на экране */
export function onScreen(): Promise<void> {
  if (!document.hidden) return Promise.resolve();
  return new Promise((resolve) => {
    let frame = 0;
    let seen = 0;
    const done = (): void => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', look);
      resolve();
    };
    const look = (): void => {
      if (!document.hidden) done();
    };
    // в фоне кадры анимации не идут вовсе
    const tick = (): void => {
      if (++seen >= FRAMES) return done();
      frame = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', look);
    frame = requestAnimationFrame(tick);
  });
}

/** Дождаться, пока снова можно рисовать. Не вернул браузер контекст в срок — ошибка. */
export async function awake(lost: () => boolean, patient = true): Promise<void> {
  // срок идёт только на экране: в фоне контекста не вернут, сколько ни жди
  for (let left = patient ? RESTORE_MS : 0; ; left -= TICK_MS) {
    await onScreen();
    if (!lost()) return;
    if (left <= 0) throw new Error('Видеокарта не вернула контекст WebGL');
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
}
