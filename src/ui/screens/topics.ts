import { ru } from '../../i18n/ru';
import type { AiStatus } from '../../shared/questions/quizApi';
import {
  BASE_LEXICAL_TOPICS,
  CEFR_LEVELS,
  EXTRA_LEXICAL_TOPICS,
  GRAMMAR_GROUPS,
  MAX_GRAMMAR_TOPICS,
  VOCAB_TOPICS,
  isVocabTopic,
  type QuizConfig,
} from '../../shared/questions/topics';
import { TopicTrain, type Load } from '../TopicTrain';
import type { UiArt } from '../UiArt';
import { choice, row } from '../controls';
import { button, el, icon } from '../dom';
import type { Screen } from './Screen';

const NEW: QuizConfig = {
  level: 'A2',
  lexicalTopic: null,
  grammarTopics: [],
  wortstellung: false,
  listening: false,
};

/** Ящичек комода: тянешь за ручку — внутри, на фетре, лежат ярлычки */
function drawer(title: string, open: boolean, ...inside: HTMLElement[]) {
  const name = el('span', { class: 'drawer__name', text: title });
  const count = el('span', { class: 'drawer__count' });
  const box = el('div', { class: 'drawer__inside' }, el('div', { class: 'drawer__felt' }, ...inside));
  const front = button(
    {
      class: 'drawer__front',
      skin: 'drawer',
      onClick: () => pull(front.getAttribute('aria-expanded') !== 'true'),
    },
    name,
    count,
  );
  const pull = (on: boolean): void => {
    front.setAttribute('aria-expanded', String(on));
    root.classList.toggle('is-open', on);
    box.inert = !on;
  };
  const root = el('section', { class: 'drawer' }, front, box);
  pull(open);
  return {
    root,
    set(n: number, text = title): void {
      name.textContent = text;
      count.textContent = n ? String(n) : '';
      count.hidden = n === 0;
    },
  };
}

/** Кто сочинит задания. Пустая строка — всё идёт как надо, говорить не о чем */
function noteOf({ by, ready, why }: AiStatus): string {
  const q = ru.quiz;
  if (by === null) return q.noServer;
  if (by === 'claude') return why === 'limit' ? q.limit : why === 'denied' ? q.denied : q.claude;
  return ready ? '' : q.noKey;
}

/**
 * Выбор вопросов: уровень, до пяти тем, о чём задания, порядок слов и аудирование. Всё выбранное
 * тут же встаёт вагонами в состав; нажатие на вагон отцепляет его.
 */
export function topicsScreen(o: {
  art: UiArt;
  initial: QuizConfig | null;
  status: Promise<AiStatus>;
  /** открыто кнопкой «Играть»: после выбора — сразу в путь */
  go: boolean;
  calm: boolean;
  /** экран открыт заново в другом размере: без представления */
  again: boolean;
  sound: { pick: () => void; drop: () => void; couple: () => void; leave: () => void };
  /** черновик: выбор переживает поворот экрана */
  change: (c: QuizConfig) => void;
  done: (c: QuizConfig) => void;
  bank: () => void;
  back: () => void;
}): Screen {
  const q = ru.quiz;
  const cur: QuizConfig = { ...NEW, ...o.initial, grammarTopics: [...(o.initial?.grammarTopics ?? [])] };

  const toggle = (topic: string): void => {
    const at = cur.grammarTopics.indexOf(topic);
    if (at >= 0) cur.grammarTopics.splice(at, 1);
    else if (cur.grammarTopics.length < MAX_GRAMMAR_TOPICS) cur.grammarTopics.push(topic);
    if (at >= 0) o.sound.drop();
    else o.sound.pick();
    sync();
  };

  const train = new TopicTrain(o.art, (key) => {
    if (key === 'order') cur.wortstellung = false;
    else if (key === 'audio') cur.listening = false;
    else cur.grammarTopics = cur.grammarTopics.filter((t) => t !== key);
    o.sound.drop();
    sync();
  });
  train.calm = o.calm;
  train.onCouple = o.sound.couple;
  const loads = (): Load[] => [
    ...cur.grammarTopics.map((t): Load => ({ key: t, text: t, lang: 'de', kind: 'topic' })),
    ...(cur.wortstellung ? [{ key: 'order', text: q.order, lang: 'ru', kind: 'order' } as const] : []),
    ...(cur.listening ? [{ key: 'audio', text: q.listening, lang: 'ru', kind: 'audio' } as const] : []),
  ];

  // ── ящички с темами
  const chips: { root: HTMLButtonElement; topic: string }[] = [];
  const topicBox = (topics: readonly string[]): HTMLElement =>
    el(
      'div',
      { class: 'chips', attrs: { lang: 'de' } },
      ...topics.map((topic) => {
        const root = button({ class: 'chip', text: topic, onClick: () => toggle(topic) });
        chips.push({ root, topic });
        return root;
      }),
    );
  const groups = [
    { id: 'vocab' as const, topics: VOCAB_TOPICS, note: q.vocabNote },
    ...GRAMMAR_GROUPS.map((g) => ({ ...g, note: null })),
  ];
  // открыты ящички, где уже что-то выбрано, а в первый раз — глаголы: видно, что внутри
  const opened = (topics: readonly string[], id: string): boolean =>
    cur.grammarTopics.length ? topics.some((t) => cur.grammarTopics.includes(t)) : id === 'verbs';
  const drawers = groups.map(({ id, topics, note }) => ({
    topics,
    box: drawer(
      q.groups[id],
      opened(topics, id),
      topicBox(topics),
      ...(note ? [el('p', { class: 'drawer__note', text: note })] : []),
    ),
  }));

  // ── о чём задания: одна тема или любая
  const subjects: { root: HTMLButtonElement; topic: string | null }[] = [];
  const subject = (topic: string | null, text: string): HTMLElement => {
    const root = button({
      class: 'chip',
      text,
      attrs: { role: 'radio' },
      onClick: () => {
        cur.lexicalTopic = topic;
        o.sound.pick();
        sync();
      },
    });
    subjects.push({ root, topic });
    return root;
  };
  const about = drawer(
    q.about,
    false,
    el(
      'div',
      { attrs: { role: 'radiogroup', 'aria-label': q.about } },
      el('div', { class: 'chips' }, subject(null, q.anything)),
      el('p', { class: 'drawer__note', text: q.wider }),
      el('div', { class: 'chips', attrs: { lang: 'de' } }, ...EXTRA_LEXICAL_TOPICS.map((t) => subject(t, t))),
      el('p', { class: 'drawer__note', text: q.everyday }),
      el('div', { class: 'chips', attrs: { lang: 'de' } }, ...BASE_LEXICAL_TOPICS.map((t) => subject(t, t))),
    ),
  );

  // ── порядок слов и аудирование
  const yesNo = [
    { value: true, text: ru.settings.on },
    { value: false, text: ru.settings.off },
  ];
  const orderNote = el('span', { class: 'row__note' });
  const order = choice(
    q.order,
    yesNo,
    () => cur.wortstellung,
    (v) => {
      cur.wortstellung = v;
      o.sound.pick();
      sync();
    },
  );
  const orderRow = row(q.order, order, orderNote);
  const listening = choice(
    q.listening,
    yesNo,
    () => cur.listening,
    (v) => {
      cur.listening = v;
      o.sound.pick();
      sync();
    },
  );

  const level = choice(
    q.level,
    CEFR_LEVELS.map((l) => ({ value: l, text: l, title: `${l}, ${q.levels[l]}` })),
    () => cur.level,
    (v) => {
      cur.level = v;
      o.sound.pick();
      sync();
    },
  );
  const levelName = el('span', { class: 'row__note' });
  const count = el('h3', { class: 'topics__count', attrs: { 'aria-live': 'polite' } });
  const note = el('p', { class: 'topics__note', attrs: { role: 'status', hidden: '' } });
  void o.status.then((s) => {
    note.textContent = noteOf(s);
    note.hidden = note.textContent === '';
  });
  const done = button(
    {
      class: 'btn',
      skin: 'button:blue',
      onClick: () => {
        o.sound.leave();
        train.leave();
        o.done({ ...cur, grammarTopics: [...cur.grammarTopics] });
      },
    },
    o.go ? icon('play') : null,
    el('span', { text: o.go ? q.go : q.done }),
  );

  const sync = (quiet = false): void => {
    const n = cur.grammarTopics.length;
    count.textContent = q.count(n, MAX_GRAMMAR_TOPICS);
    for (const { root, topic } of chips) {
      const on = cur.grammarTopics.includes(topic);
      root.setAttribute('aria-pressed', String(on));
      root.disabled = !on && n >= MAX_GRAMMAR_TOPICS;
    }
    for (const { topics, box } of drawers)
      box.set(topics.filter((t) => cur.grammarTopics.includes(t)).length);
    for (const { root, topic } of subjects)
      root.setAttribute('aria-checked', String(topic === cur.lexicalTopic));
    about.set(0, cur.lexicalTopic ? `${q.about}: ${cur.lexicalTopic}` : q.anything);
    // порядок слов — на материале первой грамматической темы: у наборов слов его нет
    const grammar = cur.grammarTopics.find((t) => !isVocabTopic(t)) ?? null;
    if (!grammar) cur.wortstellung = false;
    orderNote.textContent = q.orderNote(grammar);
    orderRow.classList.toggle('is-locked', !grammar);
    order.inert = !grammar;
    order.paint();
    listening.paint();
    levelName.textContent = q.levels[cur.level];
    done.disabled = n === 0 && !cur.listening;
    train.set(loads(), quiet);
    o.change({ ...cur, grammarTopics: [...cur.grammarTopics] });
  };

  const root = el(
    'div',
    { class: 'screen topics', attrs: { role: 'dialog', 'aria-label': q.title } },
    el(
      'div',
      { class: 'card topics__card pop', skin: 'card' },
      el(
        'header',
        { class: 'topics__head' },
        el('h2', { class: 'card__title', text: q.title }),
        button(
          { class: 'round-button', skin: 'round:birch', onClick: o.back, label: q.close },
          icon('cross'),
        ),
      ),
      train.root,
      el(
        'div',
        { class: 'topics__level' },
        el('span', { class: 'row__name', text: q.level }, levelName),
        level,
      ),
      el(
        'div',
        { class: 'topics__list' },
        count,
        ...drawers.map((d) => d.box.root),
        el('h3', { class: 'topics__count', text: q.about }),
        about.root,
        orderRow,
        row(q.listening, listening, q.listeningNote),
      ),
      note,
      el(
        'div',
        { class: 'topics__foot' },
        button(
          { class: 'btn btn--birch', skin: 'button:birch', onClick: o.bank },
          el('span', { text: q.bank }),
        ),
        done,
      ),
    ),
  );
  if (o.again) sync(true);
  return {
    root,
    focus: done,
    back: o.back,
    dim: true,
    blur: true,
    // состав подъезжает, когда экран уже виден
    visible: () => sync(o.again),
  };
}
