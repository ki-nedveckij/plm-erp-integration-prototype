/* ============================================================
   PLM ↔ ERP — кликабельный прототип подсистемы интеграции
   Чистый JS, без зависимостей и сборки.
   Все данные демонстрационные.
   ============================================================ */
'use strict';

if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

/* ---------------- Утилиты ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function pad(n) { return String(n).padStart(2, '0'); }

function nowStamp() {
  const d = new Date();
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function todayRu() {
  const d = new Date();
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

let seq = 144;
function nextNumber(prefix, width = 4) {
  seq += 1;
  return prefix + String(seq).padStart(width, '0');
}

/* ---------------- Справочники статусов ---------------- */
const STATUS = {
  draft:     { label: 'Черновик',              cls: 'st-draft' },
  check:     { label: 'На проверке',           cls: 'st-check' },
  approve:   { label: 'На согласовании',       cls: 'st-approve' },
  approved:  { label: 'Утверждена',            cls: 'st-approved' },
  sent:      { label: 'Передана в ERP',        cls: 'st-sent' },
  accepted:  { label: 'Принята ERP',           cls: 'st-accepted' },
  failed:    { label: 'Передача не выполнена', cls: 'st-failed' },
  changed:   { label: 'Изменена',              cls: 'st-changed' }
};

const PKG = {
  queued:   { label: 'В очереди',  cls: 'pkg-queued' },
  check:    { label: 'Проверка',   cls: 'pkg-check' },
  sending:  { label: 'Передача',   cls: 'pkg-sending' },
  accepted: { label: 'Принят',     cls: 'pkg-accepted' },
  error:    { label: 'Ошибка',     cls: 'pkg-error' }
};

const TYPE_CLS = {
  'Сборка': 'type-Сборка',
  'Деталь': 'type-Деталь',
  'Материал': 'type-Материал',
  'Комплектующее': 'type-Комплектующее'
};

const LIFECYCLE = [
  { key: 'draft',     short: 'Черновик',      text: 'Конструктор ведёт электронную структуру изделия. Передача в ERP запрещена.' },
  { key: 'check',     short: 'На проверке',   text: 'Проверка комплектности ЭСИ: документы, обязательные атрибуты, единицы измерения.' },
  { key: 'approve',   short: 'На согласовании', text: 'Согласование версии ответственными. Пакет обмена ещё не формируется.' },
  { key: 'approved',  short: 'Утверждена',    text: 'Событие утверждения формирует пакет обмена и ставит его в очередь.' },
  { key: 'sent',      short: 'Передана в ERP', text: 'Пакет передан в ERP, ожидается подтверждение с идентификаторами записей.' },
  { key: 'accepted',  short: 'Принята ERP',   text: 'ERP подтвердила спецификацию. Версия доступна планированию, предыдущая — недействующая.' },
  { key: 'failed',    short: 'Передача не выполнена', text: 'Пакет отклонён или ERP недоступна. Версия не используется в планировании, пакет — в очереди.' },
  { key: 'changed',   short: 'Изменена',      text: 'Извещение об изменении переводит принятую версию в «Изменена», создаётся новая версия.' }
];

const MAPPING = [
  ['Изделие. Обозначение', 'Номенклатура. Артикул', 'Без изменений; ключ сопоставления'],
  ['Изделие. Наименование', 'Номенклатура. Наименование', 'Без изменений; сокращается по регламенту'],
  ['Изделие. Единица измерения', 'Номенклатура. Единица измерения', 'По справочнику единиц'],
  ['Версия изделия. Номер', 'Номенклатура. Ревизия', 'Строкой; контроль актуальности'],
  ['Позиция состава. Компонент', 'Спецификация. Номенклатура', 'По артикулу; иначе заявка'],
  ['Позиция состава. Количество', 'Спецификация. Количество', 'С точностью единицы'],
  ['Позиция состава. Единица измерения', 'Спецификация. Единица измерения', 'По справочнику; иначе ошибка'],
  ['Технологический процесс. Номер', 'Маршрутная карта. Номер', 'Без изменений'],
  ['Операция. Код и трудоёмкость', 'Маршрутная карта. Операция и норма', 'По коду операции'],
  ['Материал. Марка и стандарт', 'Номенклатура. Наименование и сорт', '«Марка + стандарт»'],
  ['Извещение об изменении. Номер', 'Извещение. Номер', 'Без изменений; влияет на статус версии']
];

const MASTERS = [
  ['Электронная структура изделия', 'PLM', 'ERP', 'Структура формируется конструктором и утверждается в PLM'],
  ['Технологический процесс', 'PLM', 'ERP', 'Разрабатывается технологом в среде PLM'],
  ['Номенклатура изделия собственного производства', 'PLM', 'ERP', 'Создаётся одновременно с изделием'],
  ['Номенклатура покупных материалов и комплектующих', 'PLM (справочная часть)', 'ERP (закупочная часть)', 'Характеристики — в PLM, цены и поставщики — в ERP'],
  ['Единицы измерения', 'PLM', 'ERP', 'Единый справочник, изменения редки'],
  ['Цены, поставщики, складские остатки', 'ERP', '—', 'Не используются в конструкторской подготовке'],
  ['Извещение об изменении', 'PLM', 'ERP', 'Инициируется и утверждается в PLM']
];

const RACI = [
  ['Разработка и утверждение структуры изделия', 'R, A', 'C', 'I', 'I'],
  ['Разработка техпроцесса', 'C', 'R, A', 'I', 'I'],
  ['Формирование пакета обмена', 'I', 'I', 'I', 'R, A'],
  ['Передача пакета в ERP', 'I', 'I', 'I', 'R, A'],
  ['Обработка ошибки передачи', 'C', 'C', 'I', 'R, A'],
  ['Проверка спецификации в ERP', 'I', 'C', 'R, A', 'C'],
  ['Корректировка справочника НСИ', 'C', 'R, A', 'C', 'C']
];

/* ---------------- Начальные данные ---------------- */
function makeSeed() {
  const products = [
    {
      id: 'rc100',
      code: 'РЦ-100',
      name: 'Редуктор цилиндрический одноступенчатый',
      kind: 'Сборка',
      unit: 'шт',
      master: 'PLM',
      status: 'accepted',
      version: '3.2',
      author: 'Ковалёв А. И.',
      approvedAt: '20.11.2026',
      updatedAt: '25.11.2026 14:32',
      erpSpec: '00-000142',
      versions: [
        { num: '3.2', status: 'accepted', date: '20.11.2026', author: 'Ковалёв А. И.', note: 'Уточнена посадка подшипников' },
        { num: '3.1', status: 'changed', date: '12.11.2026', author: 'Ковалёв А. И.', note: 'Изменён материал корпуса' },
        { num: '3.0', status: 'changed', date: '28.10.2026', author: 'Ковалёв А. И.', note: 'Первая утверждённая версия' }
      ],
      bom: [
        { pos: 1, code: 'КР-01', name: 'Корпус редуктора', qty: 1, unit: 'шт', kind: 'Сборка' },
        { pos: 2, code: 'ВШ-04', name: 'Вал-шестерня', qty: 2, unit: 'шт', kind: 'Деталь' },
        { pos: 3, code: 'ОП-07', name: 'Опора подшипниковая', qty: 4, unit: 'шт', kind: 'Деталь' },
        { pos: 4, code: 'ПОДШ-206', name: 'Подшипник 206 ГОСТ 8338-75', qty: 4, unit: 'шт', kind: 'Комплектующее' },
        { pos: 5, code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', qty: 12.5, unit: 'кг', kind: 'Материал' },
        { pos: 6, code: 'МАТ-И40А', name: 'Масло индустриальное И-40А', qty: 2, unit: 'л', kind: 'Материал' }
      ],
      docs: [
        { name: 'Сборочный чертёж РЦ-100', kind: 'Чертёж', version: '3.2', date: '20.11.2026' },
        { name: 'Спецификация РЦ-100', kind: 'Спецификация', version: '3.2', date: '20.11.2026' },
        { name: 'Маршрутная карта РЦ-100', kind: 'Техпроцесс', version: '3.2', date: '22.11.2026' }
      ]
    },
    {
      id: 'kr01',
      code: 'КР-01',
      name: 'Корпус редуктора',
      kind: 'Деталь',
      unit: 'шт',
      master: 'PLM',
      status: 'approved',
      version: '2.0',
      author: 'Ковалёв А. И.',
      approvedAt: '25.11.2026',
      updatedAt: '25.11.2026 16:05',
      erpSpec: null,
      versions: [
        { num: '2.0', status: 'approved', date: '25.11.2026', author: 'Ковалёв А. И.', note: 'Увеличена толщина стенки' },
        { num: '1.2', status: 'changed', date: '18.11.2026', author: 'Ковалёв А. И.', note: 'Технологические бобышки' }
      ],
      bom: [
        { pos: 1, code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', qty: 8.4, unit: 'кг', kind: 'Материал' },
        { pos: 2, code: 'МАТ-ЧУГ-20', name: 'Чугун СЧ20 ГОСТ 1412-85', qty: 6.2, unit: 'кг', kind: 'Материал' }
      ],
      docs: [
        { name: 'Чертёж КР-01', kind: 'Чертёж', version: '2.0', date: '25.11.2026' },
        { name: 'Техпроцесс КР-01', kind: 'Техпроцесс', version: '2.0', date: '25.11.2026' }
      ]
    },
    {
      id: 'vsh04',
      code: 'ВШ-04',
      name: 'Вал-шестерня',
      kind: 'Деталь',
      unit: 'шт',
      master: 'PLM',
      status: 'approve',
      version: '1.4',
      author: 'Лазарева Н. С.',
      approvedAt: null,
      updatedAt: '26.11.2026 09:12',
      erpSpec: null,
      versions: [
        { num: '1.4', status: 'approve', date: '—', author: 'Лазарева Н. С.', note: 'Изменён модуль зацепления' },
        { num: '1.3', status: 'changed', date: '10.11.2026', author: 'Лазарева Н. С.', note: 'Принята ERP' }
      ],
      bom: [
        { pos: 1, code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', qty: 2.6, unit: 'кг', kind: 'Материал' }
      ],
      docs: [
        { name: 'Чертёж ВШ-04', kind: 'Чертёж', version: '1.4', date: '26.11.2026' }
      ]
    },
    {
      id: 'op07',
      code: 'ОП-07',
      name: 'Опора подшипниковая',
      kind: 'Деталь',
      unit: 'шт',
      master: 'PLM',
      status: 'failed',
      version: '1.1',
      author: 'Лазарева Н. С.',
      approvedAt: '24.11.2026',
      updatedAt: '25.11.2026 11:40',
      erpSpec: null,
      versions: [
        { num: '1.1', status: 'failed', date: '24.11.2026', author: 'Лазарева Н. С.', note: 'Ошибка единицы измерения' },
        { num: '1.0', status: 'changed', date: '15.11.2026', author: 'Лазарева Н. С.', note: 'Принята ERP' }
      ],
      bom: [
        { pos: 1, code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', qty: 1.8, unit: 'кг', kind: 'Материал' }
      ],
      docs: [
        { name: 'Чертёж ОП-07', kind: 'Чертёж', version: '1.1', date: '24.11.2026' }
      ]
    },
    {
      id: 'kr02',
      code: 'КР-02',
      name: 'Кронштейн крепёжный',
      kind: 'Деталь',
      unit: 'шт',
      master: 'PLM',
      status: 'draft',
      version: '1.0',
      author: 'Ковалёв А. И.',
      approvedAt: null,
      updatedAt: '26.11.2026 10:25',
      erpSpec: null,
      versions: [
        { num: '1.0', status: 'draft', date: '—', author: 'Ковалёв А. И.', note: 'Новая разработка' }
      ],
      bom: [
        { pos: 1, code: 'МАТ-Ст3', name: 'Сталь 3 СП ГОСТ 535-2005', qty: 1.2, unit: 'кг', kind: 'Материал' }
      ],
      docs: [
        { name: 'Чертёж КР-02', kind: 'Чертёж', version: '1.0', date: '26.11.2026' }
      ]
    },
    {
      id: 'rc120',
      code: 'РЦ-120',
      name: 'Редуктор конический',
      kind: 'Сборка',
      unit: 'шт',
      master: 'PLM',
      status: 'changed',
      version: '2.1',
      author: 'Ковалёв А. И.',
      approvedAt: '10.11.2026',
      updatedAt: '24.11.2026 15:18',
      erpSpec: '00-000127',
      versions: [
        { num: '2.1', status: 'changed', date: '10.11.2026', author: 'Ковалёв А. И.', note: 'Изменение по извещению ИЗМ-118' },
        { num: '2.0', status: 'changed', date: '02.11.2026', author: 'Ковалёв А. И.', note: 'Принята ERP' }
      ],
      bom: [
        { pos: 1, code: 'КР-05', name: 'Корпус конического редуктора', qty: 1, unit: 'шт', kind: 'Сборка' },
        { pos: 2, code: 'ВШ-11', name: 'Вал-шестерня коническая', qty: 1, unit: 'шт', kind: 'Деталь' },
        { pos: 3, code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', qty: 9.7, unit: 'кг', kind: 'Материал' }
      ],
      docs: [
        { name: 'Сборочный чертёж РЦ-120', kind: 'Чертёж', version: '2.1', date: '10.11.2026' }
      ]
    }
  ];

  const packages = [
    {
      id: 'PKG-2026-0144', productId: 'kr01', productCode: 'КР-01', version: '2.0',
      status: 'queued', attempts: 0, createdAt: '25.11.2026 16:05', initiator: 'Администратор интеграции',
      progress: 0, error: '', erpSpec: '', note: 'Ожидает ближайшего цикла расписания (каждые 15 минут)'
    },
    {
      id: 'PKG-2026-0143', productId: 'op07', productCode: 'ОП-07', version: '1.1',
      status: 'error', attempts: 3, createdAt: '24.11.2026 11:40', initiator: 'Администратор интеграции',
      progress: 2, error: 'Единица измерения «кг» отсутствует в справочнике ERP (позиция 1).', erpSpec: '',
      errorType: 'unit', injectError: false, note: 'Пакет не применён: в ERP не загружена ни одна позиция'
    },
    {
      id: 'PKG-2026-0142', productId: 'rc100', productCode: 'РЦ-100', version: '3.2',
      status: 'accepted', attempts: 1, createdAt: '20.11.2026 14:32', initiator: 'Ковалёв А. И.',
      progress: 4, error: '', erpSpec: '00-000142', note: 'Спецификация создана в 1С:ERP'
    },
    {
      id: 'PKG-2026-0140', productId: 'rc120', productCode: 'РЦ-120', version: '2.0',
      status: 'accepted', attempts: 1, createdAt: '02.11.2026 10:11', initiator: 'Ковалёв А. И.',
      progress: 4, error: '', erpSpec: '00-000127', note: 'Спецификация создана в 1С:ERP'
    },
    {
      id: 'PKG-2026-0139', productId: 'vsh04', productCode: 'ВШ-04', version: '1.3',
      status: 'accepted', attempts: 1, createdAt: '10.11.2026 09:05', initiator: 'Лазарева Н. С.',
      progress: 4, error: '', erpSpec: '00-000133', note: 'Спецификация создана в 1С:ERP'
    }
  ];

  const journal = [
    { ts: '26.11.2026 10:25', level: 'info', source: 'PLM', text: 'Создана версия 1.0 изделия КР-02 (черновик)', pkg: '' },
    { ts: '26.11.2026 09:12', level: 'info', source: 'PLM', text: 'Версия 1.4 изделия ВШ-04 отправлена на согласование', pkg: '' },
    { ts: '25.11.2026 16:05', level: 'info', source: 'Интеграция', text: 'Пакет PKG-2026-0144 сформирован по событию «Утверждена» (КР-01, v2.0)', pkg: 'PKG-2026-0144' },
    { ts: '25.11.2026 16:05', level: 'success', source: 'PLM', text: 'Версия 2.0 изделия КР-01 утверждена', pkg: '' },
    { ts: '25.11.2026 11:42', level: 'error', source: 'ERP', text: 'Отказ: единица измерения «кг» отсутствует в справочнике ERP (ОП-07, v1.1)', pkg: 'PKG-2026-0143' },
    { ts: '25.11.2026 11:40', level: 'warn', source: 'Интеграция', text: 'Пакет PKG-2026-0143 поставлен в очередь на повторную передачу', pkg: 'PKG-2026-0143' },
    { ts: '25.11.2026 11:40', level: 'info', source: 'Интеграция', text: 'Начата передача пакета PKG-2026-0143 (ОП-07, v1.1)', pkg: 'PKG-2026-0143' },
    { ts: '24.11.2026 17:30', level: 'success', source: 'Интеграция', text: 'Пакет PKG-2026-0142 принят ERP, спецификация 00-000142', pkg: 'PKG-2026-0142' },
    { ts: '24.11.2026 17:29', level: 'info', source: 'ERP', text: 'Создана спецификация 00-000142 для РЦ-100, ревизия 3.2', pkg: 'PKG-2026-0142' },
    { ts: '24.11.2026 17:28', level: 'info', source: 'Интеграция', text: 'Проверка пакета PKG-2026-0142 пройдена: 6 позиций, 3 документа', pkg: 'PKG-2026-0142' },
    { ts: '20.11.2026 14:32', level: 'success', source: 'PLM', text: 'Версия 3.2 изделия РЦ-100 утверждена', pkg: '' },
    { ts: '20.11.2026 14:32', level: 'info', source: 'Интеграция', text: 'Пакет PKG-2026-0142 сформирован по событию «Утверждена»', pkg: 'PKG-2026-0142' }
  ];

  const nsi = [
    { code: 'МАТ-40Х', name: 'Сталь 40Х ГОСТ 4543-2016', kind: 'Материал', unit: 'кг', master: 'PLM + ERP', status: 'Синхронизировано', updated: '25.11.2026' },
    { code: 'ПОДШ-206', name: 'Подшипник 206 ГОСТ 8338-75', kind: 'Комплектующее', unit: 'шт', master: 'PLM + ERP', status: 'Синхронизировано', updated: '24.11.2026' },
    { code: 'МАТ-ЧУГ-20', name: 'Чугун СЧ20 ГОСТ 1412-85', kind: 'Материал', unit: 'кг', master: 'PLM + ERP', status: 'Ожидает синхронизации', updated: '25.11.2026' },
    { code: 'МАТ-И40А', name: 'Масло индустриальное И-40А', kind: 'Материал', unit: 'л', master: 'PLM + ERP', status: 'Синхронизировано', updated: '20.11.2026' },
    { code: 'МАТ-Ст3', name: 'Сталь 3 СП ГОСТ 535-2005', kind: 'Материал', unit: 'кг', master: 'PLM + ERP', status: 'Синхронизировано', updated: '26.11.2026' },
    { code: 'МАТ-БР-05', name: 'Бронза БрА9Ж3Л ГОСТ 18175-78', kind: 'Материал', unit: 'кг', master: 'PLM', status: 'Заявка на создание в ERP', updated: '26.11.2026' },
    { code: 'ЕД-КГ', name: 'Килограмм', kind: 'Ед. изм.', unit: 'кг', master: 'PLM', status: 'Синхронизировано', updated: '01.09.2026' },
    { code: 'ЕД-ШТ', name: 'Штука', kind: 'Ед. изм.', unit: 'шт', master: 'PLM', status: 'Синхронизировано', updated: '01.09.2026' },
    { code: 'КР-01', name: 'Корпус редуктора', kind: 'Изделие', unit: 'шт', master: 'PLM', status: 'Синхронизировано', updated: '25.11.2026' },
    { code: 'ВШ-04', name: 'Вал-шестерня', kind: 'Изделие', unit: 'шт', master: 'PLM', status: 'Ожидает синхронизации', updated: '26.11.2026' }
  ];

  return {
    erp: true,
    simulateError: false,
    search: '',
    productStatus: 'all',
    pkgFilter: 'all',
    nsiKind: 'all',
    logLevel: 'all',
    tab: 'overview',
    mappingTab: 'mapping',
    modal: null,
    busy: {},
    scenario: {},
    products,
    packages,
    journal,
    nsi
  };
}

let state = makeSeed();

/* ---------------- Доступ к данным ---------------- */
const getProduct = (id) => state.products.find((p) => p.id === id);
const getPackage = (id) => state.packages.find((p) => p.id === id);
const productPackages = (id) => state.packages.filter((p) => p.productId === id);

function log(level, source, text, pkg = '') {
  state.journal.unshift({ ts: nowStamp(), level, source, text, pkg });
  if (state.journal.length > 250) state.journal.pop();
}

/* ---------------- Иконки ---------------- */
function icon(name, cls = '') {
  const paths = {
    plus: '<path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"/>',
    arrow: '<path d="M13 5l7 7-7 7v-4H4v-6h9z"/>',
    refresh: '<path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-4.6 7H5.3A7 7 0 1 0 12 5z"/>',
    play: '<path d="M8 5l11 7-11 7V5z"/>',
    eye: '<path d="M12 5c5 0 9 4 9 7s-4 7-9 7-9-4-9-7 4-7 9-7zm0 2c-3.6 0-6.6 2.6-7.8 5C5.4 14.4 8.4 17 12 17s6.6-2.6 7.8-5C18.6 9.6 15.6 7 12 7zm0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/>',
    check: '<path d="M9 16.2l-3.5-3.5L4 14.2 9 19l11-11-1.5-1.5z"/>',
    alert: '<path d="M12 2L1 21h22L12 2zm0 5l7.5 12h-15L12 7zm-1 4v4h2v-4h-2zm0 5v2h2v-2h-2z"/>',
    clock: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 3v6l5 3 1-1.7-4-2.3V7h-2z"/>',
    box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 2.3L6.3 8.5 12 11.7l5.7-3.2L12 5.3z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3.4 11.7L12 16.4l8.6-4.7 1.9 1.4L12 19.6 1.5 13.1l1.9-1.4z"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zm12.7-12.7l2.6-2.6a1 1 0 0 0 0-1.4l-1.6-1.6a1 1 0 0 0-1.4 0l-2.6 2.6 3 3z"/>',
    db: '<path d="M12 3c4.4 0 8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3V6c0-1.7 3.6-3 8-3z"/>',
    bus: '<path d="M4 5h16v3H4V5zm0 5h16v3H4v-3zm0 5h16v4H4v-4z"/>',
    table: '<path d="M4 4h16v16H4V4zm2 2v3h12V6H6zm0 5v2h5v-2H6zm7 0v2h5v-2h-5zm-7 4v3h5v-3H6zm7 0v3h5v-3h-5z"/>'
  };
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ''}</svg>`;
}

/* ---------------- Общие компоненты ---------------- */
const statusBadge = (key) => `<span class="badge ${STATUS[key] ? STATUS[key].cls : ''}"><span class="dot"></span>${esc(STATUS[key] ? STATUS[key].label : key)}</span>`;
const pkgBadge = (key) => `<span class="badge ${PKG[key] ? PKG[key].cls : ''}"><span class="dot"></span>${esc(PKG[key] ? PKG[key].label : key)}</span>`;
const typeTag = (kind) => `<span class="tag ${TYPE_CLS[kind] || ''}">${esc(kind)}</span>`;

function pageHead(title, sub, actions = '', crumbs = '') {
  return `
    <div class="page-head">
      <div>
        ${crumbs ? `<div class="hint mb-8">${crumbs}</div>` : ''}
        <h1>${title}</h1>
        ${sub ? `<div class="sub">${sub}</div>` : ''}
      </div>
      ${actions ? `<div class="actions">${actions}</div>` : ''}
    </div>`;
}

function emptyBlock(text) {
  return `<div class="empty"><div class="big">∅</div><div>${text}</div></div>`;
}

/* ---------------- Дашборд ---------------- */
function dashboardView() {
  const totalVersions = state.products.reduce((n, p) => n + p.versions.length, 0);
  const queued = state.packages.filter((p) => p.status === 'queued').length;
  const errors = state.packages.filter((p) => p.status === 'error').length;
  const accepted = state.packages.filter((p) => p.status === 'accepted').length;
  const inWork = state.products.filter((p) => !['accepted', 'changed'].includes(p.status)).length;
  const acceptedProducts = state.products.filter((p) => p.status === 'accepted').length;

  const counts = {};
  state.products.forEach((p) => { counts[p.status] = (counts[p.status] || 0) + 1; });
  const max = Math.max(1, ...Object.values(counts));

  const bars = Object.keys(STATUS).filter((k) => counts[k]).map((k) => {
    const c = counts[k];
    return `<div class="bar-row">
      <span>${esc(STATUS[k].label)}</span>
      <span class="bar"><span style="width:${Math.round(c / max * 100)}%;background:${statusColor(k)}"></span></span>
      <span class="n">${c}</span>
    </div>`;
  }).join('');

  const recent = state.journal.slice(0, 6).map((e) => `
    <tr>
      <td class="nowrap muted">${esc(e.ts.slice(0, 10))}</td>
      <td>${logBadge(e.level)}</td>
      <td>${esc(e.source)}</td>
      <td>${esc(e.text)}</td>
    </tr>`).join('');

  return `
    ${pageHead(
      'Монитор интеграции',
      'IPS PLM ↔ 1С:ERP · условное мелкосерийное машиностроительное предприятие',
      `<a class="btn" href="#/scenarios">${icon('play')} Демо-сценарии</a>
       <a class="btn primary" href="#/integration">${icon('bus')} Очередь обмена</a>`
    )}

    <div class="grid cols-4">
      <div class="card kpi">
        <span class="label">Изделий в контуре</span>
        <span class="value">${state.products.length}</span>
        <span class="delta">${inWork} в работе · ${acceptedProducts} принято ERP</span>
        <span class="kpi-ico">${icon('box')}</span>
      </div>
      <div class="card kpi">
        <span class="label">Версий изделий</span>
        <span class="value">${totalVersions}</span>
        <span class="delta">с учётом истории ревизий</span>
        <span class="kpi-ico">${icon('layers')}</span>
      </div>
      <div class="card kpi accent-green">
        <span class="label">Успешных передач</span>
        <span class="value">${123 + accepted}</span>
        <span class="delta">подтверждено 1С:ERP</span>
        <span class="kpi-ico">${icon('check')}</span>
      </div>
      <div class="card kpi ${errors ? 'accent-red' : 'accent-amber'}">
        <span class="label">Требуют внимания</span>
        <span class="value">${queued + errors}</span>
        <span class="delta">${queued} в очереди · ${errors} с ошибкой</span>
        <span class="kpi-ico">${icon(errors ? 'alert' : 'clock')}</span>
      </div>
    </div>

    <div class="split mt-16">
      <div class="card">
        <div class="card-head">
          <h3>Статусы версий изделий</h3>
          <div class="right"><a class="link" href="#/products">Все изделия</a></div>
        </div>
        <div class="card-body">
          <div class="bars">${bars || '<div class="hint">Нет данных</div>'}</div>
          <div class="divider"></div>
          <div class="hint">Передача в ERP возможна только из состояния «Утверждена», планирование использует только «Принята ERP».</div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Состояние систем</h3></div>
        <div class="card-body">
          <div class="flex" style="justify-content:space-between;margin-bottom:12px">
            <div class="flex"><span class="badge st-accepted"><span class="dot"></span>Online</span><strong>IPS PLM</strong></div>
            <span class="hint">источник ЭСИ</span>
          </div>
          <div class="flex" style="justify-content:space-between;margin-bottom:12px">
            <div class="flex">
              <span class="badge ${state.erp ? 'st-accepted' : 'st-failed'}"><span class="dot"></span>${state.erp ? 'Online' : 'Offline'}</span>
              <strong>1С:ERP</strong>
            </div>
            <button class="btn small" data-action="toggle-erp">${state.erp ? 'Отключить' : 'Включить'}</button>
          </div>
          <div class="flex" style="justify-content:space-between;margin-bottom:12px">
            <div class="flex"><span class="badge st-accepted"><span class="dot"></span>Online</span><strong>Сервис интеграции</strong></div>
            <span class="hint">API · расписание 15 мин</span>
          </div>
          <div class="divider"></div>
          <div class="checklist">
            <div class="check"><span class="ico">✓</span><span>Расписание: каждые 15 минут, ручной режим доступен администратору</span></div>
            <div class="check"><span class="ico">✓</span><span>Политика «пакет целиком»: частичная загрузка в ERP запрещена</span></div>
            <div class="check ${state.erp ? '' : 'bad'}"><span class="ico">${state.erp ? '✓' : '!'}</span><span>${state.erp ? 'Канал PLM → ERP доступен' : 'ERP недоступна: пакеты остаются в очереди'}</span></div>
          </div>
        </div>
      </div>
    </div>

    <div class="split mt-16">
      <div class="card">
        <div class="card-head">
          <h3>Последние события</h3>
          <div class="right"><a class="link" href="#/journal">Журнал обмена</a></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Дата</th><th>Уровень</th><th>Источник</th><th>Событие</th></tr></thead>
            <tbody>${recent}</tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Быстрый старт</h3></div>
        <div class="card-body">
          <div class="hint mb-16">Прототип воспроизводит сценарии из главы 3 курсовой работы. Начните с любого действия:</div>
          <div class="flex" style="flex-direction:column;align-items:stretch;gap:8px">
            <a class="btn" href="#/product/kr01">${icon('check')} КР-01: передать в ERP</a>
            <a class="btn" href="#/product/op07">${icon('alert')} Разобрать ошибку ОП-07</a>
            <button class="btn" data-action="toggle-erp">${icon('refresh')} ${state.erp ? 'Смоделировать недоступность ERP' : 'Вернуть ERP в строй'}</button>
            <a class="btn" href="#/scenarios">${icon('play')} Все демо-сценарии</a>
          </div>
          <div class="divider"></div>
          <div class="hint">Подсказка: действия пишут события в журнал и меняют статусы — как в реальной интеграции.</div>
        </div>
      </div>
    </div>`;
}

function statusColor(key) {
  return {
    draft: '#8b96a9', check: '#d69e2e', approve: '#2f6fed', approved: '#6b46c1',
    sent: '#0891b2', accepted: '#12805c', failed: '#c0392b', changed: '#c2570f'
  }[key] || '#8b96a9';
}

function logBadge(level) {
  const map = { info: 'pkg-check', success: 'pkg-accepted', warn: 'pkg-queued', error: 'pkg-error' };
  const label = { info: 'Инфо', success: 'Успех', warn: 'Внимание', error: 'Ошибка' };
  return `<span class="badge ${map[level] || ''}"><span class="dot"></span>${label[level] || level}</span>`;
}

/* ---------------- Изделия ---------------- */
function filteredProducts() {
  const q = state.search.trim().toLowerCase();
  return state.products.filter((p) => {
    if (state.productStatus !== 'all' && p.status !== state.productStatus) return false;
    if (!q) return true;
    return (p.code + ' ' + p.name).toLowerCase().includes(q);
  });
}

function productsTableRows() {
  const rows = filteredProducts();
  if (!rows.length) {
    return `<tr><td colspan="7">${emptyBlock('Ничего не найдено. Измените запрос или фильтр.')}</td></tr>`;
  }
  return rows.map((p) => `
    <tr class="clickable" data-action="open-product" data-id="${p.id}">
      <td class="nowrap"><span class="cell-main mono">${esc(p.code)}</span></td>
      <td>
        <div class="cell-main">${esc(p.name)}</div>
        <div class="cell-sub">${esc(p.kind)} · автор: ${esc(p.author)}</div>
      </td>
      <td class="nowrap">v${esc(p.version)}</td>
      <td>${statusBadge(p.status)}</td>
      <td class="nowrap muted">${esc(p.updatedAt)}</td>
      <td class="nowrap mono ${p.erpSpec ? '' : 'muted'}">${esc(p.erpSpec || '—')}</td>
      <td class="row-actions"><button class="btn small" data-action="open-product" data-id="${p.id}">Открыть</button></td>
    </tr>`).join('');
}

function productsView() {
  const rows = filteredProducts();
  const options = [['all', 'Все статусы'], ...Object.keys(STATUS).map((k) => [k, STATUS[k].label])]
    .map(([v, l]) => `<option value="${v}" ${state.productStatus === v ? 'selected' : ''}>${esc(l)}</option>`).join('');

  return `
    ${pageHead('Изделия и версии', 'Электронная структура изделий, статусы версий и связь с ERP',
      `<button class="btn" data-action="sync-plm">${icon('refresh')} Обновить из PLM</button>
       <a class="btn primary" href="#/product/rc100">${icon('box')} Открыть РЦ-100</a>`)}

    <div class="filters">
      <input class="input search" type="search" placeholder="Поиск по обозначению или наименованию…" value="${esc(state.search)}" data-role="product-search">
      <select class="select" data-role="status-filter">${options}</select>
      <span class="hint" id="products-count">Найдено: ${rows.length} из ${state.products.length}</span>
      <div class="right">
        <a class="btn" href="#/nsi">${icon('db')} НСИ</a>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Обозначение</th><th>Наименование</th><th>Версия</th><th>Статус</th>
              <th>Обновлено</th><th>Спецификация ERP</th><th></th>
            </tr>
          </thead>
          <tbody id="products-body">${productsTableRows()}</tbody>
        </table>
      </div>
    </div>

    <div class="hint mt-12">Клик по строке открывает карточку изделия: состав, документы, версии и пакеты обмена.</div>`;
}

/* ---------------- Карточка изделия ---------------- */
function productView(id) {
  const p = getProduct(id);
  if (!p) return `${pageHead('Изделие не найдено', 'Проверьте ссылку')}<div class="card">${emptyBlock('Изделие не найдено')}</div>`;

  const pkgs = productPackages(p.id);
  const action = productAction(p);

  return `
    <div class="hint mb-8"><a href="#/products">Изделия</a> / ${esc(p.code)}</div>
    <div class="product-hero">
      <div>
        <span class="code">${esc(p.code)}</span>
        <h1>${esc(p.name)}</h1>
        <div class="meta">
          <span>Версия <strong>v${esc(p.version)}</strong></span>
          <span>${statusBadge(p.status)}</span>
          <span>Тип: ${esc(p.kind)}</span>
          <span>Ед. изм.: ${esc(p.unit)}</span>
          <span>Мастер-система: ${esc(p.master)}</span>
        </div>
      </div>
      <div class="actions">${action}</div>
    </div>

    <div class="tabs" role="tablist">
      ${tabBtn('overview', 'Обзор', p.id)}
      ${tabBtn('bom', 'Состав', p.id, p.bom.length)}
      ${tabBtn('docs', 'Документы', p.id, p.docs.length)}
      ${tabBtn('packages', 'Передачи', p.id, pkgs.length)}
    </div>

    <div id="tab-content">${productTabContent(p)}</div>`;
}

function tabBtn(key, label, pid, count) {
  return `<button type="button" role="tab" data-action="tab" data-tab="${key}" class="${state.tab === key ? 'active' : ''}">
    ${esc(label)}${count != null ? `<span class="count">${count}</span>` : ''}
  </button>`;
}

function productAction(p) {
  const base = `<a class="btn" href="#/integration">${icon('bus')} Очередь</a>`;
  switch (p.status) {
    case 'draft':
      return `${base}<button class="btn primary" data-action="advance" data-id="${p.id}">${icon('check')} Отправить на проверку</button>`;
    case 'check':
      return `${base}<button class="btn primary" data-action="advance" data-id="${p.id}">${icon('check')} Отправить на согласование</button>`;
    case 'approve':
      return `${base}<button class="btn primary" data-action="advance" data-id="${p.id}">${icon('check')} Утвердить версию</button>`;
    case 'approved':
      return `${base}<button class="btn primary" data-action="transfer-product" data-id="${p.id}">${icon('arrow')} Передать в ERP</button>`;
    case 'failed':
      return `${base}<button class="btn danger" data-action="open-pkg" data-id="${(productPackages(p.id).find((x) => x.status === 'error') || {}).id || ''}">${icon('alert')} Открыть ошибку</button>
        <button class="btn primary" data-action="retry-product" data-id="${p.id}">${icon('refresh')} Повторить передачу</button>`;
    case 'accepted':
      return `${base}<button class="btn" data-action="change-product" data-id="${p.id}">${icon('edit')} Инициировать изменение</button>`;
    case 'changed':
      return `${base}<button class="btn primary" data-action="advance" data-id="${p.id}">${icon('check')} Отправить новую версию</button>`;
    default:
      return base;
  }
}

function productTabContent(p) {
  switch (state.tab) {
    case 'bom': return bomTab(p);
    case 'docs': return docsTab(p);
    case 'packages': return packagesTab(p);
    default: return overviewTab(p);
  }
}

function overviewTab(p) {
  const versions = p.versions.map((v) => `
    <tr>
      <td class="mono">v${esc(v.num)}</td>
      <td>${statusBadge(v.status)}</td>
      <td class="nowrap muted">${esc(v.date)}</td>
      <td class="nowrap">${esc(v.author)}</td>
      <td class="muted">${esc(v.note)}</td>
    </tr>`).join('');

  const failed = p.status === 'failed';
  const checks = [
    ['Обязательные атрибуты заполнены', true],
    ['Единицы измерения есть в справочнике обеих систем', !failed],
    ['Циклические ссылки в составе отсутствуют', true],
    ['Бизнес-ключ уникален в ERP', true],
    ['Мастер-система определена (PLM)', true]
  ].map(([text, ok]) => `<div class="check ${ok ? '' : 'bad'}"><span class="ico">${ok ? '✓' : '!'}</span><span>${text}</span></div>`).join('');

  return `
    <div class="split">
      <div class="grid" style="gap:16px">
        <div class="card">
          <div class="card-head"><h3>Реквизиты изделия</h3><div class="right"><span class="tag">${esc(p.master)}</span></div></div>
          <div class="card-body">
            <div class="attrs">
              <div class="attr"><div class="k">Обозначение</div><div class="v mono">${esc(p.code)}</div></div>
              <div class="attr"><div class="k">Наименование</div><div class="v">${esc(p.name)}</div></div>
              <div class="attr"><div class="k">Тип объекта</div><div class="v">${esc(p.kind)}</div></div>
              <div class="attr"><div class="k">Единица измерения</div><div class="v">${esc(p.unit)}</div></div>
              <div class="attr"><div class="k">Текущая версия</div><div class="v">v${esc(p.version)}</div></div>
              <div class="attr"><div class="k">Статус</div><div class="v">${statusBadge(p.status)}</div></div>
              <div class="attr"><div class="k">Дата утверждения</div><div class="v">${esc(p.approvedAt || '—')}</div></div>
              <div class="attr"><div class="k">Автор</div><div class="v">${esc(p.author)}</div></div>
              <div class="attr"><div class="k">Спецификация ERP</div><div class="v mono">${esc(p.erpSpec || 'не создана')}</div></div>
              <div class="attr"><div class="k">Обновлено</div><div class="v">${esc(p.updatedAt)}</div></div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-head"><h3>История версий</h3><div class="right hint">${p.versions.length} записей</div></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Версия</th><th>Статус</th><th>Дата</th><th>Автор</th><th>Примечание</th></tr></thead>
              <tbody>${versions}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3>Проверки перед передачей</h3></div>
        <div class="card-body">
          <div class="checklist">${checks}</div>
          <div class="divider"></div>
          <div class="note-box">
            <strong>Принцип «пакет целиком»</strong><br>
            Если хотя бы одна проверка не пройдена, пакет не применяется в ERP, а в журнал записывается перечень ошибок с указанием позиции.
          </div>
          ${failed ? `<div class="err-box mt-12"><strong>Требуется действие</strong>Пакет отклонён ERP. Устраните ошибку НСИ и повторите передачу.</div>` : ''}
        </div>
      </div>
    </div>`;
}

function bomTab(p) {
  const rows = p.bom.map((b) => `
    <tr>
      <td class="num muted">${b.pos}</td>
      <td class="mono">${esc(b.code)}</td>
      <td>${esc(b.name)}</td>
      <td>${typeTag(b.kind)}</td>
      <td class="num">${esc(b.qty)}</td>
      <td class="nowrap">${esc(b.unit)}</td>
      <td class="nowrap"><span class="tag">${b.kind === 'Материал' || b.kind === 'Комплектующее' ? 'ERP (закупка)' : 'PLM'}</span></td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="card-head">
        <h3>Состав изделия ${esc(p.code)} · v${esc(p.version)}</h3>
        <div class="right"><span class="hint">${p.bom.length} позиций</span><span class="badge st-accepted"><span class="dot"></span>Циклы не найдены</span></div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th class="num">№</th><th>Обозначение</th><th>Наименование</th><th>Тип</th><th class="num">Кол-во</th><th>Ед.</th><th>Мастер-система</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="card-body">
        <div class="hint">Многоуровневый состав: сборка входит в изделие как позиция, её собственный состав хранится отдельно и раскрывается при необходимости.</div>
      </div>
    </div>`;
}

function docsTab(p) {
  const rows = p.docs.map((d) => `
    <tr>
      <td>${esc(d.name)}</td>
      <td><span class="tag">${esc(d.kind)}</span></td>
      <td class="mono">v${esc(d.version)}</td>
      <td class="nowrap muted">${esc(d.date)}</td>
      <td><span class="badge st-accepted"><span class="dot"></span>В составе пакета</span></td>
    </tr>`).join('');

  return `
    <div class="card">
      <div class="card-head"><h3>Документы версии</h3><div class="right hint">${p.docs.length} документа</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Документ</th><th>Тип</th><th>Версия</th><th>Дата</th><th>Статус</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}

function packagesTab(p) {
  const pkgs = productPackages(p.id);
  if (!pkgs.length) {
    return `<div class="card">${emptyBlock('По этому изделию ещё не было пакетов обмена. Утвердите версию, чтобы сформировать пакет.')}</div>`;
  }
  const rows = pkgs.map((k) => `
    <tr>
      <td class="mono">${esc(k.id)}</td>
      <td>v${esc(k.version)}</td>
      <td>${pkgBadge(k.status)}</td>
      <td class="num">${k.attempts}</td>
      <td class="nowrap muted">${esc(k.createdAt)}</td>
      <td class="mono">${esc(k.erpSpec || '—')}</td>
      <td class="row-actions"><button class="btn small" data-action="open-pkg" data-id="${k.id}">Открыть</button></td>
    </tr>`).join('');
  return `
    <div class="card">
      <div class="card-head"><h3>Пакеты обмена изделия</h3><div class="right"><a class="link" href="#/integration">Все пакеты</a></div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Пакет</th><th>Версия</th><th>Статус</th><th class="num">Попытки</th><th>Создан</th><th>Спецификация ERP</th><th></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>`;
}

/* ---------------- НСИ ---------------- */
function nsiView() {
  const kinds = ['all', 'Материал', 'Комплектующее', 'Изделие', 'Ед. изм.'];
  const items = state.nsi.filter((n) => state.nsiKind === 'all' || n.kind === state.nsiKind);
  const synced = state.nsi.filter((n) => n.status === 'Синхронизировано').length;
  const pending = state.nsi.filter((n) => n.status === 'Ожидает синхронизации').length;
  const requests = state.nsi.filter((n) => n.status.startsWith('Заявка')).length;

  const chips = kinds.map((k) => `
    <button class="btn small ${state.nsiKind === k ? 'primary' : ''}" data-action="nsi-filter" data-kind="${k}">
      ${k === 'all' ? 'Все' : esc(k)}
    </button>`).join('');

  const rows = items.map((n) => `
    <tr>
      <td class="mono">${esc(n.code)}</td>
      <td>${esc(n.name)}</td>
      <td>${typeTag(n.kind)}</td>
      <td class="nowrap">${esc(n.unit)}</td>
      <td class="nowrap"><span class="tag">${esc(n.master)}</span></td>
      <td>${n.status === 'Синхронизировано'
        ? '<span class="badge st-accepted"><span class="dot"></span>Синхронизировано</span>'
        : n.status.startsWith('Заявка')
          ? '<span class="badge st-check"><span class="dot"></span>Заявка</span>'
          : '<span class="badge pkg-queued"><span class="dot"></span>Ожидает синхронизации</span>'}</td>
      <td class="nowrap muted">${esc(n.updated)}</td>
    </tr>`).join('');

  return `
    ${pageHead('НСИ и материалы', 'Справочная часть ведётся в PLM, закупочная — в ERP',
      `<button class="btn" data-action="sync-nsi">${icon('refresh')} Синхронизировать с PLM</button>`)}

    <div class="grid cols-3 mb-16">
      <div class="card kpi accent-green"><span class="label">Синхронизировано</span><span class="value">${synced}</span><span class="delta">записей доступно обеим системам</span></div>
      <div class="card kpi accent-amber"><span class="label">Ожидает синхронизации</span><span class="value">${pending}</span><span class="delta">по расписанию</span></div>
      <div class="card kpi"><span class="label">Заявки на создание</span><span class="value">${requests}</span><span class="delta">правило «иначе заявка»</span></div>
    </div>

    <div class="card">
      <div class="card-head">
        <h3>Номенклатура</h3>
        <div class="right flex-wrap">${chips}</div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Код</th><th>Наименование</th><th>Тип</th><th>Ед.</th><th>Мастер-система</th><th>Статус</th><th>Обновлено</th></tr></thead>
          <tbody>${rows || `<tr><td colspan="7">${emptyBlock('Нет записей выбранного типа')}</td></tr>`}</tbody>
        </table>
      </div>
    </div>

    <div class="card mt-16">
      <div class="card-body">
        <div class="note-box">
          <strong>Разделение покупных материалов</strong><br>
          Справочные атрибуты (марка, стандарт, характеристики) ведутся в PLM; цены, поставщики и складские признаки — в ERP и обратно в PLM не передаются.
          Если артикул не найден в номенклатуре ERP, формируется заявка на создание позиции, после чего пакет собирается повторно.
        </div>
      </div>
    </div>`;
}

/* ---------------- Интеграция ---------------- */
function integrationView() {
  const filter = state.pkgFilter;
  const list = state.packages.filter((p) => filter === 'all' || p.status === filter);
  const queued = state.packages.filter((p) => p.status === 'queued').length;

  const filters = [['all', 'Все'], ['queued', 'В очереди'], ['error', 'Ошибки'], ['accepted', 'Принятые']]
    .map(([k, l]) => `<button class="btn small ${filter === k ? 'primary' : ''}" data-action="pkg-filter" data-kind="${k}">${l}</button>`).join('');

  const rows = list.map((k) => `
    <tr class="clickable" data-action="open-pkg" data-id="${k.id}">
      <td class="mono">${esc(k.id)}</td>
      <td><span class="cell-main mono">${esc(k.productCode)}</span><div class="cell-sub">v${esc(k.version)}</div></td>
      <td>${pkgBadge(k.status)}</td>
      <td class="num">${k.attempts}</td>
      <td class="nowrap muted">${esc(k.createdAt)}</td>
      <td class="mono">${esc(k.erpSpec || '—')}</td>
      <td class="row-actions">
        ${k.status === 'queued' ? `<button class="btn small primary" data-action="transmit" data-id="${k.id}">Передать</button>` : ''}
        ${k.status === 'error' ? `<button class="btn small danger" data-action="retry" data-id="${k.id}">Повторить</button>` : ''}
        ${['accepted', 'check', 'sending'].includes(k.status) ? `<button class="btn small" data-action="open-pkg" data-id="${k.id}">Открыть</button>` : ''}
      </td>
    </tr>`).join('');

  return `
    ${pageHead('Очередь и монитор обмена', 'Пакеты формируются по событию «Утверждена» и передаются по API',
      `${state.erp
        ? `<button class="btn danger" data-action="toggle-erp">${icon('alert')} Смоделировать недоступность ERP</button>`
        : `<button class="btn success" data-action="toggle-erp">${icon('check')} Включить ERP</button>`}
       <button class="btn primary" data-action="transmit-queue" ${queued && state.erp ? '' : 'disabled'}>${icon('arrow')} Передать очередь (${queued})</button>`)}

    ${state.erp ? '' : `<div class="notice mb-16"><span class="i">⚠</span><div><strong>ERP недоступна.</strong> Новые пакеты остаются в очереди и будут переданы после восстановления канала — повтор по расписанию или вручную.</div></div>`}

    <div class="filters">
      ${filters}
      <div class="right">
        <span class="hint">Расписание: каждые 15 минут · ручной режим доступен</span>
      </div>
    </div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Пакет</th><th>Объект</th><th>Статус</th><th class="num">Попытки</th><th>Создан</th><th>Спецификация ERP</th><th></th></tr></thead>
          <tbody>${rows || `<tr><td colspan="7">${emptyBlock('Пакетов с таким статусом нет')}</td></tr>`}</tbody>
        </table>
      </div>
    </div>

    <div class="grid cols-2 mt-16">
      <div class="card"><div class="card-body">
        <div class="checklist">
          <div class="check"><span class="ico">✓</span><span>Событийность: обмен инициирует изменение статуса, а не сотрудник</span></div>
          <div class="check"><span class="ico">✓</span><span>Проверка до передачи: атрибуты, единицы измерения, циклы в составе</span></div>
          <div class="check"><span class="ico">✓</span><span>Сохранение связи идентификаторов PLM ↔ ERP и журнала на 3 года</span></div>
        </div>
      </div></div>
      <div class="card"><div class="card-body">
        <div class="checklist">
          <div class="check"><span class="ico">✓</span><span>Устойчивость к недоступности ERP: очередь и повторная передача</span></div>
          <div class="check"><span class="ico">✓</span><span>Идемпотентность: повтор не создаёт дублирующих записей</span></div>
          <div class="check"><span class="ico">✓</span><span>Уведомление ответственного при ошибке</span></div>
        </div>
      </div></div>
    </div>`;
}

/* ---------------- Правила и роли ---------------- */
function mappingView() {
  const tabs = [
    ['mapping', 'Маппинг атрибутов'],
    ['masters', 'Мастер-системы'],
    ['raci', 'RACI'],
    ['life', 'Жизненный цикл']
  ].map(([k, l]) => `<button type="button" data-action="mapping-tab" data-tab="${k}" class="${state.mappingTab === k ? 'active' : ''}">${l}</button>`).join('');

  let body = '';
  if (state.mappingTab === 'masters') {
    body = tableFrom(MASTERS, ['Объект данных', 'Мастер-система', 'Система-получатель', 'Обоснование']);
  } else if (state.mappingTab === 'raci') {
    body = `<div class="card">
      <div class="card-head"><h3>Матрица ответственности</h3><div class="right hint">R — исполнитель · A — ответственный · C — консультант · I — информируемый</div></div>
      ${tableFrom(RACI, ['Этап процесса', 'Конструктор', 'Технолог', 'Снабжение', 'Администратор интеграции'])}
    </div>`;
  } else if (state.mappingTab === 'life') {
    body = `
      <div class="card"><div class="card-body">
        <div class="life">
          ${LIFECYCLE.map((s, i) => `<div class="life-step ${STATUS[s.key].cls}">
            <div class="n">${String(i + 1).padStart(2, '0')}</div>
            <strong>${esc(s.short)}</strong>
            <p>${esc(s.text)}</p>
          </div>`).join('')}
        </div>
        <div class="divider"></div>
        <div class="note-box">
          Передача в ERP возможна только из состояния «Утверждена», использование в планировании — только из «Принята ERP».
          Изменение принятой версии переводит её в «Изменена»; предыдущая ревизия сохраняется и помечается недействующей.
        </div>
      </div></div>`;
  } else {
    body = `<div class="card">
      <div class="card-head"><h3>Правила преобразования атрибутов</h3><div class="right hint">Таблица 3.1 курсовой работы</div></div>
      ${tableFrom(MAPPING, ['Объект и атрибут PLM', 'Объект и атрибут ERP', 'Правило преобразования'])}
    </div>
    <div class="card mt-16"><div class="card-body">
      <div class="note-box">
        <strong>Правило «иначе заявка»</strong><br>
        Если артикул не найден в номенклатуре ERP, формируется заявка на создание позиции, после чего пакет собирается повторно. Неполный пакет в ERP не передаётся.
      </div>
    </div></div>`;
  }

  return `
    ${pageHead('Правила и роли', 'Информационная модель, мастер-системы и ответственность участников')}
    <div class="tabs" role="tablist">${tabs}</div>
    ${body}`;
}

function tableFrom(rows, headers) {
  return `<div class="table-wrap">
    <table>
      <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i === 0 ? 'cell-main' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>
  </div>`;
}

/* ---------------- Журнал ---------------- */
function journalView() {
  const levels = [['all', 'Все'], ['info', 'Инфо'], ['success', 'Успех'], ['warn', 'Внимание'], ['error', 'Ошибки']];
  const chips = levels.map(([k, l]) => `<button class="btn small ${state.logLevel === k ? 'primary' : ''}" data-action="log-filter" data-kind="${k}">${l}</button>`).join('');
  const rows = state.journal.filter((e) => state.logLevel === 'all' || e.level === state.logLevel);

  return `
    ${pageHead('Журнал обмена', 'Каждое событие фиксируется с датой, источником и результатом',
      `<button class="btn" data-action="export-log">${icon('table')} Экспорт (демо)</button>`)}

    <div class="filters">${chips}<div class="right hint">Записей: ${rows.length}</div></div>

    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr><th>Время</th><th>Уровень</th><th>Источник</th><th>Событие</th><th>Пакет</th></tr></thead>
          <tbody>
            ${rows.map((e) => `<tr>
              <td class="nowrap muted">${esc(e.ts)}</td>
              <td>${logBadge(e.level)}</td>
              <td class="nowrap">${esc(e.source)}</td>
              <td>${esc(e.text)}</td>
              <td class="mono">${e.pkg ? `<a href="#" data-action="open-pkg" data-id="${e.pkg}">${esc(e.pkg)}</a>` : '—'}</td>
            </tr>`).join('') || `<tr><td colspan="5">${emptyBlock('Записей нет')}</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>

    <div class="hint mt-12">Журнал хранится не менее трёх лет и используется для расследования инцидентов и подтверждения соответствия.</div>`;
}

/* ---------------- Сценарии ---------------- */
function scenariosView() {
  const s = state.scenario;
  const card = (num, title, text, steps, actions) => `
    <div class="card pad scenario">
      <div class="flex"><span class="num">${num}</span><h3>${title}</h3></div>
      <div class="hint">${text}</div>
      <ol>${steps.map((x) => `<li>${x}</li>`).join('')}</ol>
      <div class="actions">${actions}</div>
    </div>`;

  return `
    ${pageHead('Демо-сценарии', 'Четыре сценария из главы 3 — прогоняются вживую на демонстрационных данных',
      `<a class="btn" href="#/products">${icon('box')} К изделиям</a>`)}

    <div class="notice mb-16"><span class="i">💡</span><div>Каждый сценарий меняет статусы, создаёт пакеты и пишет события в журнал. После прогона можно вернуться в карточку изделия или в монитор обмена.</div></div>

    <div class="grid cols-2">
      ${card(1, 'Утверждение и передача',
        'Штатный путь: версия утверждается, формируется пакет, ERP подтверждает спецификацию.',
        ['КР-01 v2.0 утверждается', 'Сервис собирает пакет и проверяет состав', 'ERP создаёт спецификацию и возвращает идентификатор', 'В PLM фиксируется «Принята ERP»'],
        `<button class="btn primary" data-action="scenario-success" ${s.success === 'run' ? 'disabled' : ''}>
           ${s.success === 'run' ? '<span class="spin"></span> Выполняется…' : icon('play') + ' Выполнить'}
         </button>
         <a class="btn" href="#/product/kr01">Карточка КР-01</a>`)}
      ${card(2, 'Ошибка пакета и повтор',
        'ERP отклонила пакет из-за единицы измерения. Пакет не применён целиком, формируется уведомление.',
        ['Открыть пакет PKG-2026-0143', 'Увидеть ошибку: «кг» отсутствует в НСИ', 'Устранить причину и повторить передачу', 'Пакет принят без дублей'],
        `<button class="btn danger" data-action="open-pkg" data-id="PKG-2026-0143">${icon('eye')} Показать ошибку</button>
         <button class="btn primary" data-action="scenario-fix" ${s.fix === 'run' ? 'disabled' : ''}>
           ${s.fix === 'run' ? '<span class="spin"></span> Выполняется…' : icon('refresh') + ' Устранить и повторить'}
         </button>`)}
      ${card(3, 'ERP недоступна',
        'Проверка устойчивости: пакет не теряется, а остаётся в очереди до восстановления канала.',
        ['Отключить ERP', 'Передать пакет — он остаётся в очереди', 'Включить ERP', 'Повторить передачу из очереди'],
        `<button class="btn ${state.erp ? '' : 'success'}" data-action="scenario-erp-down">
           ${state.erp ? icon('alert') + ' Отключить ERP и передать' : icon('check') + ' Включить ERP и повторить'}
         </button>
         <a class="btn" href="#/integration">Монитор обмена</a>`)}
      ${card(4, 'Изменение конструкции',
        'Принятая версия переходит в «Изменена», создаётся новая версия для повторного согласования.',
        ['Открыть РЦ-100 v3.2', 'Инициировать изменение', 'Новая версия v3.3 — черновик', 'Предыдущая ревизия сохраняется в истории'],
        `<button class="btn" data-action="scenario-change" ${s.change === 'run' ? 'disabled' : ''}>
           ${s.change === 'run' ? '<span class="spin"></span> Выполняется…' : icon('edit') + ' Инициировать изменение'}
         </button>
         <a class="btn" href="#/product/rc100">Карточка РЦ-100</a>`)}
    </div>

    <div class="card mt-16">
      <div class="card-body">
        <div class="flex" style="justify-content:space-between;flex-wrap:wrap;gap:12px">
          <div>
            <strong>Хотите вернуться к исходному состоянию?</strong>
            <div class="hint">Сброс вернёт демонстрационные данные, статусы и журнал к началу.</div>
          </div>
          <button class="btn" data-action="reset">${icon('refresh')} Сбросить демо</button>
        </div>
      </div>
    </div>`;
}

/* ---------------- О прототипе ---------------- */
function aboutView() {
  return `
    ${pageHead('О прототипе', 'Кликабельный прототип подсистемы интеграции PLM- и ERP-систем')}
    <div class="split">
      <div class="card">
        <div class="card-body">
          <h3>Назначение</h3>
          <p class="mt-8">Прототип иллюстрирует информационную модель интеграции IPS PLM и «1С:ERP», спроектированную в курсовом проекте: событийность, однократность ввода, прослеживаемость, принцип «пакет целиком».</p>
          <p>Это не промышленная система и не backend: все данные демонстрационные, действия выполняются в браузере и не сохраняются после перезагрузки страницы. Прототип нужен, чтобы показать сценарии и логику статусов без развёртывания PLM/ERP.</p>
          <div class="divider"></div>
          <h3>Что соответствует курсовой работе</h3>
          <div class="checklist mt-8">
            <div class="check"><span class="ico">✓</span><span>8 состояний версии изделия и правила переходов (рисунок 3.6)</span></div>
            <div class="check"><span class="ico">✓</span><span>Сценарий передачи ЭСИ, три исхода и повтор из очереди (рисунок 3.5)</span></div>
            <div class="check"><span class="ico">✓</span><span>Правила маппинга атрибутов и мастер-системы (таблицы 3.1–3.2)</span></div>
            <div class="check"><span class="ico">✓</span><span>Ролевая модель RACI (таблица 3.3)</span></div>
            <div class="check"><span class="ico">✓</span><span>Обработка ошибок, уведомление и очередь повторной передачи</span></div>
          </div>
          <div class="divider"></div>
          <h3>Как смотреть</h3>
          <p class="hint">Начните с «Демо-сценариев»: там четыре готовых прогона. Затем откройте «Изделия» → карточку изделия → «Состав» и «Передачи», а также «Интеграция» → пакет, чтобы увидеть журнал и JSON пакета.</p>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Технически</h3></div>
        <div class="card-body">
          <div class="attrs" style="grid-template-columns:1fr">
            <div class="attr"><div class="k">Стек</div><div class="v">HTML5 · CSS3 · Vanilla JS</div></div>
            <div class="attr"><div class="k">Зависимости</div><div class="v">нет, внешние CDN не используются</div></div>
            <div class="attr"><div class="k">Запуск</div><div class="v mono">index.html</div></div>
            <div class="attr"><div class="k">Данные</div><div class="v">демонстрационные, в памяти браузера</div></div>
            <div class="attr"><div class="k">Совместимость</div><div class="v">Chrome, Edge, Firefox, Safari</div></div>
          </div>
          <div class="divider"></div>
          <div class="persona"><span class="av">АИ</span><div><strong>Роль: администратор интеграции</strong><small>формирует и передаёт пакеты, обрабатывает ошибки</small></div></div>
          <div class="persona mt-8"><span class="av">К</span><div><strong>Конструктор</strong><small>утверждает структуру изделия в PLM</small></div></div>
          <div class="persona mt-8"><span class="av">С</span><div><strong>Снабжение</strong><small>проверяет спецификацию и корректирует НСИ</small></div></div>
        </div>
      </div>
    </div>`;
}

/* ---------------- Модальные окна ---------------- */
function renderModal() {
  const root = $('#modal-root');
  if (!state.modal) { root.innerHTML = ''; return; }
  const m = state.modal;
  let content = '';

  if (m.type === 'pkg') {
    const pkg = getPackage(m.id);
    if (!pkg) { state.modal = null; root.innerHTML = ''; return; }
    const p = getProduct(pkg.productId);
    content = packageModal(pkg, p);
  } else if (m.type === 'validate') {
    const p = getProduct(m.id);
    content = validateModal(p);
  }

  root.innerHTML = `<div class="modal-back" data-action="modal-back">
    <div class="modal wide" role="dialog" aria-modal="true">
      ${content}
    </div>
  </div>`;
}

function modalHead(title, sub) {
  return `<div class="modal-head">
    <div><h2>${title}</h2>${sub ? `<div class="sub">${sub}</div>` : ''}</div>
    <button class="close" type="button" data-action="modal-close" aria-label="Закрыть">×</button>
  </div>`;
}

function packageModal(pkg, product) {
  const steps = [
    ['Формирование пакета', 'Реквизиты изделия, состав, документы'],
    ['Формальная проверка', 'Атрибуты, единицы измерения, циклы'],
    ['Передача в ERP', 'API, идемпотентный запрос'],
    ['Подтверждение ERP', 'Идентификаторы спецификации']
  ];
  const st = pkg.status;
  let doneCount = 0;
  if (st === 'queued') doneCount = 1;
  if (st === 'check') doneCount = 1;
  if (st === 'sending') doneCount = 2;
  if (st === 'accepted') doneCount = 4;
  if (st === 'error') doneCount = pkg.progress >= 2 ? 2 : 1;

  const timeline = steps.map(([t, d], i) => {
    let cls = '';
    let ico = String(i + 1);
    if (st === 'accepted' || i < doneCount) { cls = 'done'; ico = '✓'; }
    if (st === 'error' && i === Math.min(doneCount, 2)) { cls = 'error'; ico = '!'; }
    if ((st === 'check' && i === 1) || (st === 'sending' && i === 2)) { cls = 'active'; ico = '•'; }
    if (st === 'queued' && i === 1) { cls = 'active'; ico = '•'; }
    return `<div class="tl-step ${cls}">
      <div class="tl-rail"><div class="tl-dot">${ico}</div>${i < steps.length - 1 ? '<div class="tl-line"></div>' : ''}</div>
      <div class="tl-body"><strong>${t}</strong><p>${d}</p></div>
    </div>`;
  }).join('');

  const payload = JSON.stringify({
    packageId: pkg.id,
    event: 'version.approved',
    source: 'IPS PLM',
    target: '1C:ERP',
    product: {
      code: pkg.productCode,
      name: product ? product.name : '',
      version: pkg.version,
      unit: product ? product.unit : ''
    },
    bom: product ? product.bom.map((b) => ({ code: b.code, qty: b.qty, unit: b.unit })) : [],
    documents: product ? product.docs.map((d) => d.name) : [],
    meta: { initiator: pkg.initiator, createdAt: pkg.createdAt }
  }, null, 2);

  const canTransmit = pkg.status === 'queued';
  const canRetry = pkg.status === 'error';
  const isBusy = pkg.status === 'check' || pkg.status === 'sending';

  return `
    ${modalHead('Пакет обмена ' + esc(pkg.id), `${esc(pkg.productCode)} · версия ${esc(pkg.version)} · ${pkg.attempts} попыток`)}
    <div class="modal-body">
      <div class="pkg-meta">
        <div class="attr"><div class="k">Статус</div><div class="v">${pkgBadge(pkg.status)}</div></div>
        <div class="attr"><div class="k">Создан</div><div class="v">${esc(pkg.createdAt)}</div></div>
        <div class="attr"><div class="k">Инициатор</div><div class="v">${esc(pkg.initiator)}</div></div>
        <div class="attr"><div class="k">Спецификация ERP</div><div class="v mono">${esc(pkg.erpSpec || '—')}</div></div>
        <div class="attr"><div class="k">Попыток</div><div class="v">${pkg.attempts}</div></div>
        <div class="attr"><div class="k">Политика</div><div class="v">пакет целиком</div></div>
      </div>

      ${pkg.error ? `<div class="err-box"><strong>Ошибка передачи</strong>${esc(pkg.error)}</div>` : ''}
      ${pkg.note && pkg.status !== 'error' ? `<div class="note-box mb-16">${esc(pkg.note)}</div>` : ''}

      <h3 class="mb-8">Маршрут обработки</h3>
      <div class="timeline">${timeline}</div>

      <h3 class="mt-16 mb-8">Пакет данных (фрагмент)</h3>
      <pre class="codeblock">${esc(payload)}</pre>
    </div>
    <div class="modal-foot">
      <span class="hint">${pkg.status === 'error' ? 'Устраните причину и повторите передачу' : 'Повторная передача идемпотентна — дубли не создаются'}</span>
      <div class="right">
        <button class="btn" data-action="modal-close">Закрыть</button>
        ${canRetry ? `<button class="btn danger" data-action="retry" data-id="${pkg.id}">${icon('refresh')} Повторить передачу</button>` : ''}
        ${canTransmit ? `<button class="btn primary" data-action="transmit" data-id="${pkg.id}">${icon('arrow')} Передать сейчас</button>` : ''}
        ${isBusy ? `<button class="btn primary" disabled><span class="spin"></span> Передача…</button>` : ''}
      </div>
    </div>`;
}

function validateModal(p) {
  if (!p) { state.modal = null; return ''; }
  const checks = [
    ['Обязательные атрибуты изделия заполнены', true],
    ['Единицы измерения присутствуют в справочнике', true],
    ['Циклические ссылки в составе отсутствуют', true],
    ['Бизнес-ключ уникален', true],
    ['Документы версии приложены', p.docs.length > 0]
  ];
  return `
    ${modalHead('Версия утверждена', `${esc(p.code)} · v${esc(p.version)} · пакет сформирован`)}
    <div class="modal-body">
      <div class="note-box mb-16">Событие «Утверждена» сформировало пакет обмена и поставило его в очередь. Передача возможна сразу или на ближайшем цикле расписания.</div>
      <h3 class="mb-8">Формальная проверка пакета</h3>
      <div class="checklist">
        ${checks.map(([t, ok]) => `<div class="check ${ok ? '' : 'bad'}"><span class="ico">${ok ? '✓' : '!'}</span><span>${t}</span></div>`).join('')}
      </div>
    </div>
    <div class="modal-foot">
      <button class="btn" data-action="modal-close">Позже (в очереди)</button>
      <div class="right">
        <button class="btn primary" data-action="transfer-product" data-id="${p.id}">${icon('arrow')} Передать в ERP</button>
      </div>
    </div>`;
}

/* ---------------- Действия ---------------- */
function toast(type, title, text = '') {
  const root = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const sym = { success: '✓', error: '!', warn: '!', info: 'i' }[type] || 'i';
  el.innerHTML = `<span class="ti">${sym}</span><div class="tt"><strong>${esc(title)}</strong>${text ? esc(text) : ''}</div>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'all .2s ease';
    setTimeout(() => el.remove(), 220);
  }, 4200);
}

function pushPackage(p) {
  const pkg = {
    id: nextNumber('PKG-2026-'),
    productId: p.id,
    productCode: p.code,
    version: p.version,
    status: 'queued',
    attempts: 0,
    createdAt: nowStamp(),
    initiator: 'Администратор интеграции',
    progress: 0,
    error: '',
    erpSpec: '',
    note: 'Ожидает передачи: ручной режим или ближайший цикл расписания'
  };
  state.packages.unshift(pkg);
  log('info', 'Интеграция', `Пакет ${pkg.id} сформирован по событию «Утверждена» (${p.code}, v${p.version})`, pkg.id);
  return pkg;
}

function advanceProduct(id) {
  const p = getProduct(id);
  if (!p) return;
  if (p.status === 'draft') {
    p.status = 'check';
    p.updatedAt = nowStamp();
    log('info', 'PLM', `Версия ${p.version} изделия ${p.code} отправлена на проверку`);
    toast('info', 'Версия отправлена на проверку', 'Проверка комплектности электронной структуры изделия');
  } else if (p.status === 'check') {
    p.status = 'approve';
    p.updatedAt = nowStamp();
    log('info', 'PLM', `Версия ${p.version} изделия ${p.code} отправлена на согласование`);
    toast('info', 'Версия отправлена на согласование', 'Ожидает решения ответственного');
  } else if (p.status === 'approve') {
    p.status = 'approved';
    p.approvedAt = todayRu();
    p.updatedAt = nowStamp();
    log('success', 'PLM', `Версия ${p.version} изделия ${p.code} утверждена`);
    const existing = productPackages(p.id).find((k) => k.version === p.version && ['queued', 'error'].includes(k.status));
    const pkg = existing || pushPackage(p);
    toast('success', 'Версия утверждена', `Пакет ${pkg.id} поставлен в очередь`);
    state.modal = { type: 'validate', id: p.id };
  } else if (p.status === 'changed') {
    const next = bumpVersion(p.version);
    p.versions.unshift({ num: next, status: 'draft', date: '—', author: 'Ковалёв А. И.', note: 'Изменение по извещению (демо)' });
    p.version = next;
    p.status = 'draft';
    p.approvedAt = null;
    p.erpSpec = null;
    p.updatedAt = nowStamp();
    log('info', 'PLM', `Создана новая версия ${next} изделия ${p.code} (черновик)`);
    toast('info', `Создана версия v${next}`, 'Пройдите проверку и согласование заново');
  }
  render();
}

function setErp(available, silent) {
  state.erp = available;
  log(available ? 'success' : 'warn', 'Интеграция', available ? 'Канал PLM → ERP восстановлен' : 'ERP недоступна: передача пакетов приостановлена');
  if (!silent) toast(available ? 'success' : 'warn', available ? 'ERP доступна' : 'ERP недоступна',
    available ? 'Очередь можно передать вручную или по расписанию' : 'Новые пакеты останутся в очереди до восстановления канала');
  render();
}

async function transmitPackage(id) {
  const pkg = getPackage(id);
  if (!pkg || pkg._busy) return;
  const product = getProduct(pkg.productId);

  if (!state.erp) {
    pkg.status = 'queued';
    pkg.note = 'ERP недоступна — пакет остаётся в очереди и будет передан повторно';
    log('warn', 'Интеграция', `Передача ${pkg.id} отложена: ERP недоступна`, pkg.id);
    toast('warn', 'Пакет остаётся в очереди', 'ERP недоступна — повтор после восстановления канала');
    render();
    return;
  }

  pkg._busy = true;
  pkg.status = 'check';
  pkg.progress = 1;
  pkg.note = '';
  log('info', 'Интеграция', `Начата обработка пакета ${pkg.id} (${pkg.productCode}, v${pkg.version})`, pkg.id);
  render();
  await sleep(650);

  if (!state.erp) {
    pkg._busy = false;
    pkg.status = 'queued';
    pkg.note = 'ERP недоступна — пакет остаётся в очереди';
    log('warn', 'Интеграция', `Пакет ${pkg.id} возвращён в очередь: ERP недоступна`, pkg.id);
    toast('warn', 'ERP недоступна', 'Пакет сохранён в очереди');
    render();
    return;
  }

  pkg.status = 'sending';
  pkg.progress = 2;
  log('info', 'Интеграция', `Пакет ${pkg.id} передан в ERP, ожидается подтверждение`, pkg.id);
  render();
  await sleep(800);

  if (state.simulateError || pkg.injectError) {
    pkg._busy = false;
    pkg.status = 'error';
    pkg.attempts += 1;
    pkg.progress = 2;
    pkg.error = pkg.error || 'Демонстрационная ошибка: единица измерения «кг» отсутствует в справочнике ERP (позиция 1).';
    if (product) product.status = 'failed';
    log('error', 'ERP', `Отказ: ${pkg.error} (${pkg.productCode}, v${pkg.version})`, pkg.id);
    log('warn', 'Интеграция', `Пакет ${pkg.id} поставлен в очередь на повторную передачу`, pkg.id);
    toast('error', 'Пакет отклонён ERP', 'Проверьте НСИ и повторите передачу');
    render();
    return;
  }

  pkg._busy = false;
  pkg.status = 'accepted';
  pkg.attempts += 1;
  pkg.progress = 4;
  pkg.erpSpec = pkg.erpSpec || nextNumber('00-', 6);
  pkg.note = 'Спецификация создана в 1С:ERP';
  if (product) {
    product.status = 'accepted';
    product.erpSpec = pkg.erpSpec;
    product.updatedAt = nowStamp();
  }
  log('success', 'Интеграция', `Пакет ${pkg.id} принят ERP, спецификация ${pkg.erpSpec}`, pkg.id);
  log('success', 'ERP', `Создана спецификация ${pkg.erpSpec} для ${pkg.productCode}, ревизия ${pkg.version}`, pkg.id);
  toast('success', 'Передача завершена', `Спецификация ${pkg.erpSpec} создана в ERP`);
  render();
}

function retryPackage(id) {
  const pkg = getPackage(id);
  if (!pkg) return;
  pkg.injectError = false;
  pkg.error = '';
  pkg.errorType = '';
  const product = getProduct(pkg.productId);
  if (product) product.status = 'approved';
  // «исправление» НСИ: единица измерения появляется в справочнике
  const unit = state.nsi.find((n) => n.code === 'ЕД-КГ');
  if (unit) unit.status = 'Синхронизировано';
  log('info', 'Интеграция', `Ошибка пакета ${pkg.id} устранена, повторная передача`, pkg.id);
  transmitPackage(id);
}

function bumpVersion(version) {
  const parts = String(version).split('.');
  return parts.length > 1 ? `${parts[0]}.${Number(parts[1]) + 1}` : `${Number(version) + 1}.0`;
}

function changeProduct(id) {
  const p = getProduct(id);
  if (!p) return;
  const old = p.version;
  const next = bumpVersion(old);
  p.status = 'changed';
  p.updatedAt = nowStamp();
  log('warn', 'PLM', `Принятая версия ${old} изделия ${p.code} переведена в состояние «Изменена»`);
  p.versions.unshift({ num: next, status: 'draft', date: '—', author: 'Ковалёв А. И.', note: 'Изменение по извещению (демо)' });
  p.version = next;
  p.status = 'draft';
  p.approvedAt = null;
  p.erpSpec = null;
  log('info', 'PLM', `Создана новая версия ${next} изделия ${p.code} (черновик)`);
  toast('info', `Создана версия v${next}`, 'Измените данные и пройдите согласование заново');
  render();
}

function toggleErp() {
  setErp(!state.erp);
}

function resetDemo() {
  state = makeSeed();
  state.modal = null;
  state.tab = 'overview';
  if (location.hash !== '#/dashboard') {
    location.hash = '#/dashboard';
  } else {
    render();
  }
  toast('info', 'Демо сброшено', 'Данные и журнал вернулись в исходное состояние');
}

/* ---------------- Сценарии (действия) ---------------- */
async function scenarioSuccess() {
  const p = getProduct('kr01');
  if (!p) return;
  state.scenario.success = 'run';
  p.status = 'approved';
  p.version = p.version || '2.0';
  p.erpSpec = null;
  state.packages = state.packages.filter((k) => k.productId !== p.id || k.version !== p.version);
  const pkg = pushPackage(p);
  log('success', 'PLM', `Версия ${p.version} изделия ${p.code} утверждена (демо-сценарий)`);
  toast('info', 'Сценарий 1', 'Версия утверждена, пакет сформирован');
  location.hash = '#/product/kr01';
  render();
  await transmitPackage(pkg.id);
  state.scenario.success = 'done';
  render();
}

async function scenarioFix() {
  state.scenario.fix = 'run';
  const pkg = state.packages.find((k) => k.id === 'PKG-2026-0143');
  if (!pkg) { state.scenario.fix = 'done'; render(); return; }
  // повторный прогон сценария: возвращаем пакет в состояние ошибки
  if (pkg.status !== 'error') {
    pkg.status = 'error';
    pkg.progress = 2;
    pkg.attempts = 3;
    pkg.erpSpec = '';
    pkg.error = 'Единица измерения «кг» отсутствует в справочнике ERP (позиция 1).';
    const prod = getProduct(pkg.productId);
    if (prod) { prod.status = 'failed'; prod.erpSpec = null; }
  }
  pkg.injectError = false;
  pkg.error = '';
  const unit = state.nsi.find((n) => n.code === 'ЕД-КГ');
  if (unit) unit.status = 'Синхронизировано';
  log('info', 'НСИ', 'Единица измерения «кг» добавлена в справочник ERP (демо)');
  toast('info', 'Причина устранена', 'Единица измерения синхронизирована, повторная передача');
  await transmitPackage(pkg.id);
  state.scenario.fix = 'done';
  render();
}

async function scenarioErpDown() {
  if (state.erp) {
    setErp(false, true);
    const p = getProduct('kr01');
    let pkg = productPackages(p.id).find((k) => k.status === 'queued');
    if (!pkg) { p.status = 'approved'; pkg = pushPackage(p); }
    log('warn', 'Интеграция', 'Демо: передача при недоступной ERP', pkg.id);
    await transmitPackage(pkg.id);
    toast('warn', 'Сценарий 3', 'Пакет остался в очереди — включите ERP и повторите');
    render();
  } else {
    setErp(true, true);
    const pkg = state.packages.find((k) => k.status === 'queued');
    if (pkg) await transmitPackage(pkg.id);
    toast('success', 'Сценарий 3', 'ERP включена, очередь передана');
    render();
  }
}

async function scenarioChange() {
  state.scenario.change = 'run';
  changeProduct('rc100');
  location.hash = '#/product/rc100';
  state.scenario.change = 'done';
  render();
}

/* ---------------- Роутер и рендер ---------------- */
function currentRoute() {
  const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const parts = raw.split('/').filter(Boolean);
  return { name: parts[0] || 'dashboard', id: parts[1] || '' };
}

let lastRouteKey = '';

function render() {
  const route = currentRoute();
  const key = route.name + '/' + route.id;
  const view = $('#view');
  let html = '';

  switch (route.name) {
    case 'products': html = productsView(); break;
    case 'product': html = productView(route.id); break;
    case 'nsi': html = nsiView(); break;
    case 'integration': html = integrationView(); break;
    case 'mapping': html = mappingView(); break;
    case 'journal': html = journalView(); break;
    case 'scenarios': html = scenariosView(); break;
    case 'about': html = aboutView(); break;
    default: html = dashboardView();
  }

  view.innerHTML = html;

  // подсветка навигации
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const nav = a.getAttribute('data-nav');
    const active = nav === route.name || (nav === 'products' && route.name === 'product');
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  // индикаторы систем
  const erp = $('#pill-erp');
  if (erp) { erp.classList.toggle('on', state.erp); erp.classList.toggle('off', !state.erp); }
  const plm = $('#pill-plm');
  if (plm) plm.classList.add('on');
  const bus = $('#pill-bus');
  if (bus) bus.classList.add('on');

  renderModal();

  if (key !== lastRouteKey) {
    lastRouteKey = key;
    window.scrollTo({ top: 0, behavior: 'auto' });
    view.focus({ preventScroll: true });
  }
}

/* ---------------- События ---------------- */
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el) return;
  const action = el.getAttribute('data-action');
  const id = el.getAttribute('data-id') || '';
  const kind = el.getAttribute('data-kind') || el.getAttribute('data-tab') || '';

  if (action === 'open-product') { location.hash = '#/product/' + id; event.preventDefault(); return; }
  if (action === 'tab') { state.tab = kind; render(); event.preventDefault(); return; }
  if (action === 'mapping-tab') { state.mappingTab = kind; render(); return; }
  if (action === 'nsi-filter') { state.nsiKind = kind; render(); return; }
  if (action === 'pkg-filter') { state.pkgFilter = kind; render(); return; }
  if (action === 'log-filter') { state.logLevel = kind; render(); return; }
  if (action === 'open-pkg') { state.modal = { type: 'pkg', id }; renderModal(); event.preventDefault(); return; }
  if (action === 'modal-close') { state.modal = null; renderModal(); return; }
  if (action === 'modal-back') {
    if (event.target === el) { state.modal = null; renderModal(); }
    return;
  }
  if (action === 'advance') { advanceProduct(id); return; }
  if (action === 'transfer-product') {
    const p = getProduct(id);
    if (!p) return;
    let pkg = productPackages(p.id).find((k) => k.version === p.version && k.status !== 'accepted');
    if (!pkg) pkg = pushPackage(p);
    state.modal = null;
    transmitPackage(pkg.id);
    return;
  }
  if (action === 'retry-product') {
    const p = getProduct(id);
    const pkg = productPackages(p.id).find((k) => k.status === 'error') || productPackages(p.id)[0];
    if (pkg) retryPackage(pkg.id);
    return;
  }
  if (action === 'transmit') { state.modal = null; transmitPackage(id); return; }
  if (action === 'retry') { retryPackage(id); return; }
  if (action === 'toggle-erp') { toggleErp(); return; }
  if (action === 'transmit-queue') {
    if (!state.erp) { toast('warn', 'ERP недоступна', 'Включите ERP, чтобы передать очередь'); return; }
    (async () => {
      const queue = state.packages.filter((k) => k.status === 'queued');
      for (const item of queue) await transmitPackage(item.id);
    })();
    return;
  }
  if (action === 'change-product') { changeProduct(id); return; }
  if (action === 'scenario-success' && state.scenario.success !== 'run') { scenarioSuccess(); return; }
  if (action === 'scenario-fix' && state.scenario.fix !== 'run') { scenarioFix(); return; }
  if (action === 'scenario-erp-down') { scenarioErpDown(); return; }
  if (action === 'scenario-change' && state.scenario.change !== 'run') { scenarioChange(); return; }
  if (action === 'reset') { resetDemo(); return; }
  if (action === 'sync-plm') { log('info', 'PLM', 'Выполнено обновление данных из PLM (демо)'); toast('info', 'PLM', 'Данные обновлены'); render(); return; }
  if (action === 'sync-nsi') { state.nsi.forEach((n) => { if (n.status === 'Ожидает синхронизации') n.status = 'Синхронизировано'; }); log('success', 'НСИ', 'Справочник синхронизирован с PLM (демо)'); toast('success', 'НСИ синхронизирована'); render(); return; }
  if (action === 'export-log') { log('info', 'Журнал', 'Экспорт журнала (демо-режим)'); toast('info', 'Экспорт', 'В прототипе выгрузка не создаёт файл'); render(); return; }
  if (action === 'toggle-menu') { $('#sidebar').classList.toggle('open'); return; }
});

document.addEventListener('input', (event) => {
  const el = event.target;
  if (el.matches('[data-role="product-search"]')) {
    state.search = el.value;
    const body = $('#products-body');
    if (body) body.innerHTML = productsTableRows();
    const count = $('#products-count');
    if (count) count.textContent = `Найдено: ${filteredProducts().length} из ${state.products.length}`;
  }
});

document.addEventListener('change', (event) => {
  const el = event.target;
  if (el.matches('[data-role="status-filter"]')) {
    state.productStatus = el.value;
    render();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && state.modal) { state.modal = null; renderModal(); }
});

window.addEventListener('hashchange', () => {
  state.tab = 'overview';
  state.modal = null;
  $('#sidebar').classList.remove('open');
  render();
});

/* ---------------- Старт ---------------- */
if (!location.hash) location.hash = '#/dashboard';
render();
