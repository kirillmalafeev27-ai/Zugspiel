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

  /**
   * Темп заданий генератора: целое предложение читается вдвое дольше слова. Раунд в единицах A тот
   * же самый, просто единица длиннее.
   */
  paceTask: {
    tMedMinSec: 4,
    tMedMaxSec: 30,
    /** пока ученик на этом уровне ещё не отвечал */
    tMedByLevel: { A1: 11, A2: 11, B1: 12, B2: 13, C1: 14 },
    /** свои наборы слов: одно предложение и четыре коротких варианта */
    tMedVocabSec: 7,
    accuracyDefault: 0.7,
    /** запас на больший разброс времени ответа: с ним доли побед те же, что на вопросах банка */
    allowance: 1.12,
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
    /** при такой единице A, с, это и правда вчетверо; единица длиннее — ускорение больше, а вид тот же */
    fullSteamUnitSec: 5.45,
  },

  /** Семафор (план 2.7.1) */
  signal: { yellowFrom: 0.4, redFrom: 0.75, refreshMs: 100 },

  /** Вопросы (план 2.3, 2.6, 12) */
  question: {
    wrongFeedbackMs: 1000,
    /** показ ошибки в задании генератора: верное предложение нужно успеть прочитать */
    wrongTaskMs: 1800,
    rightFlashMs: 150,
    swapMs: 150,
    /** защита от двойного тапа */
    guardMs: 120,
    noRepeatWithin: 10,
    retryAfterMin: 4,
    retryAfterMax: 6,
    /** вопрос ещё не пришёл: часы раунда стоят сразу, а надпись появляется с этой задержкой */
    waitNoteMs: 350,
    /** пока готовятся первые задания, факты сменяются через столько */
    factMs: 9000,
  },

  /** Задания от ИИ: очереди и терпение */
  ai: {
    /** заданий в одном запросе */
    batch: 10,
    /** следующий блок просим, когда в очереди темы осталось столько */
    refillAt: 5,
    /** первый вопрос раунда: столько ждём генерацию, потом берём из банка; игроку это времени не стоит */
    firstWaitMs: 60_000,
    /** Claude на странице сначала думает, а в первый раз ещё и спрашивает разрешение */
    firstWaitClaudeMs: 150_000,
    /** посреди раунда: очередь пуста — столько ждём, прежде чем взять из банка */
    nextWaitMs: 4000,
    requestTimeoutMs: 180_000,
    /** пауза после неудачи: первая, дальше втрое дольше, но не больше предела */
    retryFirstMs: 5000,
    retryMaxMs: 120_000,
    /** столько неудач подряд — и тема молчит до нового выбора: каждый запрос к модели платный */
    maxFailures: 3,
    /** показанные задания, которые просим не повторять */
    excludeLast: 12,
    /** одновременных запросов к Claude со страницы */
    claudeParallel: 2,
    /** сколько меню ждёт ответа, есть ли кому сочинять задания, и когда этот вопрос сдаётся сам */
    statusWaitMs: 2500,
    probeMs: 20_000,
    /** и сколько его ждёт экран тем: обычно ответ уже известен */
    statusGlanceMs: 400,
    /** сколько ждать, откликнется ли Claude на странице */
    claudeProbeMs: 12_000,
  },

  /** Голос немецкой фразы в аудировании */
  voice: {
    requestTimeoutMs: 20_000,
    /** голос браузера молчит столько — значит, его нет, и фраза показывается текстом */
    silentMs: 2500,
    /** сколько озвученных фраз помнить */
    keep: 24,
    /** комната и паровоз отступают, пока звучит фраза */
    duck: 0.25,
    browserRate: 0.95,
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
  sim: {
    sigma: 0.5,
    /** у заданий генератора время ответа разбросано сильнее: от «вижу сразу» до «перечитаю ещё раз» */
    sigmaTask: 0.65,
    wrongSec: 1,
    swapSec: 0.3,
    carefulDetour: 2,
    greedyDetour: 6,
  },

  /**
   * Длительности и задержки анимаций. Ни одна не блокирует ввод и не задерживает паровоз
   * (план 0.5, 9.1). Форма движения — размах, кривая — живёт рядом с рисунком.
   */
  anim: {
    // рельсы
    layMs: 340,
    layDropCells: 1.15,
    /** «меньше движения»: кусок не падает, а проявляется */
    layCalmMs: 120,
    crateFlyMs: 380,
    denyMs: 260,

    // подсказки
    ghostAlpha: 0.55,
    ghostInMs: 160,
    ghostTurnMs: 120,
    routeInMs: 160,
    routeStepMs: 35,
    routeOutMs: 180,
    fadeTall: 0.45,
    fadeTallMs: 180,

    // семафор
    signalInMs: 220,
    signalArmMs: 150,
    signalHopMs: 200,
    signalLeaveAfterMs: 650,
    signalLeaveMs: 380,

    // человечки
    figureHopMs: 300,
    figureStepMs: 55,
    boardMs: 1300,
    boardStepMs: 170,
    pegHopMs: 320,
    masterHopMs: 260,
    masterLeaveAfterMs: 1500,
    masterLeaveMs: 900,
    moodFastMs: 2200,
    moodGreetMs: 2600,

    // паровоз
    gateMs: 700,
    /** «чухов» на клетку: темп растёт вместе со скоростью паровоза */
    chugsPerCell: 16,

    // слова-звуки
    wordMs: 900,
    maxWords: 3,
    chuffWordEveryMs: 8000,
    /** «TSCHU-TSCHU» молчит, если недавно звучало другое слово */
    chuffWordQuietMs: 2600,

    // камера
    introMs: 2500,
    introSkipMs: 220,

    // прибытие и крушение: вместе — не дольше двух секунд (план 2.5.4)
    finaleMs: 2000,
    /** тап пропускает финал, но не тот же самый, что положил последний кусок */
    finaleGuardMs: 250,
    arriveMs: 1700,
    confettiAfterMs: 420,
    bellAfterMs: 500,
    boomAfterMs: 820,
    ojeAfterMs: 1250,
    /** когда мир позирует для снимка на память */
    photoWonMs: 1250,
    photoLostMs: 1150,
  },

  /** Подсказки машиниста (план 11.5.7): сначала пусть долетит камера и отзвучат слова */
  lesson: { firstAfterMs: 500, nextAfterMs: 620, waitForWordsMs: 3000 },

  /** Экраны и смена сцен; остальные анимации интерфейса — в wood.css */
  ui: {
    screenOutMs: 220,
    steamInMs: 460,
    steamOutMs: 720,
    /** сколько ждать, пока размер окна перестанет меняться; поворот виден сразу */
    settleMs: 180,
    settleTurnMs: 60,
    /** место под билет «Вопросы» в меню, CSS px */
    ticketRow: 62,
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
    /** задания генератора: доля экрана под панель — высоты в портрете, ширины в ландшафте */
    taskHeight: 0.43,
    taskMaxHeight: 480,
    taskWidth: 0.4,
    taskWidthCompact: 0.44,
    taskMaxWidth: 560,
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
