import { TrainSound } from '../audio/TrainSound';
import { bellRate } from '../audio/presets';
import { balance } from '../config/balance';
import { levelById, levels } from '../config/levels';
import { neighbor, type Cell } from '../core/board';
import type { CrashCause, GameEvent } from '../core/events';
import { generateLevel } from '../core/levelGen';
import type { Dir } from '../core/pieces';
import { starsOf } from '../core/rules';
import { plannedPiece, type GameState } from '../core/state';
import { findFrontOf } from '../core/track';
import { Round } from '../game/Round';
import { ru } from '../i18n/ru';
import { sfx } from '../i18n/sfx.de';
import { menuLevel } from '../render/menuLevel';
import type { CssRect, SceneLook } from '../scenes/GameScene';
import { layoutFor, readInsets, type FieldSpan, type ScreenLayout } from '../shared/layout';
import { QualityWatch } from '../shared/quality';
import { QuestionPanel, type Answer } from '../shared/QuestionPanel';
import { Speaker } from '../shared/questions/speech';
import type { AiStatus } from '../shared/questions/quizApi';
import type { QuizConfig } from '../shared/questions/topics';
import { kindOf, type QuestionProvider } from '../shared/questions/types';
import { localStorageWith, type Storage } from '../shared/storage';
import { onScreen } from '../shared/toy3d/awake';
import { GROUND_Y, ToyEngine } from '../shared/toy3d/engine';
import { Curtain } from '../ui/Curtain';
import { button, el, icon } from '../ui/dom';
import type { Loading } from '../ui/Loading';
import { QueueWidget } from '../ui/QueueWidget';
import { brewScreen } from '../ui/screens/brew';
import { lessonScreen } from '../ui/screens/lesson';
import { introScreen, levelsScreen, menuScreen } from '../ui/screens/menu';
import { errorScreen, pauseScreen } from '../ui/screens/pause';
import { resultsScreen } from '../ui/screens/results';
import { ScreenHost, type Screen } from '../ui/screens/Screen';
import { settingsScreen } from '../ui/screens/settings';
import { topicsScreen } from '../ui/screens/topics';
import { Skins } from '../ui/Skins';
import { Twinkle } from '../ui/Twinkle';
import { UiArt } from '../ui/UiArt';
import { dueLesson, type Lesson } from './lessons';
import { Progress, type Outcome, type Stars } from './progress';
import { Quiz } from './Quiz';
import { SettingsStore, type Settings } from './settings';
import { Stage, type StageSize } from './Stage';

export interface FinishReport {
  level: number;
  won: boolean;
  stars: Stars;
  passengers: number;
  laid: number;
  crated: number;
  replaced: number;
  timeMs: number;
  cause?: CrashCause;
}

export interface TrainOptions {
  questions: QuestionProvider;
  storage?: Storage;
  level?: number;
  onFinish?: (r: FinishReport) => void;
  /** только для тестов и съёмки: сид уровня и число проходов света */
  test?: { seed?: number; samples?: number };
}

type Mode = 'boot' | 'menu' | 'intro' | 'play' | 'finale' | 'results' | 'broken';

const PHOTO_ASPECT = 5 / 3;

/** Игра целиком: связывает сцену, раунд, вопросы и экраны */
export class App {
  readonly settings: SettingsStore;
  readonly progress: Progress;
  readonly quiz: Quiz;
  readonly sound = new TrainSound();
  readonly quality = new QualityWatch(() => this.settings.setForSession({ quality: 'low' }));
  private readonly speaker: Speaker;
  private readonly host: ScreenHost;
  readonly panel: QuestionPanel;
  private readonly hud: QueueWidget;
  private readonly steam: HTMLButtonElement;
  private readonly curtain = new Curtain(ru.loading);
  private readonly twinkle = new Twinkle();
  private readonly stageBox = el('div', { class: 'train__stage' });
  private readonly shade = el('div', { class: 'train__shade' });

  stage: Stage | null = null;
  private skins: Skins | null = null;
  private art: UiArt | null = null;
  layout!: ScreenLayout;

  mode: Mode = 'boot';
  round: Round | null = null;
  private level = 1;
  private offRound: (() => void) | null = null;
  private asking = 0;
  /** верный ответ ждёт клетку: следующий вопрос — после действия */
  private holding = false;
  /** раунд рассчитан на задания генератора: панель крупнее, единица времени длиннее */
  private tasks = false;
  /** камера долетела до поля */
  private landed = false;
  /** первый вопрос раунда на месте (или стало ясно, что его не будет) */
  private served = false;
  /** кто сочиняет задания; null — ещё не ответил */
  private author: AiStatus | null = null;
  /** для какой раскладки доски под варианты уже испечены */
  private panelFor = '';
  private cursor: Cell | null = null;
  private lessonAt = Infinity;
  /** окно потеряло фокус и его ещё не вернули */
  private away = false;
  /** на общей странице последний тап пришёлся мимо игры: клавиши сейчас не её */
  private elsewhere = false;
  private busy = false;
  private dead = false;
  /** ждём, пока видеокарта снова начнёт рисовать */
  private dark = false;
  /** размер сменился, пока игры не было на экране: примерим, когда она вернётся */
  private unseen = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly cleanup: (() => void)[] = [];
  private resizeTimer: ReturnType<typeof setTimeout> | undefined;
  private mendTimer: ReturnType<typeof setTimeout> | undefined;
  private finaleEnd: (() => void) | null = null;

  constructor(
    readonly root: HTMLElement,
    private readonly loading: Loading,
    readonly options: TrainOptions,
  ) {
    const own = options.storage ?? localStorageWith('train:');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.settings = new SettingsStore(own, { reducedMotion: () => motion.matches });
    this.progress = new Progress(own);
    // темп общий для всей серии: другие игры читают те же ключи
    this.quiz = new Quiz(options.questions, own, options.storage ?? localStorageWith(''));
    this.speaker = new Speaker(this.quiz.topics?.api ?? {}, this.sound.mixer, () =>
      this.settings.now.muted ? 0 : 1,
    );
    this.quiz.feed.onLoad = (q) => {
      if (q.audioText) this.speaker.prepare(q.audioText);
    };

    this.panel = new QuestionPanel(
      {
        label: ru.question.label,
        option: ru.question.option,
        correct: ru.question.correct,
        wrong: ru.question.wrong,
        wait: ru.ready,
        listen: ru.question.listen,
        read: ru.question.read,
      },
      (a) => this.onAnswer(a),
    );
    this.panel.onListen = () => void this.say();
    this.speaker.onSpeaking = (on) => {
      this.sound.speaking(on);
      this.panel.setSpeaking(on);
    };
    this.hud = new QueueWidget({
      clear: () => this.clearIntent(),
      crate: () => this.toggleCrate(),
      pause: () => this.pause(),
    });
    this.steam = button(
      {
        class: 'btn btn--small',
        skin: 'button:blue',
        onClick: () => this.toggleSteam(),
        attrs: { hidden: '' },
      },
      icon('steam'),
      el('span', { text: ru.hud.fullSteam }),
    );
    this.panel.aside.append(this.steam);
    this.panel.onResize = () => void this.skins?.dress(this.panel.root);

    const screens = el('div', { class: 'train__screens' });
    this.host = new ScreenHost(screens, () => this.skins);
    this.host.onChange = (s) => this.onScreen(s);
    root.append(this.stageBox, this.hud.root, this.panel.root, this.shade, screens, this.curtain.root);
    root.dataset.scene = 'boot';

    this.listen(motion);
    this.settings.onChange((now, before) => this.onSettings(now, before));
    this.applyMotion();
    this.sound.set(this.settings.now);
  }

  // ─────────────────────────── запуск ───────────────────────────

  async start(): Promise<void> {
    const step = (u: number): void => this.loading.progress(u);
    const met = this.meetAuthor();
    await fontsReady();
    // вкладку открыли и ушли: игра начнёт собираться, когда её увидят
    await onScreen();
    if (this.dead) return;
    const engine = ToyEngine.create();
    if (!engine) return this.fail(ru.error.webgl);
    step(0.04);

    // темы выбраны в прошлый раз — раскладка сразу под длинные задания
    this.tasks = this.quiz.topics?.expects === 'task';
    this.panel.setTasks(this.tasks);
    const size = this.measure();
    this.stage = await Stage.create(this.stageBox, engine, size, this.low);
    if (this.dead) return this.stage.destroy();
    const { scene, shop } = this.stage;
    shop.samples = this.options.test?.samples ?? null;
    this.stage.onLost(() => {
      this.pause();
      void this.wake();
    });
    scene.sound_ = this.sound;
    scene.look = this.look;
    scene.onFrame = (ms) => this.frame(ms);
    scene.onCell = (cell) => this.tapCell(cell);
    scene.anchors = {
      crate: () => this.rectOf(this.hud.crate),
      held: () => this.rectOf(this.hud.current),
    };

    const dpr = (): number => Math.min(window.devicePixelRatio || 1, balance.quality.maxDpr);
    this.skins = new Skins(engine, dpr);
    this.art = new UiArt(engine, dpr);
    if (this.options.test?.samples) this.skins.samples = this.art.samples = this.options.test.samples;
    else if (this.low) this.skins.samples = this.art.samples = 9;

    this.stage.frame(true, this.low);
    try {
      await this.stage.bake(this.stage.need(menuLevel, this.settings.now.words, this.low), (u) =>
        step(0.06 + u * 0.72),
      );
      if (this.dead) return;
      await this.bakeUi((u) => step(0.78 + u * 0.22));
    } catch (e) {
      return this.broke(e);
    }
    // к этому времени ответ обычно давно пришёл
    await met;
    if (this.stopped) return;
    this.stage.setSize(this.measure(), this.low);
    this.showMenu();
    step(1);
    this.loading.done();
  }

  /** Всё, что в интерфейсе вырезано из дерева */
  private async bakeUi(step: (u: number) => void = () => undefined): Promise<void> {
    const { art, skins, stage } = this;
    if (!art || !skins || !stage) return;
    const jobs: (() => Promise<unknown>)[] = [
      () => art.title(this.titleSize),
      () => this.bakeHud(),
      () => art.oops(sfx[this.settings.now.words].hoppla),
      () => this.bakeSteam(),
      () => skins.dress(this.hud.root),
      ...this.panelJobs(),
    ];
    for (const [i, job] of jobs.entries()) {
      await job();
      step((i + 1) / jobs.length);
      await new Promise((r) => setTimeout(r));
    }
    this.panel.wait('');
  }

  private async bakeSteam(): Promise<void> {
    if (this.stage && this.art) await this.curtain.prepare(this.stage.engine, Math.min(10, this.art.samples));
  }

  /** Доски под все раскладки вариантов: в раунде они меняются с каждым вопросом */
  private panelJobs(): (() => Promise<void>)[] {
    const { question: q } = this.layout;
    const key = `${this.tasks}:${Math.round(q.w)}x${Math.round(q.h)}`;
    if (key === this.panelFor) return [];
    this.panelFor = key;
    return this.panel.variants().map((set) => async () => {
      set();
      await this.skins?.dress(this.panel.root);
    });
  }

  /** Длинным заданиям — своя раскладка: панель крупнее, поле чуть мельче. Меняется под паром. */
  private async reshape(tasks: boolean): Promise<void> {
    this.tasks = tasks;
    this.panel.setTasks(tasks);
    if (tasks && this.art && !this.art.has('horn')) {
      await this.art.horn();
      if (this.art.has('horn')) this.panel.setHorn(this.art.picture('horn'));
    }
    this.stage?.setSize(this.measure(), this.low);
    for (const job of this.panelJobs()) await job();
  }

  private async bakeHud(): Promise<void> {
    const { art } = this;
    if (!art) return;
    const h = this.layout.hud.h;
    const slot = h * 0.74;
    const crate = h * 0.86;
    await art.hud(slot, crate);
    this.hud.setPictures({
      piece: (kind, rot, scale) => art.piece(kind, rot, scale),
      nextScale: 0.68,
      person: (i) => art.picture(`person:${i}`, h < 60 ? 0.86 : 1),
      crate: (x, y) => art.placed('crate', x, y),
    });
  }

  private get titleSize(): number {
    const { w, h } = this.box;
    return Math.round(Math.min(w / 7.5, h * (this.layout.landscape ? 0.136 : 0.12), 118));
  }

  private get low(): boolean {
    return this.settings.now.quality === 'low';
  }
  private get look(): SceneLook {
    const { calm, hints } = this.settings.now;
    return { calm, hints, low: this.low };
  }

  /** Игры больше нет: её убрали или она сломалась */
  private get stopped(): boolean {
    return this.dead || this.mode === 'broken';
  }

  private fail(text: string): void {
    if (this.stopped) return;
    this.mode = 'broken';
    this.round?.act({ type: 'PAUSE' });
    this.loading.done();
    void this.curtain.clear();
    void this.host.show(errorScreen(text, { text: ru.error.reload, run: () => window.location.reload() }));
  }

  /** Видеокарта так и не нарисовала, что просили */
  private broke(e: unknown): void {
    if (this.stopped) return;
    console.error(e);
    this.fail(ru.error.lost);
  }

  // ─────────────────────────── фон и потери ───────────────────────────

  /**
   * Игра снова на экране, или браузер отобрал контекст WebGL. Дождаться видеокарты и посмотреть, что
   * пропало, пока она молчала. Раунд до тех пор стоит.
   */
  private async wake(): Promise<void> {
    const { stage } = this;
    if (!stage || this.dark || this.stopped) return;
    this.dark = true;
    try {
      await stage.wake();
    } catch (e) {
      return this.broke(e);
    } finally {
      this.dark = false;
    }
    this.mend();
  }

  /** Все ли картинки на месте; если пропали — испечь заново. Чужую работу не прерывает: подождёт. */
  private mend(): void {
    clearTimeout(this.mendTimer);
    const { stage, skins, art } = this;
    if (!stage || !skins || !art || this.stopped) return;
    if (this.mode === 'boot' || this.busy) {
      this.mendTimer = setTimeout(() => this.mend(), balance.ui.settleMs);
      return;
    }
    if (!stage.shop.art.intact || !skins.intact || !art.intact) void this.settle(true, true);
  }

  /** Всё, что было испечено, — ещё раз. Экран в это время закрыт. */
  private async redo(): Promise<void> {
    const { stage, skins, art } = this;
    if (!stage || !skins || !art) return;
    stage.forget();
    await art.again();
    await skins.again();
    await this.bakeSteam();
    this.panel.forget();
    if (art.has('horn')) this.panel.setHorn(art.picture('horn'));
  }

  // ─────────────────────────── раскладка ───────────────────────────

  private get box(): { w: number; h: number } {
    return { w: this.root.clientWidth, h: this.root.clientHeight };
  }

  /** Места панелей и поля при нынешних размерах */
  private plan(): ScreenLayout {
    const { w, h } = this.box;
    const { cols, rows } = balance.field;
    const v = balance.view;
    const span = (c: number, r: number): FieldSpan => ({
      w: c + 0.4 + v.sideCells * 2,
      h: (r + 0.4) * GROUND_Y + v.headCells + v.footCells,
    });
    const old = this.layout as ScreenLayout | undefined;
    // посреди раунда поле не переворачивается, даже если адресная строка телефона уехала
    const keep = this.round && old && !old.landscape ? { wide: old.wide } : {};
    return layoutFor(
      w,
      h,
      readInsets(this.root),
      { portrait: span(cols, rows), landscape: span(rows, cols) },
      { task: this.tasks, ...keep },
    );
  }

  /** Посчитать места панелей и расставить DOM */
  private measure(): StageSize {
    const { w, h } = this.box;
    const inset = readInsets(this.root);
    const l = (this.layout = this.plan());
    this.root.classList.toggle('is-landscape', l.landscape);
    this.root.classList.toggle('is-compact', l.compact);
    this.root.style.setProperty('--gap', `${l.gap}px`);
    const put = (node: HTMLElement, r: CssRect): void => {
      Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    };
    put(this.hud.root, l.hud);
    put(this.panel.root, l.question);
    this.hud.layout(l.hud.h, l.hud.w);

    // заставка: поле между названием и кнопками
    const top = inset.top + (l.landscape ? Math.min(h * 0.215, 190) : Math.min(h * 0.185, 170));
    const buttons = l.landscape ? Math.min(h * 0.14, 104) : l.compact ? 150 : 178;
    const bottom = inset.bottom + buttons + (this.offersQuiz && !l.landscape ? balance.ui.ticketRow : 0);
    return {
      w,
      h,
      landscape: l.wide,
      field: l.field,
      menuField: { x: 2, y: top, w: w - 4, h: Math.max(120, h - top - bottom) },
    };
  }

  private rectOf(node: HTMLElement): CssRect | null {
    const r = node.getBoundingClientRect();
    if (r.width === 0) return null;
    const o = this.root.getBoundingClientRect();
    return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
  }

  private onResize(): void {
    if (!document.hidden) return this.resized();
    // уходя в фон, iPad примеряет странице чужие размеры — для снимков в списке приложений
    if (this.unseen) return;
    this.unseen = true;
    void onScreen().then(() => {
      this.unseen = false;
      this.resized();
    });
  }

  private resized(): void {
    if (!this.stage || this.stopped) return;
    const { w, h } = this.box;
    if (w < 40 || h < 40) return;
    const next = this.plan();
    const turned = next.wide !== this.layout.wide || next.landscape !== this.layout.landscape;
    // поворот — это другой мир: его показываем уже собранным, а пока поле стоит как стояло
    if (!turned) this.stage.setSize(this.measure(), this.low);
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(
      () => void this.settle(turned),
      turned ? balance.ui.settleTurnMs : balance.ui.settleMs,
    );
  }

  /**
   * Размер устоялся: допечь и переодеть, что нужно. Раунд при этом стоит.
   * `blank` — картинки пропали, и пекутся заново все.
   */
  private async settle(turned: boolean, blank = false): Promise<void> {
    await onScreen();
    const { stage, skins, round } = this;
    if (!stage || !skins || this.stopped) return;
    if (this.busy) {
      if (blank) this.mend();
      else this.resizeTimer = setTimeout(() => void this.settle(turned), balance.ui.settleMs);
      return;
    }
    this.busy = true;
    const held = round !== null && this.mode === 'play' && !round.state.paused;
    if (held) this.freeze(true);
    const level = round?.level ?? menuLevel;
    try {
      // клубы пара пропали тоже: занавес закроется гладким
      if (blank) this.curtain.forget();
      if (turned) await this.curtain.cover();
      if (blank) await this.redo();
      stage.setSize(this.measure(), this.low);
      const need = stage.need(level, this.settings.now.words, this.low);
      const big = stage.isBig(need);
      if (big) await this.curtain.cover();
      if (!stage.shop.ready(need)) {
        stage.scene.frozen = true;
        await stage.bake(need);
        this.rebuild();
        stage.scene.frozen = this.wantsFrozen;
      } else if (turned) this.rebuild();
      await this.bakeHud();
      await this.art?.title(this.titleSize);
      this.panel.fit();
      await skins.dress(this.hud.root, this.panel.root);
      this.sync();
      this.refreshScreen();
    } catch (e) {
      return this.broke(e);
    } finally {
      this.busy = false;
    }
    if (this.stopped) return;
    if (held) this.freeze(false);
    void this.curtain.clear();
  }

  /** Пересобрать мир из того же состояния */
  private rebuild(): void {
    const { stage, round } = this;
    if (!stage) return;
    if (round) {
      stage.frame(false, this.low);
      stage.scene.showRound(round);
      stage.scene.setCursor(this.cursor);
      if (this.mode === 'intro') stage.scene.intro(400, () => this.los());
    } else {
      stage.frame(true, this.low);
      stage.scene.showMenu();
    }
    stage.shop.sweep();
  }

  /** Экран, который зависит от размеров, проще открыть заново: без представления, сразу целиком */
  private reopen: ((again: boolean) => void) | null = null;
  private refreshScreen(): void {
    if (this.host.current && this.reopen) this.open(this.reopen, true);
  }

  private open(show: (again: boolean) => void, again = false): void {
    show(again);
    // показ нового экрана закрывает старый, а тот забывает, как его открыть, — поэтому запоминаем после
    this.reopen = show;
  }

  // ─────────────────────────── экраны ───────────────────────────

  private onScreen(s: Screen | null): void {
    this.shade.classList.toggle('is-on', !!s?.dim);
    this.stageBox.classList.toggle('is-blurred', this.wantsFrozen);
    if (this.stage) this.stage.scene.frozen = this.wantsFrozen;
    // полка и вопрос за открытым экраном не нажимаются и не попадают в фокус
    this.hud.root.inert = this.panel.root.inert = s !== null;
    if (s) this.twinkle.watch(s.root);
    else this.reopen = null;
  }
  /** Размытый мир стоит: размывать живую картинку каждый кадр телефону тяжело */
  private get wantsFrozen(): boolean {
    return !!this.host.current?.blur && this.mode !== 'menu';
  }

  private showMenu(): void {
    const { stage, art } = this;
    if (!stage || !art) return;
    this.mode = 'menu';
    this.root.dataset.scene = 'menu';
    stage.frame(true, this.low);
    stage.scene.showMenu();
    stage.shop.sweep();
    this.menu();
  }

  private menu(): void {
    this.open(() => {
      void this.host.show(
        menuScreen(
          this.art!,
          {
            play: () => this.depart(this.options.level ?? this.progress.frontier),
            levels: () => {
              this.press();
              void this.levelList();
            },
            settings: () => {
              this.press();
              this.openSettings(() => this.menu());
            },
          },
          this.offersQuiz ? { ...this.quizLabel, open: () => void this.topicList() } : null,
        ),
      );
    });
  }

  /** Узнать, есть ли кому сочинять задания: без этого в меню нет билета «Вопросы» */
  private async meetAuthor(): Promise<void> {
    const { topics } = this.quiz;
    if (!topics) return;
    const asked = topics.api.status().then((status) => {
      const offered = this.offersQuiz;
      this.author = status;
      // ответ опоздал к открытому меню — билет появится в нём сразу
      if (this.mode !== 'menu' || offered === this.offersQuiz) return;
      if (!this.host.current?.root.classList.contains('menu')) return;
      this.stage?.setSize(this.measure(), this.low);
      this.showMenu();
    });
    await Promise.race([asked, new Promise((r) => setTimeout(r, balance.ai.statusWaitMs))]);
  }

  /** Темы предлагаем, только если за ними есть живой источник */
  private get offersQuiz(): boolean {
    return !!this.author?.by;
  }

  /** «Играть» и выбор уровня. В самый первый раз игрок сначала решает, какие вопросы ему нужны */
  private depart(id: number): void {
    if (this.author?.ready && !this.quiz.chosen) void this.topicList(id);
    else void this.play(id);
  }

  /** Выбор тем. `go` — уровень, который ждёт: после выбора сразу в путь */
  private async topicList(go: number | null = null): Promise<void> {
    const { art, quiz } = this;
    if (!art || !quiz.topics || this.busy) return;
    this.press();
    const px = this.trainPx;
    const status = quiz.topics.api.status();
    // подпись об источнике меняет размер карточки, поэтому она должна успеть к показу
    const enough = new Promise((r) => setTimeout(r, balance.ai.statusGlanceMs));
    await Promise.all([art.topics(px), Promise.race([status, enough])]);
    if (this.mode !== 'menu') return;
    const decide = (config: QuizConfig | null): void => {
      quiz.choose(config);
      if (go !== null) {
        this.sound.play('horn', { volume: 0.5 });
        return void this.play(go);
      }
      this.press();
      this.menu();
    };
    const screen = topicsScreen({
      art,
      px,
      initial: quiz.config,
      status,
      go: go !== null,
      calm: this.settings.now.calm,
      sound: {
        pick: () => this.sound.play('pick'),
        drop: () => this.sound.play('pick', { rate: 0.75 }),
        couple: () => this.sound.play('lay', { volume: 0.4, rate: 1.35 }),
      },
      done: decide,
      bank: () => decide(null),
      back: () => {
        this.press();
        this.menu();
      },
    });
    // места на этом экране держит CSS: при новом размере выбор остаётся, доски — по мерке
    this.open((again) => void (again ? this.skins?.dress(screen.root) : this.host.show(screen)));
  }

  private async levelList(): Promise<void> {
    const { w, h } = this.box;
    const { landscape } = this.layout;
    const byWidth = landscape ? (w - 140) / 4 : (w - 28 - 40) / 3;
    const byHeight = landscape ? (h - 190) / 2 / 1.38 : (h - 200) / 3 / 1.38;
    const cube = Math.round(Math.max(66, Math.min(150, byWidth, byHeight)));
    const cards = levels.map((l) => ({
      id: l.id,
      open: this.progress.isOpen(l.id) || l.id === this.options.level,
      stars: this.progress.stars(l.id),
    }));
    await this.art!.cubes(cube, cards);
    if (this.mode !== 'menu') return;
    this.open(() => {
      void this.host.show(
        levelsScreen(this.art!, cards, cube, {
          pick: (id) => this.depart(id),
          back: () => {
            this.press();
            this.menu();
          },
        }),
      );
    });
    this.reopen = () => void this.levelList();
  }

  private openSettings(back: () => void): void {
    this.open(() => {
      void this.host.show(
        settingsScreen(
          this.art!,
          () => this.settings.now,
          (patch) => {
            this.settings.set(patch);
            this.press();
          },
          { autoLow: this.settings.autoLow },
          {
            done: () => {
              this.press();
              back();
            },
          },
        ),
      );
    });
  }

  private press(): void {
    this.sound.play('press');
  }

  // ─────────────────────────── раунд ───────────────────────────

  /** Новый раунд: пар закрывает стол, на нём расставляют другое поле */
  async play(id: number): Promise<void> {
    const { stage, art } = this;
    if (this.busy || !stage || !art || this.mode === 'broken') return;
    this.busy = true;
    this.sound.unlock();
    this.sound.play('steam', { volume: 0.7 });
    this.press();
    try {
      await this.curtain.cover();
      this.host.close();
      this.endRound();
      this.level = id;
      const config = levelById(id);
      const level = generateLevel(config, this.options.test?.seed ?? Math.floor(Math.random() * 2 ** 31));
      const kind = this.quiz.prepare();
      stage.scene.frozen = true;
      await this.reshape(kind === 'task');
      await stage.bake(stage.need(level, this.settings.now.words, this.low));
      await art.results(this.starSize, 88);
      await art.lesson();
      if (this.stopped) return;
      const round = new Round(config, level, this.quiz.pace(kind));
      this.round = round;
      this.offRound = round.on((events, state) => this.onRound(events, state));
      this.mode = 'intro';
      this.root.dataset.scene = 'round';
      stage.frame(false, this.low);
      stage.scene.frozen = false;
      stage.scene.showRound(round);
      stage.shop.sweep();
      this.cursor = null;
      this.holding = false;
      this.panel.wait();
      this.panel.setPaused(false);
      this.sync();
      const seconds = Math.ceil(config.departA * round.state.unitSec);
      this.open(
        () =>
          void this.host.show(introScreen(id, seconds, this.layout.field, { skip: () => this.skipIntro() })),
      );
      stage.scene.intro(balance.anim.introMs, () => this.los());
      const ticket = this.asking;
      void this.quiz.feed.prime().then(() => {
        if (ticket !== this.asking) return;
        this.served = true;
        this.begin();
      });
    } catch (e) {
      return this.broke(e);
    } finally {
      this.busy = false;
    }
    void this.curtain.clear();
  }

  private get starSize(): number {
    return this.layout.compact ? 52 : 62;
  }

  private skipIntro(): void {
    if (this.mode !== 'intro' || !this.stage) return;
    this.stage.scene.skipIntro();
    this.los();
  }

  private los(): void {
    if (this.mode !== 'intro') return;
    this.landed = true;
    this.begin();
  }

  /** Раунд начинается, когда камера долетела, а первый вопрос на месте: ожидание времени не стоит */
  private begin(): void {
    const { round, stage, quiz } = this;
    if (this.mode !== 'intro' || !this.landed || !round || !stage) return;
    if (!this.served) return this.later(balance.question.waitNoteMs, () => void this.brew());
    const kind = quiz.open();
    // ждали заданий, а пришёл вопрос из банка: думать над ним недолго, и часы пойдут по его мерке
    if ((kind === 'task') !== this.tasks) round.repace(quiz.pace(kind));
    this.mode = 'play';
    this.host.close();
    round.start();
    stage.scene.los();
    void this.ask();
    this.lessonAt = performance.now() + balance.lesson.firstAfterMs;
    // ушёл, пока ворота открывались, — раунд не начнётся без игрока
    if (document.hidden || this.away || this.dark) this.pause();
  }

  /** Первые задания ещё сочиняются: поле открыто, раунд ждёт */
  private async brew(): Promise<void> {
    const { art, quiz } = this;
    const waiting = (): boolean => this.mode === 'intro' && this.landed && !this.served;
    if (!waiting() || !art) return;
    await art.topics(this.trainPx);
    const { config } = quiz;
    if (!waiting() || !config) return;
    this.open(() => {
      void this.host.show(
        brewScreen({
          art,
          config,
          place: this.layout.question,
          calm: this.settings.now.calm,
          bank: () => {
            this.press();
            quiz.skip();
          },
          menu: () => void this.toMenu(),
        }),
      );
    });
  }

  /** Масштаб состава из тем: CSS-пикселей в единице модели */
  private get trainPx(): number {
    return this.layout.compact ? 76 : this.layout.landscape ? 128 : 94;
  }

  /** Что выбрал игрок — строка на билете */
  private get quizLabel(): { text: string; rest: string } {
    const { config } = this.quiz;
    return config ? ru.quiz.summary(config) : { text: ru.quiz.bank, rest: '' };
  }

  private endRound(): void {
    this.offRound?.();
    this.offRound = null;
    this.round = null;
    this.asking++;
    this.landed = this.served = false;
    this.speaker.stop();
    this.finaleEnd = null;
    this.lessonAt = Infinity;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.sound.tension('calm');
    this.sound.hold(false);
    this.panel.setPaused(false);
    this.hud.setPaused(false);
    this.root.classList.remove('is-finale');
  }

  /** Отложить на время раунда */
  private later(ms: number, f: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      f();
    }, ms);
    this.timers.add(t);
  }

  private async ask(): Promise<void> {
    const { round } = this;
    if (!round || round.over) return;
    const ticket = ++this.asking;
    const { feed } = this.quiz;
    if (!feed.ready) this.hold(true);
    try {
      const q = await feed.take();
      if (ticket !== this.asking || round !== this.round || round.over) return;
      this.hold(false);
      this.panel.show(q);
      this.sync();
      if (q.audioText) void this.say();
    } catch (e) {
      console.warn('Вопрос не загрузился', e);
      if (ticket !== this.asking || round !== this.round) return;
      this.freeze(true);
      void this.host.show(
        errorScreen(ru.error.questions, {
          text: ru.error.retry,
          run: () => {
            this.host.close();
            this.freeze(false);
            void this.ask();
          },
        }),
      );
    }
  }

  /** Вопрос ещё в пути: часы раунда стоят сразу, а чуть позже об этом скажет и панель */
  private hold(on: boolean): void {
    const { round } = this;
    if (!round || round.held === on) return;
    round.advance();
    round.held = on;
    if (on)
      this.later(balance.question.waitNoteMs, () => {
        if (!round.held || round !== this.round) return;
        this.panel.wait(ru.question.wait);
        this.sync();
        this.hush();
      });
    else this.hush();
  }

  /** Паровоз стоит — на паузе или в ожидании вопроса: переезд молчит */
  private hush(): void {
    const { round } = this;
    this.sound.hold(!!round && (round.state.paused || round.held));
  }

  /** Произнести фразу задания. Услышать нельзя — она станет текстом, и вопрос останется честным */
  private async say(): Promise<void> {
    const { panel, speaker } = this;
    const q = panel.current;
    if (!q?.audioText) return;
    const how = await speaker.speak(q.audioText);
    if (panel.current !== q) return;
    if (how === 'tap') panel.callToListen();
    else if (how === 'silent') panel.reveal(speaker.mute);
  }

  private onAnswer(a: Answer): void {
    const { round } = this;
    if (!round || round.over) return;
    this.speaker.stop();
    this.quiz.answered(a.question, a);
    this.sound.play(a.correct ? 'right' : 'wrong');
    if (!a.correct && this.art?.has('oops')) this.panel.oops(this.art.picture('oops'));
    round.act({ type: 'ANSWER', correct: a.correct, timeMs: a.timeMs });
    const { rightFlashMs, wrongFeedbackMs, wrongTaskMs } = balance.question;
    const wrongMs = kindOf(a.question) === 'task' ? wrongTaskMs : wrongFeedbackMs;
    this.later(a.correct ? rightFlashMs : wrongMs, () => this.next());
  }

  /** Следующий вопрос — сразу или, если ответ ждёт клетку, после действия */
  private next(): void {
    if (!this.round || this.round.over) return;
    if (this.round.state.ready) this.holding = true;
    else void this.ask();
  }

  private onRound(events: readonly GameEvent[], state: GameState): void {
    for (const e of events) {
      switch (e.type) {
        case 'READY':
          if (!e.on && this.holding) {
            this.holding = false;
            void this.ask();
          }
          break;
        case 'CRATED':
          this.later(balance.anim.crateFlyMs, () => this.hud.bump());
          break;
        case 'BOARDED':
          this.later(balance.anim.boardMs, () => this.hud.cheer());
          break;
        case 'QUEUE':
        case 'SIGNAL':
          this.lessonAt = Math.min(this.lessonAt, performance.now() + balance.lesson.nextAfterMs);
          break;
        case 'ARRIVED':
        case 'CRASH':
          this.finish(state);
          return;
        default:
          break;
      }
    }
    this.sync();
  }

  /** Привести полку и шапку вопроса в соответствие состоянию */
  private sync(): void {
    const { round, art, stage } = this;
    if (!round || !art || !stage) return;
    const { state } = round;
    const { o } = stage.scene;
    const plan = plannedPiece(state);
    const crate = state.intent?.kind === 'crate';
    const closed = round.closed;
    const kind = state.queue.current;
    this.hud.update({
      current: kind,
      rot: o.piece({ kind, rot: plan?.rot ?? 0 }).rot,
      next: state.queue.next,
      crate,
      aimed: plan !== null,
      depart: state.train.status === 'depot' ? (state.train.departAt - state.time) * state.unitSec : null,
      boarded: state.groups.filter((g) => g.boarded).length,
    });
    const q = ru.question;
    // значок в шапке: предмет ровно посреди квадратика; длинная тень легла бы на слова
    const box = 28;
    const small = this.layout.compact ? 0.5 : 0.56;
    const badge = (key: string, scale: number, dy = 0): Node =>
      art.placed(key, box / 2, box / 2 + dy, scale, false);
    if (closed && !state.intent) this.panel.setHeader('closed', q.closed);
    else if (state.ready) this.panel.setHeader('ready', q.ready);
    else if (crate) this.panel.setHeader('crate', q.crate, 'crate', () => badge('crate', small * 0.85, 4));
    else if (plan) {
      const p = o.piece(plan);
      this.panel.setHeader('lay', q.lay, `${p.kind}${p.rot}`, () => badge(`piece:${p.kind}:${p.rot}`, small));
    } else this.panel.setHeader('free', q.free);
    const full = round.fast && closed;
    this.panel.setIdle(state.ready || full);
    if (this.steam.hidden === closed) {
      this.steam.hidden = !closed;
      if (closed) void this.skins?.dress(this.panel.root);
    }
    this.steam.setAttribute('aria-pressed', String(full));
    this.steam.classList.toggle('is-on', full);
  }

  private frame(ms: number): void {
    if (this.dead) return;
    // пока пекутся картинки, кадры идут редко — это не тормоза
    if (this.busy) this.quality.reset();
    else if (this.mode === 'menu' || this.mode === 'play') this.quality.frame(ms);
    const { round } = this;
    if (!round || this.mode !== 'play') return;
    if (round.state.train.status === 'depot') this.sync();
    // подсказка останавливает мир: пусть камера долетит, а слово-звук отзвучит
    const waited = performance.now() - this.lessonAt;
    const scene = this.stage!.scene;
    if (waited >= 0 && !scene.flying && (!scene.talking || waited > balance.lesson.waitForWordsMs)) {
      this.lessonAt = Infinity;
      this.checkLesson();
    }
  }

  // ─────────────────────────── ход игрока ───────────────────────────

  tapCell(cell: Cell): void {
    const { round } = this;
    if (!round || this.mode !== 'play' || this.host.current) return;
    const before = plannedPiece(round.state);
    round.act({ type: 'SET_INTENT', kind: 'lay', cell });
    const after = plannedPiece(round.state);
    if (after) this.sound.play(before?.cell === cell ? 'turn' : 'pick');
  }

  private rotate(): void {
    const { round } = this;
    if (!round || !plannedPiece(round.state)) return;
    round.act({ type: 'ROTATE' });
    this.sound.play('turn');
  }

  private toggleCrate(): void {
    const { round } = this;
    if (!round || this.mode !== 'play' || this.host.current) return;
    if (round.state.intent?.kind === 'crate') return this.clearIntent();
    round.act({ type: 'SET_INTENT', kind: 'crate' });
    this.sound.play('pick', { rate: 0.7 });
  }

  private clearIntent(): void {
    const { round } = this;
    if (!round?.state.intent || this.mode !== 'play' || this.host.current) return;
    round.act({ type: 'CLEAR_INTENT' });
    this.sound.play('pick', { rate: 0.85 });
  }

  /** «Полный ход»: путь замкнут, ждать нечего */
  private toggleSteam(): void {
    const { round } = this;
    if (!round?.closed) return;
    round.fast = !round.fast;
    this.sound.play(round.fast ? 'horn' : 'press', { volume: 0.6 });
    this.sync();
  }

  private moveCursor(screen: Dir): void {
    const { round, stage } = this;
    if (!round || !stage) return;
    const { level, pieces, train } = round.state;
    if (this.cursor === null) {
      const front = findFrontOf(level, pieces, train);
      this.cursor = front.kind === 'station' ? level.start : (front.cell ?? level.start);
    } else this.cursor = neighbor(level, this.cursor, stage.scene.o.undir(screen)) ?? this.cursor;
    stage.scene.setCursor(this.cursor);
  }

  // ─────────────────────────── пауза и подсказки ───────────────────────────

  /** Остановить раунд и размыть вопрос (план 2.6) */
  private freeze(on: boolean): void {
    const { round } = this;
    if (!round || round.over) return;
    round.act({ type: on ? 'PAUSE' : 'RESUME' });
    this.panel.setPaused(on);
    this.hush();
    if (on) this.speaker.stop();
  }

  pause(): void {
    const { round } = this;
    if (!round || round.over || this.mode !== 'play' || this.host.current) return;
    this.freeze(true);
    this.hud.setPaused(true);
    this.press();
    this.pauseMenu();
  }

  private pauseMenu(): void {
    this.open(() => {
      void this.host.show(
        pauseScreen({
          resume: () => this.resume(),
          restart: () => void this.play(this.level),
          settings: () => {
            this.press();
            this.openSettings(() => this.pauseMenu());
          },
          menu: () => void this.toMenu(),
        }),
      );
    });
  }

  private resume(): void {
    this.press();
    this.host.close();
    this.hud.setPaused(false);
    this.freeze(false);
    this.sync();
  }

  private async toMenu(): Promise<void> {
    const { stage } = this;
    if (this.busy || !stage) return;
    this.busy = true;
    this.press();
    this.sound.play('steam', { volume: 0.5 });
    try {
      await this.curtain.cover();
      this.host.close();
      this.endRound();
      stage.scene.frozen = true;
      await stage.bake(stage.need(menuLevel, this.settings.now.words, this.low));
      if (this.stopped) return;
      stage.scene.frozen = false;
      stage.setSize(this.measure(), this.low);
      this.showMenu();
      if (!this.offersQuiz) void this.meetAuthor();
    } catch (e) {
      return this.broke(e);
    } finally {
      this.busy = false;
    }
    void this.curtain.clear();
  }

  private checkLesson(): void {
    const { round, progress } = this;
    if (!round || this.host.current) return;
    const { state } = round;
    const lesson = dueLesson(state, (id) => progress.knows(id), {
      route: this.settings.now.hints && state.config.hints === 'all',
    });
    if (lesson) this.teach(lesson);
  }

  private teach(lesson: Lesson): void {
    const { stage, art } = this;
    if (!stage || !art) return;
    this.freeze(true);
    this.open(() => {
      const target = lesson.cell === null ? this.rectOf(this.hud.crate) : stage.scene.cellRect(lesson.cell);
      const { question } = this.layout;
      void this.host.show(
        lessonScreen(art, ru.lesson[lesson.id], target, question, {
          ok: () => {
            this.progress.learn(lesson.id);
            this.press();
            this.host.close();
            this.freeze(false);
          },
        }),
      );
    });
  }

  // ─────────────────────────── финал ───────────────────────────

  private finish(state: GameState): void {
    const { round, stage } = this;
    if (!round || !stage || this.mode === 'finale') return;
    this.mode = 'finale';
    this.asking++;
    this.speaker.stop();
    this.holding = false;
    this.steam.hidden = true;
    this.root.classList.add('is-finale');
    const won = state.train.status === 'arrived';
    const stars = starsOf(state);
    const timeMs = Math.round(round.playedMs);
    const groups = state.groups.filter((g) => g.boarded).length;
    const outcome = this.progress.finish(this.level, stars, timeMs);
    const { laid, crated, replaced } = state.stats;
    const { cause } = state.train;
    this.options.onFinish?.({
      level: this.level,
      won,
      stars,
      passengers: groups * balance.passengers.perGroup,
      laid,
      crated,
      replaced,
      timeMs,
      ...(cause ? { cause } : {}),
    });

    const { photoWonMs, photoLostMs, finaleMs, finaleGuardMs } = balance.anim;
    let shot: Promise<HTMLImageElement | null> | null = null;
    const shoot = (): void => void (shot ??= stage.scene.snapshot(PHOTO_ASPECT));
    this.later(won ? photoWonMs : photoLostMs, shoot);
    const end = (): void => {
      if (this.mode !== 'finale' || this.round !== round) return;
      this.finaleEnd = null;
      shoot();
      void shot!.then((image) => {
        if (this.mode === 'finale' && this.round === round)
          this.results(state, stars, groups, timeMs, outcome, image);
      });
    };
    this.later(finaleMs, end);
    this.later(finaleGuardMs, () => (this.finaleEnd = end));
  }

  private results(
    state: GameState,
    stars: Stars,
    groups: number,
    timeMs: number,
    outcome: Outcome,
    shot: HTMLImageElement | null,
  ): void {
    const { art } = this;
    if (!art) return;
    this.mode = 'results';
    this.root.dataset.scene = 'results';
    const { config, train, stats } = state;
    const won = train.status === 'arrived';
    const next = won && !config.endless ? (levels.find((l) => l.id === config.id + 1)?.id ?? null) : null;
    this.open((again) => {
      void this.host.show(
        resultsScreen(
          art,
          {
            level: config.id,
            endless: config.endless,
            won,
            stars,
            groups,
            cause: train.cause,
            stats,
            timeMs,
            outcome,
            shot,
            next,
          },
          { star: this.starSize, car: 88 },
          {
            bell: (i) => this.sound.play('ding', { rate: bellRate(i) }),
            star: (i, node) => {
              this.sound.play('star', { rate: bellRate(i) });
              this.twinkle.burst(node, 8, 26);
            },
            card: () => this.sound.play('lay', { volume: 0.35, rate: 1.2 }),
          },
          {
            again: () => void this.play(this.level),
            next: () => void this.play(next!),
            menu: () => void this.toMenu(),
          },
          again,
        ),
      );
    });
  }

  // ─────────────────────────── настройки ───────────────────────────

  private applyMotion(): void {
    const { calm } = this.settings.now;
    this.root.classList.toggle('is-calm', calm);
    this.curtain.calm = calm;
    this.twinkle.calm = calm;
  }

  private onSettings(now: Settings, before: Settings): void {
    this.sound.set(now);
    this.applyMotion();
    if (now.muted) this.speaker.stop();
    const { stage } = this;
    if (!stage) return;
    stage.scene.applyLook(this.look);
    if (now.quality !== before.quality) stage.setSize(this.measure(), this.low);
    if (now.words !== before.words) {
      void this.art?.oops(sfx[now.words].hoppla);
      const level = this.round?.level ?? menuLevel;
      // слова допекаются между кадрами; старые листы уберёт следующая смена сцены
      void stage.shop.prepare(stage.need(level, now.words, this.low)).catch((e: unknown) => console.warn(e));
    }
  }

  // ─────────────────────────── ввод ───────────────────────────

  private listen(motion: MediaQueryList): void {
    const on = <T extends EventTarget>(
      target: T,
      type: string,
      f: (e: never) => void,
      o?: AddEventListenerOptions,
    ): void => {
      target.addEventListener(type, f as EventListener, o);
      this.cleanup.push(() => target.removeEventListener(type, f as EventListener, o));
    };
    const resize = new ResizeObserver(() => this.onResize());
    resize.observe(this.root);
    this.cleanup.push(() => resize.disconnect());

    on(window, 'keydown', (e: KeyboardEvent) => this.onKey(e));
    on(
      window,
      'pointerdown',
      (e: PointerEvent) => (this.elsewhere = !this.root.contains(e.target as Node | null)),
      { capture: true, passive: true },
    );
    on(window, 'blur', () => {
      this.away = true;
      this.pause();
    });
    on(window, 'focus', () => (this.away = false));
    on(document, 'visibilitychange', () => {
      this.sound.sleep(document.hidden);
      if (document.hidden) return this.pause();
      this.quality.reset();
      void this.wake();
    });
    // страницу достали из кэша кнопкой «назад»
    on(window, 'pageshow', (e: PageTransitionEvent) => e.persisted && void this.wake());
    // звук просыпается от любого жеста: первым может стать и клавиша
    for (const type of ['pointerup', 'click', 'touchend'])
      on(this.root, type, () => this.sound.unlock(), { capture: true, passive: true });
    on(
      this.root,
      'pointerdown',
      () => {
        this.away = false;
        this.host.byKeyboard = false;
        this.finaleEnd?.();
      },
      { capture: true },
    );
    let calm = this.settings.now;
    on(motion, 'change', () => {
      this.settings.refresh(calm);
      calm = this.settings.now;
    });
  }

  private onKey(e: KeyboardEvent): void {
    if (this.dead || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // внутри чужой страницы игра слушает клавиши, только пока игрок занят ею
    const target = e.target as Node | null;
    const nobody = target === document.body || target === document.documentElement;
    if (!this.root.contains(target) && (this.elsewhere || !nobody)) return;
    this.sound.unlock();
    this.away = false;
    this.host.byKeyboard = true;

    const { current } = this.host;
    // пролёт камеры пропускает любая клавиша; когда он кончился, экран ожидания — обычный экран
    if (current && (this.mode !== 'intro' || this.landed)) {
      this.host.trap(e);
      if (e.code === 'Escape' || (e.code === 'KeyP' && current.root.classList.contains('pause'))) {
        e.preventDefault();
        current.back?.();
      } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat && !this.host.holdsFocus) {
        // ни одна кнопка не в фокусе — Enter жмёт главное действие
        e.preventDefault();
        current.focus?.click();
      }
      return;
    }
    if (this.mode === 'intro' && (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape')) {
      e.preventDefault();
      this.skipIntro();
      return;
    }
    if (this.mode === 'finale') return this.finaleEnd?.();
    if (this.mode !== 'play' || e.repeat) return;

    const focused = document.activeElement;
    const native =
      focused instanceof HTMLButtonElement &&
      this.root.contains(focused) &&
      focused.matches(':focus-visible');
    const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    const arrow = ({ ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 } as const)[e.code];
    if (digit) this.panel.press(Number(digit[1]) - 1);
    else if (arrow !== undefined) this.moveCursor(arrow);
    else if (e.code === 'Enter' && !native) {
      if (this.cursor === null) this.moveCursor(0);
      this.tapCell(this.cursor!);
    } else if (e.code === 'Space' && !native) this.clearIntent();
    else if (e.code === 'KeyR') this.rotate();
    else if (e.code === 'KeyX') this.toggleCrate();
    else if (e.code === 'KeyF') this.toggleSteam();
    else if (e.code === 'KeyL') void this.say();
    else if (e.code === 'KeyP' || e.code === 'Escape') this.pause();
    else return;
    e.preventDefault();
  }

  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    this.endRound();
    clearTimeout(this.resizeTimer);
    clearTimeout(this.mendTimer);
    this.cleanup.forEach((f) => f());
    this.host.close();
    this.twinkle.stop();
    this.curtain.destroy();
    this.sound.destroy();
    this.stage?.destroy();
    this.stage = null;
  }
}

/** Буквы вырезаются из шрифта, поэтому он нужен раньше всего */
async function fontsReady(): Promise<void> {
  const faces = [400, 700, 900].flatMap((w) => [
    document.fonts.load(`${w} 32px Rubik`, 'Bahnhof'),
    document.fonts.load(`${w} 32px Rubik`, 'Паровоз'),
  ]);
  await Promise.race([Promise.all(faces), new Promise((r) => setTimeout(r, 4000))]);
}
