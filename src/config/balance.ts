/**
 * Все числа баланса и тайминги. В сценах и логике магических чисел нет (план 0.4).
 * Длительности с суффиксом A — в единицах темпа игрока, Ms/Sec — в реальном времени.
 */
export const balance = {
  field: { cols: 7, rows: 9 },

  /** Темп игрока (план 3) */
  pace: {
    tMedDefaultSec: 5,
    tMedMinSec: 3,
    tMedMaxSec: 10,
    tMedWindow: 20,
    accuracyDefault: 0.8,
    accuracyMin: 0.5,
    accuracyMax: 1,
    accuracyWindow: 30,
    unitOverheadSec: 0.45,
  },

  /** Паровоз (план 2.4) */
  train: {
    rampA: 20,
    countdownA: 3,
    /**
     * Доля клеточного времени от выезда до первого шага. 0 — нос паровоза стоит на пороге
     * ворот, и выезд — это и есть первый шаг; с этим значением симуляция сходится с планом 14.6.
     */
    firstStepShare: 0,
    /** шаг, на котором звучит SCHNELLER! */
    speedEventStep: 0.1,
    /** кусок лёг впритык, если до въезда паровоза осталось меньше стольких единиц */
    tightA: 1,
    /** во сколько раз быстрее идёт время на «полном ходу», когда путь уже замкнут */
    fullSteam: 4,
  },

  /** Семафор (план 2.7.1) */
  signal: { yellowFrom: 0.4, redFrom: 0.75, refreshMs: 100 },

  /** Вопросы (план 2.3, 2.6, 12) */
  question: {
    wrongFeedbackMs: 1000,
    rightFlashMs: 150,
    swapMs: 150,
    /** защита от двойного тапа */
    guardMs: 120,
    noRepeatWithin: 10,
    retryAfterMin: 4,
    retryAfterMax: 6,
  },

  /** Шаг времени кадра ограничен, чтобы подвисания не съедали секунды */
  maxFrameMs: 100,

  queue: { visibleNext: 2 },
  passengers: { groups: 2, perGroup: 3 },

  levelGen: {
    attempts: 2000,
    /** вокзал — в этих дальних рядах */
    stationRows: 3,
    platformMinStepsFromStart: 2,
    /** крюк за ближней группой — не больше стольких лишних кусков… */
    nearDetour: 2,
    /** …а за обеими сразу — в этих пределах: погоня за всеми должна быть риском (план 2.5.3) */
    bothDetour: [4, 10] as const,
    pondCells: [2, 3] as const,
  },

  /** Стоимости клеток для поиска пути (план 14.3) */
  route: { laid: 0, empty: 1, replace: 1.5 },

  /** Модель ответа для симуляции и порогов семафора (план 14.2) */
  sim: { sigma: 0.5, wrongSec: 1, swapSec: 0.3, carefulDetour: 2, greedyDetour: 6 },

  /** Анимации. Ни одна не блокирует ввод и не задерживает паровоз (план 0.5, 9.1) */
  anim: {
    layMs: 340,
    layDropCells: 1.15,
    ghostTurnMs: 120,
    signalArmMs: 150,
    signalHopMs: 200,
    crateFlyMs: 380,
    wordMs: 900,
    introMs: 2500,
    finaleMs: 2000,
    maxWords: 3,
    chuffWordEveryMs: 8000,
    fadeTall: 0.45,
    ghostAlpha: 0.55,
    /** «чухов» на клетку: темп растёт вместе со скоростью паровоза */
    chugsPerCell: 16,
    gateMs: 700,
    boardMs: 1300,
  },

  /** Поле на экране */
  view: {
    /** поля вокруг коврика, в клетках: по бокам и запас сверху под высокие предметы */
    sideCells: 0.12,
    headCells: 0.42,
    footCells: 0.04,
    minCellPx: 30,
    maxCellPx: 150,
    /** перепекать арт, если нужная чёткость разошлась с текущей сильнее */
    rebakeRatio: 1.3,
  },

  /** Раскладка панелей, CSS px (план 11.1) */
  layout: {
    landscapeRatio: 1.2,
    gapMin: 10,
    gapMax: 14,
    hud: 66,
    hudWide: 82,
    hudCompact: 50,
    /** экран ниже этого — тесный */
    compactHeight: 740,
    questionWidth: 0.34,
    questionMaxWidth: 620,
    questionMaxHeight: 640,
  },

  /** Производительность (план 13.6) */
  quality: {
    maxParticles: 120,
    lowFps: 45,
    lowFpsHoldMs: 3000,
    texelsPerCellHigh: 128,
    texelsPerCellLow: 96,
    maxTexelsPerCell: 224,
    maxDpr: 2,
    lowDpr: 1.5,
    /** лучей на затенение живых моделей */
    aoRays: 72,
    /** бюджет запекания: сколько можно потратить и ниже какого числа проходов не опускаться */
    bakeMs: 1500,
    bakeSamples: 32,
    bakeSamplesLow: 16,
    bakeMinSamples: 10,
  },
} as const;

export type Balance = typeof balance;
