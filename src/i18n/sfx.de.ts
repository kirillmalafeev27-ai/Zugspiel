/** Слова-звуки (план 9.3). Собираются из деревянных брусков; язык переключается в настройках. */
export type Sfx =
  | 'los'
  | 'klack'
  | 'knapp'
  | 'tausch'
  | 'weg'
  | 'drei'
  | 'zwei'
  | 'eins'
  | 'abfahrt'
  | 'tschu'
  | 'schneller'
  | 'achtung'
  | 'einsteigen'
  | 'juhu'
  | 'kreuzung'
  | 'hoppla'
  | 'angekommen'
  | 'entgleist'
  | 'oje';

export type SfxLang = 'de' | 'ru';

const de: Record<Sfx, string> = {
  los: 'LOS!',
  klack: 'KLACK!',
  knapp: 'KNAPP!',
  tausch: 'TAUSCH!',
  weg: 'WEG DAMIT!',
  drei: 'DREI!',
  zwei: 'ZWEI!',
  eins: 'EINS!',
  abfahrt: 'ABFAHRT!',
  tschu: 'TSCHU-TSCHU',
  schneller: 'SCHNELLER!',
  achtung: 'ACHTUNG!',
  einsteigen: 'EINSTEIGEN!',
  juhu: 'JUHU!',
  kreuzung: 'KREUZUNG!',
  hoppla: 'HOPPLA!',
  angekommen: 'ANGEKOMMEN!',
  entgleist: 'ENTGLEIST!',
  oje: 'OJE!',
};

const ru: Record<Sfx, string> = {
  los: 'ПОЕХАЛИ!',
  klack: 'ЩЁЛК!',
  knapp: 'ЕЛЕ УСПЕЛ!',
  tausch: 'ОБМЕН!',
  weg: 'ДОЛОЙ!',
  drei: 'ТРИ!',
  zwei: 'ДВА!',
  eins: 'ОДИН!',
  abfahrt: 'ОТПРАВЛЕНИЕ!',
  tschu: 'ЧУХ-ЧУХ',
  schneller: 'БЫСТРЕЕ!',
  achtung: 'ВНИМАНИЕ!',
  einsteigen: 'ПОСАДКА!',
  juhu: 'УРА!',
  kreuzung: 'ПЕРЕКРЁСТОК!',
  hoppla: 'ОПА!',
  angekommen: 'ПРИЕХАЛИ!',
  entgleist: 'СОШЁЛ С РЕЛЬСОВ!',
  oje: 'ОЙ-ОЙ!',
};

export const sfx: Record<SfxLang, Record<Sfx, string>> = { de, ru };
export const sfxIds = Object.keys(de) as Sfx[];
