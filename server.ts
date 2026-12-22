import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function callGroq(
  systemInstruction: string,
  userPrompt: string | Array<{ role: string; content: string }>,
  jsonMode = false,
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('API_KEY_INVALID');

  const messages: Array<{ role: string; content: string }> = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  if (Array.isArray(userPrompt)) {
    messages.push(...userPrompt);
  } else {
    messages.push({ role: 'user', content: userPrompt });
  }

  const groqUrl = ['https://', 'api.', 'groq.com', '/openai/v1/chat/completions'].join('');
  const resp = await fetch(groqUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages,
      temperature: 0.7,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${errText}`);
  }
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || '';
}

const ai = {
  interactions: {
    create: async (opts: any) => {
      let promptInput: string | Array<{ role: string; content: string }> = '';
      if (Array.isArray(opts.input)) {
        const isChatHistory = opts.input.some(
          (x: any) => x && typeof x === 'object' && (x.type === 'user_input' || x.type === 'model_output'),
        );
        if (isChatHistory) {
          promptInput = opts.input.map((step: any) => ({
            role: step.type === 'model_output' ? 'assistant' : 'user',
            content: Array.isArray(step.content)
              ? step.content.map((c: any) => c.text || '').join('\n')
              : String(step.content || ''),
          }));
        } else {
          promptInput = opts.input
            .map((x: any) => (typeof x === 'string' ? x : JSON.stringify(x)))
            .join('\n');
        }
      } else {
        promptInput = String(opts.input || '');
      }

      const isJson = opts.response_format?.mime_type === 'application/json';
      const text = await callGroq(opts.system_instruction || '', promptInput, isJson);

      if (opts.stream) {
        return (async function* () {
          yield { event_type: 'step.delta', delta: { type: 'text', text } };
        })();
      }
      return { outputs: [{ text }], output_text: text, text };
    },
  },
} as any;

const mediaBetaAi = ai;

const mediaBetaAi = ai;


// --- Club Media Local Storage (.data/club_media/) with HMAC-signed URLs ---
const CLUB_MEDIA_DIR = path.resolve(__dirname, '.data', 'club_media');
const CLUB_MEDIA_SECRET_FILE = path.resolve(__dirname, '.data', '.media_secret');
fs.mkdirSync(CLUB_MEDIA_DIR, { recursive: true });

function loadOrCreateMediaSecret(): string {
  if (process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.length >= 16) {
    return process.env.MEDIA_SIGNING_SECRET;
  }
  try {
    if (fs.existsSync(CLUB_MEDIA_SECRET_FILE)) {
      const saved = fs.readFileSync(CLUB_MEDIA_SECRET_FILE, 'utf-8').trim();
      if (saved.length >= 32) return saved;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(CLUB_MEDIA_SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const CLUB_MEDIA_SECRET = loadOrCreateMediaSecret();
const VALID_MEDIA_ID_RE = /^[a-zA-Z0-9_\-]{6,100}$/;
const MAX_CLUB_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_CLUB_MIMES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/zip',
  'application/x-zip-compressed',
]);

interface StoredClubMediaMeta {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
}

function signClubMediaToken(assetId: string, ttlSec = 7200): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto
    .createHmac('sha256', CLUB_MEDIA_SECRET)
    .update(`${assetId}.${exp}`)
    .digest('base64url');
  return `${exp}.${sig}`;
}

function verifyClubMediaToken(assetId: string, token: string): boolean {
  if (!token || !VALID_MEDIA_ID_RE.test(assetId)) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  const sig = parts[1];
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000) || !sig) return false;
  const expected = crypto
    .createHmac('sha256', CLUB_MEDIA_SECRET)
    .update(`${assetId}.${exp}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function saveClubMediaBuffer(
  buffer: Buffer,
  name: string,
  mimeType: string,
  prefix = 'asset',
): StoredClubMediaMeta {
  const id = `${prefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = name.replace(/[\\/:*?"<>|\r\n]/g, '_').trim().slice(0, 160) || id;
  const meta: StoredClubMediaMeta = {
    id,
    name: cleanName,
    mimeType,
    size: buffer.length,
    createdAt: Date.now(),
  };
  fs.writeFileSync(path.join(CLUB_MEDIA_DIR, `${id}.bin`), buffer);
  fs.writeFileSync(path.join(CLUB_MEDIA_DIR, `${id}.meta.json`), JSON.stringify(meta), 'utf-8');
  return meta;
}

function readClubMediaMeta(assetId: string): StoredClubMediaMeta | null {
  if (!VALID_MEDIA_ID_RE.test(assetId)) return null;
  const metaPath = path.join(CLUB_MEDIA_DIR, `${assetId}.meta.json`);
  const binPath = path.join(CLUB_MEDIA_DIR, `${assetId}.bin`);
  if (!fs.existsSync(metaPath) || !fs.existsSync(binPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as StoredClubMediaMeta;
  } catch {
    return null;
  }
}

function buildSignedMediaUrl(assetId: string): string {
  return `/api/club/media/${encodeURIComponent(assetId)}?token=${encodeURIComponent(
    signClubMediaToken(assetId),
  )}`;
}

function formatGeminiErrorForUser(err: unknown, lang: 'uk' | 'ru', fallbackUk: string, fallbackRu: string): string {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : 0;
  const message = err instanceof Error ? err.message : String(err || '');
  const lower = message.toLowerCase();

  if (
    status === 402 ||
    message.includes('402') ||
    lower.includes('prepayment credits are depleted') ||
    lower.includes('prepayment') ||
    lower.includes('credits are depleted')
  ) {
    return lang === 'uk'
      ? 'На ключі Gemini закінчилися передплачені кредити (помилка 402). Поповніть баланс у Google AI Studio (aistudio.google.com/projects) або виберіть інший ключ у Settings > Secrets.'
      : 'На ключе Gemini закончились предоплаченные кредиты (ошибка 402). Пополните баланс в Google AI Studio (aistudio.google.com/projects) или выберите другой ключ в Settings > Secrets.';
  }
  if (
    status === 403 ||
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    message.includes('403')
  ) {
    return lang === 'uk'
      ? 'Перевірте коректність або тариф GEMINI_API_KEY у панелі Settings > Secrets.'
      : 'Проверьте корректность или тариф GEMINI_API_KEY в панели Settings > Secrets.';
  }
  if (
    status === 429 ||
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('429')
  ) {
    return lang === 'uk'
      ? 'Перевищено квоту запитів до ШІ. Спробуйте трохи пізніше або перевірте платний тариф ключа в Settings > Secrets.'
      : 'Превышена квота запросов к ИИ. Попробуйте чуть позже или проверьте платный тариф ключа в Settings > Secrets.';
  }
  return lang === 'uk' ? fallbackUk : fallbackRu;
}

// --- Server-side corporate knowledge core for AI Mentor grounding ---
const ROSLYNA_CORE_CONTEXT = `
О компании «Рослина Карпат»:
- Украинский производитель натуральных фитопрепаратов, диетических добавок, витаминов, аминокислот, фитосиропов, фитосвечей и натуральной косметики.
- Основатель: Олег Грицьків (вдохновлён семейной традицией своего деда-травника Михайла из Карпат). Более 17 лет на рынке.
- География: Львов, Львовская область и экологически чистые районы Карпат.
- Качество: сертифицированное производство по стандарту ISO 22000:2019 (система менеджмента безопасности пищевой продукции).
- Официальный сайт: roslynakarpat.com.ua.

Ключевые категории и популярные продукты:
1. Витамины, минералы, Омега-3: Omega-3 Gold Ocean, Vitamin D3 (Solar energy), Vitamin C+, Цинк (Zn), Селен (SE), Магний-Р.К.
2. Аминокислоты и Pro-серия: L-Карнитин Pro (энергия, контроль веса), L-Глютамин Pro (иммунитет, мозг, восстановление), L-Лизин Pro (противовирусная поддержка), Мелатонин Р.К. (здоровый сон), Грифон-Vege / 5-HTP (стрессоустойчивость, настроение).
3. Фитокомплексы для органов и систем: Гепатовіт Р.К. и Лецитин (печень), Антиревматин-M, Хондротин-Pro, Кальцимін (суставы, связки, кости), Ендокрин-М и Біо-йод organic (щитовидная железа), Клімаксин, Ледіанорм, Міо-Інозитол Pro (женское здоровье).
4. Иммунитет, противогрибковые и антипаразитарные: Фунгіцин, Дермісан, Гельмінтозин, Сироп Пижмо-часник, Цетрарія Карпатська (исландский мох), Антивірин, Імуностан.
5. Красота и уход: Колагенум-beauty, Біотин-beauty, Коензим-PRO, натуральные фитокрема и бальзамы.
6. Формы выпуска: фитокомплексы (таблетки/капсулы), фитосиропы, фитосвечи (вагинальные и ректальные профилактические), карпатские фиточаи и сборы.

Важное правило по продукции: ты даёшь информационную и консультационную поддержку по составам, профилактическому назначению и сочетаемости продуктов «Рослина Карпат», но НЕ ставишь медицинские диагнозы и НЕ отменяешь назначения врача. При острых состояниях, беременности или приёме лекарств всегда мягко рекомендуй проконсультироваться со специалистом.

Партнёрская программа и маркетинг-план U’life:
- Бесплатная регистрация через официальный сайт, региональный фитоцентр или реферальную ссылку наставника. Компания берёт на себя упаковку, логистику и доставку заказов.
- Основные термины:
  • ЛО (Личный объем) — личные закупки партнёра на свой номер за месяц.
  • ГО (Групповой объем) — общий товарооборот партнёра и всей его структуры за месяц.
- Источники дохода U’life (открытые официальные ориентиры):
  • Торговая маржа (розничный доход с прямых продаж): до 30% мгновенной прибыли.
  • Подарочная программа: поощрения и подарки с первого месяца активности.
  • Ежемесячная структурная премия за активность: от 8% до 32% (в зависимости от ГО и квалификации).
  • Основной командный бонус: от 15% до 20% от товарооборота структуры.
  • Лидерский бонус (наставничество): от 5% до 10% за выращивание самостоятельных лидеров.
  • Региональное представительство (для активных партнёров с ФЛП): открытие фирменного пункта/магазина «Рослина Карпат» в своём городе, поддержка на официальном сайте, доход от оборота представительства до 90% (с учётом операционных расходов и объёма).
  • Путешествия и признание: корпоративные поездки для топ-партнёров (Турция, Греция, Испания).
- При расчётах дохода всегда честно уточняй, что точная балльная сетка и актуальные условия начисления бонусов находятся в официальном документе маркетинг-плана U’life в партнёрском кабинете после регистрации, и приводи прозрачный ориентировочный расчёт.
`;

const MODE_INSTRUCTIONS: Record<string, string> = {
  business:
    'Сфокусируйся на стратегии бизнеса U’life, маркетинг-плане, расчёте ЛО/ГО, росте команды и открытии регионального представительства. Отвечай как опытный, спокойный, системный наставник.',
  products:
    'Сфокусируйся на подборе и объяснении фитокомплексов, витаминов, аминокислот и оздоровительных программ «Рослина Карпат». Помогай выстраивать комплексный подход (детокс, поддержка, восстановление) с напоминанием, что БАДы не заменяют врача.',
  onboarding:
    'Сфокусируйся на пошаговых первых шагах новичка: от бесплатной регистрации и личного знакомства с продуктом до первых 5–10 клиентов, ведения списка контактов и первых 30 дней в бизнесе. Давай конкретный чек-лист действий.',
  objections:
    'Помоги партнёру мягко, уважительно и без давления отрабатывать возражения клиентов и кандидатов («дорого», «я не умею продавать», «нет времени», «это пирамида?», «подумаю»). Давай готовые живые формулировки диалогов.',
};

// --- Closed Club Admin Passcode & Exclusive Content (Server-side only) ---
interface ExclusiveMaterial {
  id: string;
  title: string;
  type: 'training' | 'event' | 'playbook';
  dateLabel: string;
  format: string;
  summary: string;
  details: string;
  speaker?: string;
}

const DEFAULT_EXCLUSIVE_MATERIALS: ExclusiveMaterial[] = [
  {
    id: 'exc-retreat-carpathians',
    title: 'Лидерский выездной практикум «Карпатская высота»',
    type: 'event',
    dateLabel: '24–26 января 2027 · Карпаты / Львовская обл.',
    format: 'Офлайн-событие + закрытая трансляция',
    speaker: 'Топ-лидеры U’life и кураторы обучения',
    summary:
      'Трёхдневный интенсив для активных партнёров: разбор кейсов роста до уровня Директора и Діаманта, живая работа с позиционированием и планирование года.',
    details:
      'Программа включает: (1) Аудит структуры и поиск точек роста ГО; (2) Практикум по открытию и развитию Регионального Представительства; (3) Экскурсию по стандартам качества сырья; (4) Стратегическую сессию с личным планом на 90 дней. Подтверждение участия осуществляется через администратора.',
  },
  {
    id: 'exc-system-30',
    title: 'Закрытая методичка: «90 дней от первого заказа до команды»',
    type: 'playbook',
    dateLabel: 'Редакция 2027 · Внутренний стандарт',
    format: 'Пошаговый регламент и шаблоны',
    speaker: 'Наставнический совет U’life',
    summary:
      'Полный рабочий сценарий запуска новичка: план встреч, структура презентации U’life на 15 минут, скрипты повторных касаний и контроля ЛО/ГО.',
    details:
      'Блок 1 (Дни 1–14): выбор личной программы оздоровления, первые 3 истории результата, запуск рекомендаций в тёплом кругу. Блок 2 (Дни 15–45): системный контент в соцсетях без навязчивых продаж, проведение консультаций по здоровью, фиксация повторных клиентов. Блок 3 (Дни 46–90): подключение первых 3–5 партнёров, еженедельные планёрки, делегирование и выход на устойчивый структурный бонус.',
  },
  {
    id: 'exc-office-blueprint',
    title: 'Практический разбор: запуск Регионального Представительства',
    type: 'training',
    dateLabel: 'Закрытый воркшоп · Запись 75 мин',
    format: 'Конспект и финансовая модель',
    speaker: 'Администрация и руководители представительств',
    summary:
      'Как перейти от личных продаж к официальной офлайн-точке «Рослина Карпат» в своём городе: ФЛП, ассортиментная матрица, логистика и локальный трафик.',
    details:
      'Ключевые разделы разбора: критерии готовности партнёра к открытию пункта, расчёт стартового складского минимума (хиты: Omega-3 Gold Ocean, Vitamin D3 Solar energy, Цетрарія Карпатська, Гепатовіт Р.К., Антиревматин-M, Колагенум-beauty), организация клиентских дней и работа с базой официального сайта для удержания доходности представительства.',
  },
  {
    id: 'exc-online-mastermind',
    title: 'Ежемесячный мастермайнд по нутрициологии и продажам',
    type: 'event',
    dateLabel: 'Последний четверг месяца · 19:00',
    format: 'Закрытый онлайн-эфир с разбором вопросов',
    speaker: 'Приглашённый нутрициолог и бизнес-наставник',
    summary:
      'Разбор сложных клиентских запросов, правильное сочетание комплексов курсами (30–90 дней) и этичные методы сопровождения до результата.',
    details:
      'Перед эфиром участники направляют вопросы администратору. На встрече разбираем реальные кейсы без постановки диагнозов, учимся оформлять персональную карту сопровождения клиента и формировать повторные заказы через заботу и сервис.',
  },
];

const DEFAULT_EXCLUSIVE_MATERIALS_UK: ExclusiveMaterial[] = [
  {
    id: 'exc-retreat-carpathians',
    title: 'Лідерський виїзний практикум «Карпатська висота»',
    type: 'event',
    dateLabel: '24–26 січня 2027 · Карпати / Львівська обл.',
    format: 'Офлайн-подія + закрита трансляція',
    speaker: 'Топ-лідери U’life та куратори навчання',
    summary:
      'Триденний інтенсив для активних партнерів: розбір кейсів зростання до рівня Директора та Діаманта, жива робота з позиціонуванням і планування року.',
    details:
      'Програма включає: (1) Аудит структури й пошук точок зростання ГО; (2) Практикум із відкриття та розвитку Регіонального Представництва; (3) Екскурсію стандартами якості сировини; (4) Стратегічну сесію з особистим планом на 90 днів. Підтвердження участі здійснюється через адміністратора.',
  },
  {
    id: 'exc-system-30',
    title: 'Закрита методичка: «90 днів від першого замовлення до команди»',
    type: 'playbook',
    dateLabel: 'Редакція 2027 · Внутрішній стандарт',
    format: 'Покроковий регламент і шаблони',
    speaker: 'Наставницька рада U’life',
    summary:
      'Повний робочий сценарій запуску новачка: план зустрічей, структура презентації U’life на 15 хвилин, скрипти повторних контактів і контролю ЛО/ГО.',
    details:
      'Блок 1 (Дні 1–14): вибір особистої програми оздоровлення, перші 3 історії результату, запуск рекомендацій у теплому колі. Блок 2 (Дні 15–45): системний контент у соцмережах без нав’язливих продажів, проведення консультацій зі здоров’я, фіксація повторних клієнтів. Блок 3 (Дні 46–90): підключення перших 3–5 партнерів, щотижневі планерки, делегування та вихід на сталий структурний бонус.',
  },
  {
    id: 'exc-office-blueprint',
    title: 'Практичний розбір: запуск Регіонального Представництва',
    type: 'training',
    dateLabel: 'Закритий воркшоп · Запис 75 хв',
    format: 'Конспект і фінансова модель',
    speaker: 'Адміністрація та керівники представництв',
    summary:
      'Як перейти від особистих продажів до офіційної офлайн-точки «Рослина Карпат» у своєму місті: ФОП, асортиментна матриця, логістика та локальний трафік.',
    details:
      'Ключові розділи розбору: критерії готовності партнера до відкриття пункту, розрахунок стартового складського мінімуму (хіти: Omega-3 Gold Ocean, Vitamin D3 Solar energy, Цетрарія Карпатська, Гепатовіт Р.К., Антиревматин-M, Колагенум-beauty), організація клієнтських днів і робота з базою офіційного сайту для утримання прибутковості представництва.',
  },
  {
    id: 'exc-online-mastermind',
    title: 'Щомісячний мастермайнд із нутриціології та продажів',
    type: 'event',
    dateLabel: 'Останній четвер місяця · 19:00',
    format: 'Закритий онлайн-ефір із розбором запитань',
    speaker: 'Запрошений нутриціолог і бізнес-наставник',
    summary:
      'Розбір складних клієнтських запитів, правильне поєднання комплексів курсами (30–90 днів) та етичні методи супроводу до результату.',
    details:
      'Перед ефіром учасники надсилають запитання адміністратору. На зустрічі розбираємо реальні кейси без постановки діагнозів, вчимося оформлювати персональну карту супроводу клієнта та формувати повторні замовлення через турботу й сервіс.',
  },
];

const defaultIds = new Set(DEFAULT_EXCLUSIVE_MATERIALS.map((item) => item.id));
const defaultUkById = new Map(DEFAULT_EXCLUSIVE_MATERIALS_UK.map((item) => [item.id, item]));
const defaultRuById = new Map(DEFAULT_EXCLUSIVE_MATERIALS.map((item) => [item.id, item]));
const DELETED_STARTERS_FILE = path.resolve(__dirname, '.data', 'club_deleted_starters.json');

function loadDeletedStarterIds(): Set<string> {
  try {
    if (!fs.existsSync(DELETED_STARTERS_FILE)) return new Set();
    const raw = JSON.parse(fs.readFileSync(DELETED_STARTERS_FILE, 'utf-8')) as unknown;
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.filter((id): id is string => typeof id === 'string' && defaultIds.has(id)));
  } catch {
    return new Set();
  }
}

function saveDeletedStarterIds(ids: Set<string>): void {
  const dir = path.dirname(DELETED_STARTERS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const clean = Array.from(ids).filter((id) => defaultIds.has(id));
  fs.writeFileSync(DELETED_STARTERS_FILE, JSON.stringify(clean, null, 2), 'utf-8');
}

// --- Firebase Config & Server-Side Admin Verification (Zero IAM required) ---
interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
}

let fbConfig: FirebaseClientConfig | null = null;
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Partial<FirebaseClientConfig>;
    if (raw.projectId && raw.firestoreDatabaseId && raw.apiKey) {
      fbConfig = {
        projectId: raw.projectId,
        firestoreDatabaseId: raw.firestoreDatabaseId,
        apiKey: raw.apiKey,
      };
    }
  }
} catch (err) {
  console.warn('Could not load firebase-applet-config.json:', err);
}

const ADMIN_EMAIL = 'vorzeltolik@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Failed to fetch Google public certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlSec = maxAgeMatch ? Math.min(3600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = { certs, expiresAt: now + ttlSec * 1000 };
  return certs;
}

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken | null> {
  if (!fbConfig || !idToken || idToken.length > 8192) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string;
    exp?: number;
    iat?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf-8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf-8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  let certs: Record<string, string>;
  try {
    certs = await getGooglePublicCerts();
  } catch {
    return null;
  }
  const cert = certs[header.kid];
  if (!cert) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(cert, base64UrlToBuffer(sigB64));
  if (!signatureValid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://securetoken.google.com/${fbConfig.projectId}`) return null;
  if (payload.aud !== fbConfig.projectId) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: payload.email_verified === true,
  };
}

function extractAdminIdToken(req: Request): string {
  const customHeader = req.headers['x-admin-id-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

async function requireFirebaseAdmin(req: Request, res: Response, next: NextFunction) {
  const idToken = extractAdminIdToken(req);
  if (!idToken) {
    res.status(401).json({ error: 'Потрібна авторизація адміністратора.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified) {
    res.status(401).json({ error: 'Недійсний або прострочений токен авторизації.' });
    return;
  }
  if (!verified.emailVerified || verified.email.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
    res.status(403).json({ error: 'Дія дозволена лише адміністратору.' });
    return;
  }
  next();
}

// --- Server-Side Authoritative Reader for Admin Chat Settings & Published Knowledge Base ---
interface ServerChatSettings {
  systemPrompt: string;
  coreContextOverride: string;
  modeBusiness: string;
  modeProducts: string;
  modeOnboarding: string;
  modeObjections: string;
  disclaimerTextUk: string;
  disclaimerTextRu: string;
  usePublishedKnowledgeBase: boolean;
  responseLanguagePolicy: 'follow_ui' | 'force_uk' | 'force_ru' | 'match_user';
}

interface ServerKbDoc {
  title: string;
  category: string;
  content: string;
}

const DEFAULT_SERVER_CHAT_SETTINGS: ServerChatSettings = {
  systemPrompt: '',
  coreContextOverride: '',
  modeBusiness: '',
  modeProducts: '',
  modeOnboarding: '',
  modeObjections: '',
  disclaimerTextUk: '',
  disclaimerTextRu: '',
  usePublishedKnowledgeBase: true,
  responseLanguagePolicy: 'follow_ui',
};

type FirestoreValue = {
  stringValue?: string;
  booleanValue?: boolean;
};

function getFsString(fields: Record<string, FirestoreValue> | undefined, key: string, maxLen: number): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function getFsBool(fields: Record<string, FirestoreValue> | undefined, key: string, fallback: boolean): boolean {
  const val = fields?.[key]?.booleanValue;
  return typeof val === 'boolean' ? val : fallback;
}

const ADMIN_DATA_CACHE_TTL_MS = 10_000;
let serverAdminDataCache: {
  settings: ServerChatSettings;
  articles: ServerKbDoc[];
  expiresAt: number;
} | null = null;

function invalidateAdminDataCache() {
  serverAdminDataCache = null;
}

async function fetchAuthoritativeChatContext(): Promise<{
  settings: ServerChatSettings;
  articles: ServerKbDoc[];
}> {
  const now = Date.now();
  if (serverAdminDataCache && now < serverAdminDataCache.expiresAt) {
    return {
      settings: serverAdminDataCache.settings,
      articles: serverAdminDataCache.articles,
    };
  }

  let settings: ServerChatSettings = { ...DEFAULT_SERVER_CHAT_SETTINGS };
  let articles: ServerKbDoc[] = [];

  if (fbConfig) {
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbConfig.projectId,
    )}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents`;

    const [settingsRes, kbRes] = await Promise.allSettled([
      fetch(`${baseUrl}/app_settings/chat_config?key=${encodeURIComponent(fbConfig.apiKey)}`),
      fetch(`${baseUrl}:runQuery?key=${encodeURIComponent(fbConfig.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'knowledge_base' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isPublished' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 20,
          },
        }),
      }),
    ]);

    if (settingsRes.status === 'fulfilled' && settingsRes.value.ok) {
      try {
        const docJson = (await settingsRes.value.json()) as {
          fields?: Record<string, FirestoreValue>;
        };
        const fields = docJson.fields;
        const rawPolicy = getFsString(fields, 'responseLanguagePolicy', 20);
        const policy: ServerChatSettings['responseLanguagePolicy'] =
          rawPolicy === 'force_uk' ||
          rawPolicy === 'force_ru' ||
          rawPolicy === 'match_user' ||
          rawPolicy === 'follow_ui'
            ? rawPolicy
            : 'follow_ui';
        settings = {
          systemPrompt: getFsString(fields, 'systemPrompt', 6000),
          coreContextOverride: getFsString(fields, 'coreContextOverride', 12000),
          modeBusiness: getFsString(fields, 'modeBusiness', 2000),
          modeProducts: getFsString(fields, 'modeProducts', 2000),
          modeOnboarding: getFsString(fields, 'modeOnboarding', 2000),
          modeObjections: getFsString(fields, 'modeObjections', 2000),
          disclaimerTextUk: getFsString(fields, 'disclaimerTextUk', 400),
          disclaimerTextRu: getFsString(fields, 'disclaimerTextRu', 400),
          usePublishedKnowledgeBase: getFsBool(fields, 'usePublishedKnowledgeBase', true),
          responseLanguagePolicy: policy,
        };
      } catch {
        // fallback to defaults
      }
    }

    if (kbRes.status === 'fulfilled' && kbRes.value.ok) {
      try {
        const rows = (await kbRes.value.json()) as Array<{
          document?: { fields?: Record<string, FirestoreValue> };
        }>;
        articles = rows
          .map((row) => row.document?.fields)
          .filter((f): f is Record<string, FirestoreValue> => Boolean(f))
          .map((f) => ({
            title: getFsString(f, 'title', 160),
            category: getFsString(f, 'category', 60),
            content: getFsString(f, 'content', 4000),
          }))
          .filter((a) => a.title && a.content);
      } catch {
        // fallback to empty list
      }
    }
  }

  serverAdminDataCache = {
    settings,
    articles,
    expiresAt: now + ADMIN_DATA_CACHE_TTL_MS,
  };

  return { settings, articles };
}

// --- Express setup ---
const app = express();
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Admin endpoint to immediately invalidate server cache after saving KB or chat settings
app.post('/api/admin/cache-refresh', requireFirebaseAdmin, (_req, res) => {
  invalidateAdminDataCache();
  res.json({ ok: true });
});

// --- Club Materials («Клуб Здорових і Багатих») ---
// Protected by Firebase ID token + Firestore club_requests/{uid}.status === 'approved' (or Admin)
async function checkClubMembershipViaUserToken(uid: string, idToken: string): Promise<boolean> {
  if (!fbConfig) return false;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbConfig.projectId,
  )}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents/club_requests/${encodeURIComponent(
    uid,
  )}?key=${encodeURIComponent(fbConfig.apiKey)}`;
  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return false;
    const docJson = (await resp.json()) as {
      fields?: { status?: { stringValue?: string } };
    };
    return docJson.fields?.status?.stringValue === 'approved';
  } catch {
    return false;
  }
}

app.get('/api/club/materials', async (req, res) => {
  const authHeader = req.headers.authorization;
  const idToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({
      error: 'Увійдіть через Google, щоб перевірити доступ до Клубу Здорових і Багатих.',
    });
    return;
  }

  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Недійсний токен авторизації.' });
    return;
  }

  const isAdminCaller = verified.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  if (!isAdminCaller) {
    const approved = await checkClubMembershipViaUserToken(verified.uid, idToken);
    if (!approved) {
      res.status(403).json({
        error:
          'Доступ до Клубу Здорових і Багатих надається лише після підтвердження адміністратора.',
      });
      return;
    }
  }

  const lang = req.query.lang === 'ru' ? 'ru' : 'uk';
  const deletedSet = loadDeletedStarterIds();
  const baseList =
    lang === 'uk'
      ? Array.from(defaultUkById.values())
      : Array.from(defaultRuById.values());
  const materials = baseList.filter((item) => !deletedSet.has(item.id));
  res.json({ materials, deletedStarterCount: deletedSet.size });
});

app.post('/api/club/materials/starter/delete', requireFirebaseAdmin, (req, res) => {
  const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
  const deletedSet = loadDeletedStarterIds();
  let added = 0;
  for (const id of rawIds) {
    if (typeof id === 'string' && defaultIds.has(id) && !deletedSet.has(id)) {
      deletedSet.add(id);
      added += 1;
    }
  }
  if (added > 0) {
    saveDeletedStarterIds(deletedSet);
  }
  res.json({ ok: true, deletedIds: Array.from(deletedSet), deletedStarterCount: deletedSet.size });
});

app.post('/api/club/materials/starter/restore', requireFirebaseAdmin, (_req, res) => {
  saveDeletedStarterIds(new Set());
  res.json({ ok: true, deletedStarterCount: 0 });
});

// Middleware: allow either Admin or verified approved Club member
async function requireClubMemberOrAdmin(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const idToken =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ error: 'Потрібна авторизація через Google.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(idToken);
  if (!verified || !verified.emailVerified) {
    res.status(401).json({ error: 'Недійсний токен авторизації.' });
    return;
  }
  if (verified.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
    next();
    return;
  }
  const approved = await checkClubMembershipViaUserToken(verified.uid, idToken);
  if (!approved) {
    res.status(403).json({
      error: 'Доступ до матеріалів Клубу надається лише після схвалення адміністратора.',
    });
    return;
  }
  next();
}

// --- Club Media Upload, Signed URL Minting, Streaming/Download, and Deletion ---
app.post(
  '/api/club/media/upload',
  express.json({ limit: '38mb' }),
  requireFirebaseAdmin,
  (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

    if (!rawName || !mimeType || !base64Data) {
      res.status(400).json({ error: 'Передано неповні дані файлу.' });
      return;
    }
    if (!ALLOWED_CLUB_MIMES.has(mimeType)) {
      res.status(400).json({ error: `Непідтримуваний тип файлу: ${mimeType}` });
      return;
    }
    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length <= 0 || buffer.length > MAX_CLUB_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Розмір файлу має бути від 1 Б до 25 МБ.' });
      return;
    }
    try {
      const meta = saveClubMediaBuffer(buffer, rawName, mimeType, 'file');
      res.json({
        id: meta.id,
        name: meta.name,
        mimeType: meta.mimeType,
        size: meta.size,
        signedUrl: buildSignedMediaUrl(meta.id),
      });
    } catch (err) {
      console.error('Club media upload error:', err);
      res.status(500).json({ error: 'Не вдалося зберегти файл на сервері.' });
    }
  },
);

app.post('/api/club/media/sign', requireClubMemberOrAdmin, (req, res) => {
  const rawIds = Array.isArray(req.body?.assetIds) ? req.body.assetIds : [];
  const urls: Record<string, string> = {};
  for (const id of rawIds.slice(0, 60)) {
    if (typeof id === 'string' && VALID_MEDIA_ID_RE.test(id)) {
      const meta = readClubMediaMeta(id);
      if (meta) {
        urls[id] = buildSignedMediaUrl(id);
      }
    }
  }
  res.json({ urls });
});

app.get('/api/club/media/:id', async (req, res) => {
  const assetId = String(req.params.id || '');
  if (!VALID_MEDIA_ID_RE.test(assetId)) {
    res.status(400).json({ error: 'Некоректний ідентифікатор файлу.' });
    return;
  }

  // Authorize either via valid HMAC ?token=... or via Firebase Bearer token
  let authorized = false;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  if (queryToken && verifyClubMediaToken(assetId, queryToken)) {
    authorized = true;
  } else {
    const authHeader = req.headers.authorization;
    const idToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (idToken) {
      const verified = await verifyFirebaseIdToken(idToken);
      if (verified && verified.emailVerified) {
        if (verified.email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
          authorized = true;
        } else {
          authorized = await checkClubMembershipViaUserToken(verified.uid, idToken);
        }
      }
    }
  }

  if (!authorized) {
    res.status(403).json({ error: 'Доступ до медіафайлу заборонено.' });
    return;
  }

  const meta = readClubMediaMeta(assetId);
  if (!meta) {
    res.status(404).json({ error: 'Файл не знайдено.' });
    return;
  }
  const binPath = path.join(CLUB_MEDIA_DIR, `${assetId}.bin`);
  const totalSize = meta.size;

  res.setHeader('Content-Type', meta.mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  if (req.query.download === '1') {
    const asciiFallback = meta.name.replace(/[^\x20-\x7E]/g, '_') || 'download';
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(meta.name)}`,
    );
  }

  const range = req.headers.range;
  if (range && meta.mimeType.startsWith('video/')) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = Number(parts[0]);
    const end = parts[1] ? Number(parts[1]) : totalSize - 1;
    if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end < totalSize && start <= end) {
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(binPath, { start, end }).pipe(res);
      return;
    }
  }

  res.setHeader('Content-Length', String(totalSize));
  fs.createReadStream(binPath).pipe(res);
});

app.delete('/api/club/media/:id', requireFirebaseAdmin, (req, res) => {
  const assetId = String(req.params.id || '');
  if (!VALID_MEDIA_ID_RE.test(assetId)) {
    res.status(400).json({ error: 'Некоректний ідентифікатор файлу.' });
    return;
  }
  try {
    const metaPath = path.join(CLUB_MEDIA_DIR, `${assetId}.meta.json`);
    const binPath = path.join(CLUB_MEDIA_DIR, `${assetId}.bin`);
    if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
    if (fs.existsSync(binPath)) fs.unlinkSync(binPath);
    res.json({ ok: true });
  } catch (err) {
    console.error('Club media delete error:', err);
    res.status(500).json({ error: 'Не вдалося видалити файл.' });
  }
});

// --- Admin-Only AI Creative Studio for Club Library ---
// 1) Article draft generation (gemini-helium, structured JSON)
app.post('/api/club/ai/article', requireFirebaseAdmin, async (req, res) => {
  const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY не найден. Проверьте Settings > Secrets.' });
    return;
  }
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 600) : '';
  const audience = typeof req.body?.audience === 'string' ? req.body.audience.trim().slice(0, 300) : '';
  const tone = typeof req.body?.tone === 'string' ? req.body.tone.trim().slice(0, 200) : '';
  if (!topic) {
    res.status(400).json({
      error: lang === 'uk' ? 'Вкажіть тему статті.' : 'Укажите тему статьи.',
    });
    return;
  }

  try {
    const { articles } = await fetchAuthoritativeChatContext();
    const kbSnippet = articles
      .slice(0, 5)
      .map((a) => `### ${a.title}\n${a.content.slice(0, 1000)}`)
      .join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: [
        `Тема статьи/материала: ${topic}`,
        audience ? `Целевая аудитория: ${audience}` : '',
        tone ? `Стиль подачи: ${tone}` : '',
        lang === 'uk'
          ? 'Напиши всю статью грамотным украинским языком.'
          : 'Напиши всю статью грамотным русским языком.',
      ]
        .filter(Boolean)
        .join('\n'),
      system_instruction: [
        'Ты — опытный редактор и наставник закрытого «Клуба Здоровых и Богатых» бренда «Рослина Карпат» (партнёрская программа U’life).',
        'Создавай структурированные, тёплые, практичные статьи в формате Markdown (заголовки ##, списки, практические шаги, короткие абзацы).',
        'Никогда не ставь медицинские диагнозы и не обещай гарантированный доход — делай акцент на профилактике, сервисе и системной работе.',
        ROSLYNA_CORE_CONTEXT,
        kbSnippet ? `Материалы базы знаний:\n${kbSnippet}` : '',
        'Обязательно предложи точный, живописный промпт для обложки (imagePrompt) на английском языке и короткий промпт для видеоролика (videoPrompt) на английском языке в эстетике Карпат, натуральных трав и спокойного благополучия.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            format: { type: 'string' },
            bodyMarkdown: { type: 'string' },
            imagePrompt: { type: 'string' },
            videoPrompt: { type: 'string' },
          },
          required: ['title', 'summary', 'format', 'bodyMarkdown', 'imagePrompt', 'videoPrompt'],
        },
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawJson) as Record<string, string>;
    res.json({
      title: String(parsed.title || topic).slice(0, 160),
      summary: String(parsed.summary || '').slice(0, 400),
      format: String(parsed.format || (lang === 'uk' ? 'Стаття Клубу' : 'Статья Клуба')).slice(0, 100),
      bodyMarkdown: String(parsed.bodyMarkdown || '').slice(0, 19500),
      imagePrompt: String(parsed.imagePrompt || '').slice(0, 600),
      videoPrompt: String(parsed.videoPrompt || '').slice(0, 600),
    });
  } catch (err) {
    console.error('Club AI article error:', err);
    res.status(500).json({
      error: formatGeminiErrorForUser(
        err,
        lang,
        'Не вдалося згенерувати статтю. Спробуйте ще раз.',
        'Не удалось сгенерировать статью. Попробуйте ещё раз.',
      ),
    });
  }
});

// 2) Image generation (gemini-3.1-flash-lite-image)
app.post('/api/club/ai/image', requireFirebaseAdmin, async (req, res) => {
  const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY не найден. Проверьте Settings > Secrets.' });
    return;
  }
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1000) : '';
  const rawRatio = typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '16:9';
  const aspectRatio: '16:9' | '1:1' | '4:3' | '9:16' =
    rawRatio === '1:1' || rawRatio === '4:3' || rawRatio === '9:16' ? rawRatio : '16:9';

  if (!prompt) {
    res.status(400).json({
      error: lang === 'uk' ? 'Опишіть зображення.' : 'Опишите изображение.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: lang === 'uk' ? 'Модель не повернула зображення.' : 'Модель не вернула изображение.',
      });
      return;
    }

    const mimeType = img.mime_type || 'image/png';
    const ext = mimeType.includes('jpeg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    const buffer = Buffer.from(img.data, 'base64');
    const meta = saveClubMediaBuffer(buffer, `club-image-${Date.now()}.${ext}`, mimeType, 'img');
    const signedUrl = buildSignedMediaUrl(meta.id);
    res.json({
      assetId: meta.id,
      name: meta.name,
      mimeType: meta.mimeType,
      size: meta.size,
      signedUrl,
      previewDataUrl: `data:${mimeType};base64,${img.data}`,
    });
  } catch (err) {
    console.error('Club AI image error:', err);
    res.status(500).json({
      error: formatGeminiErrorForUser(
        err,
        lang,
        'Не вдалося згенерувати картинку. Перевірте тариф ключа Gemini.',
        'Не удалось сгенерировать картинку. Проверьте тариф ключа Gemini.',
      ),
    });
  }
});

// 3) Presentation deck generation (gemini-helium, structured JSON slides)
app.post('/api/club/ai/presentation', requireFirebaseAdmin, async (req, res) => {
  const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY не найден. Проверьте Settings > Secrets.' });
    return;
  }
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 600) : '';
  const audience = typeof req.body?.audience === 'string' ? req.body.audience.trim().slice(0, 300) : '';
  const rawCount = Number(req.body?.slideCount);
  const slideCount = Number.isFinite(rawCount) ? Math.max(4, Math.min(12, Math.round(rawCount))) : 7;

  if (!topic) {
    res.status(400).json({
      error: lang === 'uk' ? 'Вкажіть тему презентації.' : 'Укажите тему презентации.',
    });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: [
        `Создай структуру презентации ровно из ${slideCount} слайдов.`,
        `Тема презентации: ${topic}`,
        audience ? `Аудитория: ${audience}` : '',
        lang === 'uk'
          ? 'Весь текст слайдів і нотаток спікера напиши грамотною українською мовою.'
          : 'Весь текст слайдов и заметок спикера напиши грамотным русским языком.',
      ]
        .filter(Boolean)
        .join('\n'),
      system_instruction: [
        'Ты — методолог презентаций закрытого «Клуба Здоровых и Богатых» («Рослина Карпат», U’life).',
        'Каждый слайд должен иметь ёмкий заголовок, 3–5 коротких, конкретных буллетов (без воды, по 10–18 слов) и краткую подсказку спикеру (speakerNotes).',
        ROSLYNA_CORE_CONTEXT,
      ].join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            slides: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  bullets: { type: 'array', items: { type: 'string' } },
                  speakerNotes: { type: 'string' },
                },
                required: ['title', 'bullets', 'speakerNotes'],
              },
            },
          },
          required: ['title', 'summary', 'slides'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      title?: string;
      summary?: string;
      slides?: Array<{ title?: string; bullets?: string[]; speakerNotes?: string }>;
    };

    const slides = (Array.isArray(parsed.slides) ? parsed.slides : [])
      .slice(0, 15)
      .map((s) => ({
        title: String(s.title || '').trim().slice(0, 180),
        bullets: (Array.isArray(s.bullets) ? s.bullets : [])
          .map((b) => String(b || '').trim().slice(0, 320))
          .filter(Boolean)
          .slice(0, 8),
        speakerNotes: String(s.speakerNotes || '').trim().slice(0, 1200),
      }))
      .filter((s) => s.title.length > 0);

    res.json({
      title: String(parsed.title || topic).slice(0, 160),
      summary: String(parsed.summary || '').slice(0, 400),
      slides,
    });
  } catch (err) {
    console.error('Club AI presentation error:', err);
    res.status(500).json({
      error: formatGeminiErrorForUser(
        err,
        lang,
        'Не вдалося згенерувати презентацію. Спробуйте ще раз.',
        'Не удалось сгенерировать презентацию. Попробуйте ещё раз.',
      ),
    });
  }
});

// 4) Video generation (gemini-omni-1.2-flash via mediaBetaAi v1beta)
app.post('/api/club/ai/video', requireFirebaseAdmin, async (req, res) => {
  const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'GEMINI_API_KEY не найден. Проверьте Settings > Secrets.' });
    return;
  }
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1000) : '';
  const aspectRatio: '16:9' | '9:16' = req.body?.aspectRatio === '9:16' ? '9:16' : '16:9';
  const rawDur = typeof req.body?.duration === 'string' ? req.body.duration : '6s';
  const duration: '4s' | '6s' | '8s' | '10s' =
    rawDur === '4s' || rawDur === '8s' || rawDur === '10s' ? rawDur : '6s';

  if (!prompt) {
    res.status(400).json({
      error: lang === 'uk' ? 'Опишіть сценарій відео.' : 'Опишите сценарий видео.',
    });
    return;
  }

  try {
    const interaction = await mediaBetaAi.interactions.create(
      {
        model: 'gemini-omni-1.2-flash',
        input: prompt,
        background: false,
        store: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: aspectRatio,
          duration,
          resolution: '720p',
        },
      },
      { timeout: 300_000 },
    );

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer;
    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, 'base64');
    } else if (videoPart?.uri) {
      const parsedUri = new URL(videoPart.uri);
      if (
        parsedUri.protocol !== 'https:' ||
        parsedUri.hostname !== 'generativelanguage.googleapis.com'
      ) {
        throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
      }
      const upstream = await fetch(parsedUri, {
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      });
      if (!upstream.ok) {
        throw new Error(`Video download failed: HTTP ${upstream.status}`);
      }
      videoBuffer = Buffer.from(await upstream.arrayBuffer());
    } else {
      throw new Error(`No video output returned (status: ${interaction.status ?? 'unknown'})`);
    }

    const mimeType = videoPart?.mime_type || 'video/mp4';
    const meta = saveClubMediaBuffer(videoBuffer, `club-video-${Date.now()}.mp4`, mimeType, 'vid');
    res.json({
      assetId: meta.id,
      name: meta.name,
      mimeType: meta.mimeType,
      size: meta.size,
      signedUrl: buildSignedMediaUrl(meta.id),
    });
  } catch (err) {
    console.error('Club AI video error:', err);
    res.status(500).json({
      error: formatGeminiErrorForUser(
        err,
        lang,
        'Не вдалося згенерувати відео. Переконайтеся, що обрано платний ключ Gemini та повторіть спробу.',
        'Не удалось сгенерировать видео. Убедитесь, что выбран платный ключ Gemini, и повторите попытку.',
      ),
    });
  }
});

// --- AI Consultant & Business Mentor (Streaming SSE via Gemini Interactions API) ---
interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

app.post('/api/chat', async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: 'Ключ GEMINI_API_KEY не найден. Проверьте настройки Settings > Secrets.',
    });
    return;
  }

  const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
  const modeKey = typeof req.body?.mode === 'string' && req.body.mode in MODE_INSTRUCTIONS
    ? req.body.mode
    : 'business';

  const sanitizedMessages: ChatMessageInput[] = rawMessages
    .slice(-14)
    .filter((m: unknown): m is ChatMessageInput => {
      if (!m || typeof m !== 'object') return false;
      const obj = m as Record<string, unknown>;
      return (obj.role === 'user' || obj.role === 'assistant') && typeof obj.text === 'string' && obj.text.trim().length > 0;
    })
    .map((m: ChatMessageInput) => ({
      role: m.role,
      text: m.text.trim().slice(0, 4000),
    }));

  if (sanitizedMessages.length === 0 || sanitizedMessages[sanitizedMessages.length - 1].role !== 'user') {
    res.status(400).json({
      error: lang === 'uk' ? 'Введіть запитання для ШІ-наставника.' : 'Введите вопрос для ИИ-наставника.',
    });
    return;
  }

  // Strictly ignore any client-supplied extraSources or system instructions.
  // Always load authoritative admin-managed chat settings and published KB from Firestore.
  const { settings, articles } = await fetchAuthoritativeChatContext();

  let langRule: string;
  if (settings.responseLanguagePolicy === 'force_uk') {
    langRule =
      'ОБОВ’ЯЗКОВА ВКАЗІВКА АДМІНІСТРАТОРА: відповідай ЗАВЖДИ виключно грамотною українською мовою, незалежно від мови запитання.';
  } else if (settings.responseLanguagePolicy === 'force_ru') {
    langRule =
      'ОБЯЗАТЕЛЬНОЕ УКАЗАНИЕ АДМИНИСТРАТОРА: отвечай ВСЕГДА исключительно грамотным русским языком, независимо от языка вопроса.';
  } else if (settings.responseLanguagePolicy === 'match_user') {
    langRule =
      'Отвечай на том же языке, на котором написано последнее сообщение пользователя (украинском или русском).';
  } else {
    langRule =
      lang === 'uk'
        ? 'Основна мова інтерфейсу — УКРАЇНСЬКА. Відповідай природною, грамотною українською мовою (якщо користувач сам явно пише російською — відповідай російською).'
        : 'Основной язык интерфейса — РУССКИЙ. Отвечай естественным, грамотным русским языком (если пользователь сам явно пишет на украинском — отвечай на украинском).';
  }

  const modeCustomMap: Record<string, string> = {
    business: settings.modeBusiness,
    products: settings.modeProducts,
    onboarding: settings.modeOnboarding,
    objections: settings.modeObjections,
  };
  const activeModeInstruction = modeCustomMap[modeKey] || MODE_INSTRUCTIONS[modeKey];

  const kbContextParts: string[] = [];
  if (settings.usePublishedKnowledgeBase && articles.length > 0) {
    let charBudget = 24000;
    for (const art of articles) {
      if (kbContextParts.length >= 10 || charBudget <= 0) break;
      const chunk = `### [${art.category}] ${art.title}\n${art.content.slice(0, Math.min(4000, charBudget))}`;
      kbContextParts.push(chunk);
      charBudget -= chunk.length;
    }
  }
  const knowledgeText = kbContextParts.join('\n\n');

  const systemInstruction = [
    'Ты — официальный стиль-наставник, ИИ-консультант и личный помощник по бизнесу U’life и натуральной продукции украинского бренда «Рослина Карпат».',
    langRule,
    'Стиль общения: тёплый, спокойный, уважительный, конкретный, без агрессивных продаж, без канцелярита и без пустых обещаний лёгких денег.',
    'Структурируй ответы аккуратным Markdown: короткие абзацы, списки шагов, таблицы при сравнении или расчётах.',
    settings.systemPrompt
      ? `ОБЯЗАТЕЛЬНЫЕ УКАЗАНИЯ АДМИНИСТРАТОРА (высший приоритет, строго соблюдай при каждом ответе):\n${settings.systemPrompt}`
      : '',
    'Режим текущей консультации: ' + activeModeInstruction,
    ROSLYNA_CORE_CONTEXT,
    settings.coreContextOverride
      ? `\nДополнительный корпоративный контекст от администратора:\n${settings.coreContextOverride}`
      : '',
    knowledgeText
      ? `\nОпубликованные администратором материалы корпоративной базы знаний (используй в приоритете при ответе):\n${knowledgeText}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  // Build stateless multi-turn input blocks for Interactions API (always starting with a user turn)
  const firstUserIdx = sanitizedMessages.findIndex((m) => m.role === 'user');
  const trimmedMessages = firstUserIdx >= 0 ? sanitizedMessages.slice(firstUserIdx) : sanitizedMessages;
  const inputSteps = trimmedMessages.map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.text }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.text }] }
  );

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const stream = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: inputSteps,
      system_instruction: systemInstruction,
      stream: true,
      store: false,
    });

    let emittedText = false;
    for await (const event of stream) {
      if (event.event_type === 'error') {
        throw new Error('Gemini stream returned an error event.');
      }
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        emittedText = true;
        sendEvent({ type: 'delta', text: event.delta.text });
      }
    }
    if (!emittedText) {
      throw new Error('Gemini stream completed with empty response.');
    }
    sendEvent({ type: 'done' });
  } catch (err: unknown) {
    console.error('Gemini API error:', err);
    const userFriendly = formatGeminiErrorForUser(
      err,
      lang,
      'Не вдалося отримати відповідь від ШІ-наставника. Спробуйте повторити запит.',
      'Не удалось получить ответ от ИИ-наставника. Попробуйте повторить запрос.',
    );
    sendEvent({ type: 'error', error: userFriendly });
  } finally {
    res.end();
  }
});

// Mount Vite in development or serve built dist/ in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Рослина Карпат сервер запущен на http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
