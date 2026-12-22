import * as XLSX from 'xlsx';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { getLocalizedCatalog, getRankLabel, type Lang } from '../i18n/translations';

export interface PartnerProfileData {
  uid: string;
  displayName: string;
  email: string;
  city: string;
  rank: string;
  personalVolumeGoal: number;
  groupVolumeGoal: number;
  referralCode: string;
}

export interface ProgressEntry {
  stepId: string;
  completed: boolean;
  note: string;
}

export interface MetricEntry {
  monthKey: string;
  personalVolume: number;
  groupVolume: number;
  newClients: number;
  newPartners: number;
  estimatedIncome: number;
}

export interface NoteEntry {
  id: string;
  title: string;
  category: string;
  content: string;
  source: string;
}

export interface ReportPayload {
  profile: PartnerProfileData;
  progress: Record<string, ProgressEntry>;
  metrics: MetricEntry[];
  notes: NoteEntry[];
  lang?: Lang;
}

function formatDate(date = new Date(), lang: Lang = 'uk'): string {
  return date.toLocaleDateString(lang === 'uk' ? 'uk-UA' : 'ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function safeFileSlug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-zа-яёіїєґ0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return cleaned || 'partner';
}

export function exportPartnerReportExcel(payload: ReportPayload): void {
  const lang: Lang = payload.lang || 'uk';
  const uk = lang === 'uk';
  const { roadmap } = getLocalizedCatalog(lang);
  const { profile, progress, metrics, notes } = payload;

  const completedCount = roadmap.filter((s) => progress[s.id]?.completed).length;
  const completionPct = Math.round((completedCount / roadmap.length) * 100);
  const totalLO = metrics.reduce((acc, m) => acc + m.personalVolume, 0);
  const totalGO = metrics.reduce((acc, m) => acc + m.groupVolume, 0);
  const totalClients = metrics.reduce((acc, m) => acc + m.newClients, 0);
  const totalPartners = metrics.reduce((acc, m) => acc + m.newPartners, 0);
  const totalIncome = metrics.reduce((acc, m) => acc + m.estimatedIncome, 0);

  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary
  const summaryRows = [
    [uk ? 'Звіт партнера «Рослина Карпат» — програма U’life' : 'Отчёт партнёра «Рослина Карпат» — программа U’life', ''],
    [uk ? 'Дата формування' : 'Дата формирования', formatDate(new Date(), lang)],
    [uk ? 'Партнер' : 'Партнёр', profile.displayName],
    ['Email', profile.email],
    [uk ? 'Місто' : 'Город', profile.city || (uk ? 'Не вказано' : 'Не указан')],
    [uk ? 'Поточний статус' : 'Текущий статус', getRankLabel(profile.rank, lang)],
    [uk ? 'Реферальний код' : 'Реферальный код', profile.referralCode || (uk ? 'Не вказано' : 'Не указан')],
    [uk ? 'Ціль ЛО (на місяць)' : 'Цель ЛО (в месяц)', profile.personalVolumeGoal],
    [uk ? 'Ціль ГО (на місяць)' : 'Цель ГО (в месяц)', profile.groupVolumeGoal],
    ['', ''],
    [uk ? 'Зведені показники' : 'Сводные показатели', uk ? 'Значення' : 'Значение'],
    [
      uk ? 'Пройдено кроків навчання' : 'Пройдено шагов обучения',
      `${completedCount} ${uk ? 'із' : 'из'} ${roadmap.length} (${completionPct}%)`,
    ],
    [uk ? 'Сумарний ЛО за період' : 'Суммарный ЛО за период', totalLO],
    [uk ? 'Сумарний ГО за період' : 'Суммарный ГО за период', totalGO],
    [uk ? 'Нових клієнтів' : 'Новых клиентов', totalClients],
    [uk ? 'Нових партнерів' : 'Новых партнёров', totalPartners],
    [uk ? 'Оціночний дохід (сума)' : 'Оценочный доход (сумма)', totalIncome],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 34 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, uk ? 'Зведення' : 'Сводка');

  // Sheet 2: Monthly metrics
  const sortedMetrics = [...metrics].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const metricRows = [
    [
      uk ? 'Місяць' : 'Месяц',
      uk ? 'ЛО (Особистий об’єм)' : 'ЛО (Личный объем)',
      uk ? 'ГО (Груповий об’єм)' : 'ГО (Групповой объем)',
      uk ? 'Нові клієнти' : 'Новые клиенты',
      uk ? 'Нові партнери' : 'Новые партнёры',
      uk ? 'Оціночний дохід' : 'Оценочный доход',
    ],
    ...sortedMetrics.map((m) => [
      m.monthKey,
      m.personalVolume,
      m.groupVolume,
      m.newClients,
      m.newPartners,
      m.estimatedIncome,
    ]),
  ];
  const wsMetrics = XLSX.utils.aoa_to_sheet(metricRows);
  wsMetrics['!cols'] = [{ wch: 14 }, { wch: 22 }, { wch: 22 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, wsMetrics, uk ? 'Динаміка ЛО і ГО' : 'Динамика ЛО и ГО');

  // Sheet 3: Training progress
  const trainingRows = [
    [
      uk ? 'Етап' : 'Этап',
      uk ? 'Крок' : 'Шаг',
      uk ? 'Назва модуля' : 'Название модуля',
      uk ? 'Статус' : 'Статус',
      uk ? 'Особиста нотатка' : 'Личная заметка',
    ],
    ...roadmap.map((step) => [
      `${step.stageNumber}. ${step.stageTitle}`,
      step.stepNumber,
      step.title,
      progress[step.id]?.completed ? (uk ? 'Виконано' : 'Выполнено') : uk ? 'У процесі' : 'В процессе',
      progress[step.id]?.note || '',
    ]),
  ];
  const wsTraining = XLSX.utils.aoa_to_sheet(trainingRows);
  wsTraining['!cols'] = [{ wch: 30 }, { wch: 8 }, { wch: 38 }, { wch: 14 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, wsTraining, uk ? 'Навчання' : 'Обучение');

  // Sheet 4: Notes
  const noteRows = [
    [uk ? 'Заголовок' : 'Заголовок', uk ? 'Категорія' : 'Категория', uk ? 'Джерело' : 'Источник', uk ? 'Зміст' : 'Содержание'],
    ...notes.map((n) => [n.title, n.category, n.source, n.content]),
  ];
  const wsNotes = XLSX.utils.aoa_to_sheet(noteRows);
  wsNotes['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 24 }, { wch: 64 }];
  XLSX.utils.book_append_sheet(wb, wsNotes, uk ? 'Нотатки' : 'Заметки');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `roslyna_karpat_report_${safeFileSlug(profile.displayName)}_${stamp}.xlsx`);
}

let pdfMakeInitialized = false;

async function getPdfMake() {
  const pdfMakeMod = await import('pdfmake/build/pdfmake.js');
  const vfsFontsMod = await import('pdfmake/build/vfs_fonts.js');
  const pdfMake = (pdfMakeMod.default ?? pdfMakeMod) as typeof pdfMakeMod;
  if (!pdfMakeInitialized) {
    const vfs =
      (vfsFontsMod as unknown as { default?: Record<string, string> }).default ??
      (vfsFontsMod as unknown as Record<string, string>);
    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfs);
    }
    pdfMakeInitialized = true;
  }
  return pdfMake;
}

export async function exportPartnerReportPDF(payload: ReportPayload): Promise<void> {
  const pdfMake = await getPdfMake();
  const lang: Lang = payload.lang || 'uk';
  const uk = lang === 'uk';
  const { roadmap } = getLocalizedCatalog(lang);
  const { profile, progress, metrics, notes } = payload;

  const completedCount = roadmap.filter((s) => progress[s.id]?.completed).length;
  const completionPct = Math.round((completedCount / roadmap.length) * 100);
  const sortedMetrics = [...metrics].sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  const totalLO = sortedMetrics.reduce((acc, m) => acc + m.personalVolume, 0);
  const totalGO = sortedMetrics.reduce((acc, m) => acc + m.groupVolume, 0);
  const totalClients = sortedMetrics.reduce((acc, m) => acc + m.newClients, 0);
  const totalPartners = sortedMetrics.reduce((acc, m) => acc + m.newPartners, 0);
  const totalIncome = sortedMetrics.reduce((acc, m) => acc + m.estimatedIncome, 0);

  const docDefinition: TDocumentDefinitions = {
    pageSize: 'A4',
    pageMargins: [36, 40, 36, 42],
    defaultStyle: {
      font: 'Roboto',
      fontSize: 9.5,
      color: '#15241D',
    },
    content: [
      {
        columns: [
          {
            stack: [
              { text: 'РОСЛИНА КАРПАТ', fontSize: 16, bold: true, color: '#1E4D38' },
              {
                text: uk ? 'Звіт партнера програми U’life' : 'Отчёт партнёра программы U’life',
                fontSize: 10,
                color: '#4E6358',
                margin: [0, 2, 0, 0] as [number, number, number, number],
              },
            ],
          },
          {
            stack: [
              {
                text: `${uk ? 'Сформовано' : 'Сформировано'}: ${formatDate(new Date(), lang)}`,
                fontSize: 9,
                color: '#4E6358',
                alignment: 'right' as const,
              },
              {
                text: `${uk ? 'Статус' : 'Статус'}: ${getRankLabel(profile.rank, lang)}`,
                fontSize: 9.5,
                bold: true,
                color: '#1E4D38',
                alignment: 'right' as const,
                margin: [0, 2, 0, 0] as [number, number, number, number],
              },
            ],
          },
        ],
        margin: [0, 0, 0, 12] as [number, number, number, number],
      },
      {
        canvas: [{ type: 'line', x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 1, lineColor: '#1E4D38' }],
        margin: [0, 0, 0, 14] as [number, number, number, number],
      },
      {
        table: {
          widths: ['*', '*'],
          body: [
            [
              {
                text: `${uk ? 'Партнер' : 'Партнёр'}: ${profile.displayName}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
              {
                text: `${uk ? 'Місто' : 'Город'}: ${profile.city || (uk ? 'Не вказано' : 'Не указан')}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
            ],
            [
              {
                text: `Email: ${profile.email}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
              {
                text: `${uk ? 'Реферальний код' : 'Реферальный код'}: ${profile.referralCode || '—'}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
            ],
            [
              {
                text: `${uk ? 'Ціль ЛО / міс' : 'Цель ЛО / мес'}: ${profile.personalVolumeGoal}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
              {
                text: `${uk ? 'Ціль ГО / міс' : 'Цель ГО / мес'}: ${profile.groupVolumeGoal}`,
                border: [false, false, false, false],
                margin: [0, 2, 0, 2] as [number, number, number, number],
              },
            ],
          ],
        },
        margin: [0, 0, 0, 14] as [number, number, number, number],
      },
      {
        text: uk ? 'Зведена результативність' : 'Сводная результативность',
        fontSize: 11.5,
        bold: true,
        color: '#1E4D38',
        margin: [0, 4, 0, 6] as [number, number, number, number],
      },
      {
        table: {
          widths: ['*', '*', '*', '*'],
          body: [
            [
              { text: uk ? 'Навчання' : 'Обучение', bold: true, fillColor: '#EDF2EE', margin: [6, 5, 6, 3] as [number, number, number, number] },
              { text: uk ? 'Сумарний ЛО' : 'Суммарный ЛО', bold: true, fillColor: '#EDF2EE', margin: [6, 5, 6, 3] as [number, number, number, number] },
              { text: uk ? 'Сумарний ГО' : 'Суммарный ГО', bold: true, fillColor: '#EDF2EE', margin: [6, 5, 6, 3] as [number, number, number, number] },
              { text: uk ? 'Клієнти / Партнери' : 'Клиенты / Партнёры', bold: true, fillColor: '#EDF2EE', margin: [6, 5, 6, 3] as [number, number, number, number] },
            ],
            [
              { text: `${completedCount}/${roadmap.length} (${completionPct}%)`, fontSize: 11, bold: true, margin: [6, 6, 6, 6] as [number, number, number, number] },
              { text: `${totalLO}`, fontSize: 11, bold: true, margin: [6, 6, 6, 6] as [number, number, number, number] },
              { text: `${totalGO}`, fontSize: 11, bold: true, margin: [6, 6, 6, 6] as [number, number, number, number] },
              { text: `${totalClients} / ${totalPartners}`, fontSize: 11, bold: true, margin: [6, 6, 6, 6] as [number, number, number, number] },
            ],
          ],
        },
        layout: 'lightHorizontalLines',
        margin: [0, 0, 0, 14] as [number, number, number, number],
      },
      {
        text: uk ? 'Помісячна динаміка ЛО і ГО' : 'Помесячная динамика ЛО и ГО',
        fontSize: 11.5,
        bold: true,
        color: '#1E4D38',
        margin: [0, 4, 0, 6] as [number, number, number, number],
      },
      sortedMetrics.length > 0
        ? {
            table: {
              headerRows: 1,
              widths: [65, 65, 70, 75, 80, '*'],
              body: [
                [
                  { text: uk ? 'Місяць' : 'Месяц', bold: true, fillColor: '#EDF2EE' },
                  { text: 'ЛО', bold: true, fillColor: '#EDF2EE', alignment: 'right' as const },
                  { text: 'ГО', bold: true, fillColor: '#EDF2EE', alignment: 'right' as const },
                  { text: uk ? 'Клієнти' : 'Клиенты', bold: true, fillColor: '#EDF2EE', alignment: 'right' as const },
                  { text: uk ? 'Партнери' : 'Партнёры', bold: true, fillColor: '#EDF2EE', alignment: 'right' as const },
                  { text: uk ? 'Дохід (оцінка)' : 'Доход (оценка)', bold: true, fillColor: '#EDF2EE', alignment: 'right' as const },
                ],
                ...sortedMetrics.map((m) => [
                  { text: m.monthKey },
                  { text: String(m.personalVolume), alignment: 'right' as const },
                  { text: String(m.groupVolume), alignment: 'right' as const },
                  { text: String(m.newClients), alignment: 'right' as const },
                  { text: String(m.newPartners), alignment: 'right' as const },
                  { text: String(m.estimatedIncome), alignment: 'right' as const },
                ]),
                [
                  { text: uk ? 'Разом' : 'Итого', bold: true },
                  { text: String(totalLO), bold: true, alignment: 'right' as const },
                  { text: String(totalGO), bold: true, alignment: 'right' as const },
                  { text: String(totalClients), bold: true, alignment: 'right' as const },
                  { text: String(totalPartners), bold: true, alignment: 'right' as const },
                  { text: String(totalIncome), bold: true, alignment: 'right' as const },
                ],
              ],
            },
            layout: 'lightHorizontalLines',
            margin: [0, 0, 0, 14] as [number, number, number, number],
          }
        : {
            text: uk
              ? 'Помісячні показники поки не заповнено. Додайте дані в розділі «Динаміка успіху».'
              : 'Помесячные показатели пока не заполнены. Добавьте данные в разделе «Динамика успеха».',
            color: '#4E6358',
            italics: true,
            margin: [0, 0, 0, 14] as [number, number, number, number],
          },
      {
        text: uk ? 'Прогрес покрокового навчання' : 'Прогресс пошагового обучения',
        fontSize: 11.5,
        bold: true,
        color: '#1E4D38',
        margin: [0, 6, 0, 6] as [number, number, number, number],
      },
      {
        table: {
          headerRows: 1,
          widths: [24, 175, 68, '*'],
          body: [
            [
              { text: '№', bold: true, fillColor: '#EDF2EE' },
              { text: uk ? 'Модуль навчання' : 'Модуль обучения', bold: true, fillColor: '#EDF2EE' },
              { text: 'Статус', bold: true, fillColor: '#EDF2EE' },
              { text: uk ? 'Нотатка партнера' : 'Заметка партнёра', bold: true, fillColor: '#EDF2EE' },
            ],
            ...roadmap.map((step) => [
              { text: String(step.stepNumber), color: '#4E6358' },
              { text: step.title, fontSize: 8.8 },
              {
                text: progress[step.id]?.completed ? (uk ? 'Готово' : 'Готово') : uk ? 'У роботі' : 'В работе',
                fontSize: 8.8,
                color: progress[step.id]?.completed ? '#1E4D38' : '#7A6330',
                bold: Boolean(progress[step.id]?.completed),
              },
              { text: progress[step.id]?.note || '—', fontSize: 8.5, color: '#4E6358' },
            ]),
          ],
        },
        layout: 'lightHorizontalLines',
        margin: [0, 0, 0, 14] as [number, number, number, number],
      },
      ...(notes.length > 0
        ? [
            {
              text: `${uk ? 'Нотатки та імпортовані джерела' : 'Заметки и импортированные источники'} (${notes.length})`,
              fontSize: 11.5,
              bold: true,
              color: '#1E4D38',
              margin: [0, 4, 0, 6] as [number, number, number, number],
            },
            ...notes.slice(0, 12).map((n) => ({
              stack: [
                { text: `${n.title}  ·  ${n.category} (${n.source})`, bold: true, fontSize: 9.2, color: '#15241D' },
                {
                  text: n.content.slice(0, 320) + (n.content.length > 320 ? '…' : ''),
                  fontSize: 8.5,
                  color: '#4E6358',
                  margin: [0, 2, 0, 8] as [number, number, number, number],
                },
              ],
            })),
          ]
        : []),
    ],
    footer: (currentPage, pageCount) => ({
      columns: [
        {
          text: uk ? 'Рослина Карпат · Партнерський звіт U’life' : 'Рослина Карпат · Партнёрский отчёт U’life',
          fontSize: 8,
          color: '#6A7D73',
          margin: [36, 0, 0, 0] as [number, number, number, number],
        },
        {
          text: `${uk ? 'Стор.' : 'Стр.'} ${currentPage} ${uk ? 'із' : 'из'} ${pageCount}`,
          fontSize: 8,
          color: '#6A7D73',
          alignment: 'right' as const,
          margin: [0, 0, 36, 0] as [number, number, number, number],
        },
      ],
    }),
  };

  const stamp = new Date().toISOString().slice(0, 10);
  pdfMake.createPdf(docDefinition).download(`roslyna_karpat_report_${safeFileSlug(profile.displayName)}_${stamp}.pdf`);
}
