import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGroqApiKey(): string {
  return (process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

async function callGroq(
  systemInstruction: string,
  userPrompt: string | Array<{ role: string; content: string }>,
  jsonMode = false,
): Promise<string> {
  const apiKey = getGroqApiKey();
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

  const groqUrl = 'https://groq.com';
  const resp = await fetch(groqUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      messages,
      temperature: 0.15,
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
  extractedText?: string;
}

function extractReadableTextFromBuffer(buffer: Buffer, mimeType: string, fileName: string): string {
  const lowerName = fileName.toLowerCase();
  // Direct text files
  if (
    mimeType.startsWith('text/') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.csv')
  ) {
    return buffer.toString('utf-8').replace(/\u0000/g, '').trim().slice(0, 18000);
  }
  // Extract readable UTF-8 / XML text blocks from DOCX/PPTX/XLSX/PDF raw stream if uncompressed strings exist
  const rawStr = buffer.toString('utf-8');
  const xmlMatches = rawStr.match(/<a:t[^>]*>([^<]+)<\/a:t>|<w:t[^>]*>([^<]+)<\/w:t>/g);
  if (xmlMatches && xmlMatches.length > 0) {
    const cleaned = xmlMatches
      .map((tag) => tag.replace(/<[^>]+>/g, '').trim())
      .filter(Boolean)
      .join(' ');
    if (cleaned.length > 40) return cleaned.slice(0, 18000);
  }
  return '';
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
  manualExtractedText = '',
): StoredClubMediaMeta {
  const id = `${prefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const cleanName = name.replace(/[\\/:*?"<>|\r\n]/g, '_').trim().slice(0, 160) || id;
  const extractedText = (
    manualExtractedText || extractReadableTextFromBuffer(buffer, mimeType, cleanName)
  ).slice(0, 18000);
  const meta: StoredClubMediaMeta = {
    id,
    name: cleanName,
    mimeType,
    size: buffer.length,
    createdAt: Date.now(),
    ...(extractedText ? { extractedText } : {}),
  };
  fs.writeFileSync(path.join(CLUB_MEDIA_DIR, `${id}.bin`), buffer);
  fs.writeFileSync(path.join(CLUB_MEDIA_DIR, `${id}.meta.json`), JSON.stringify(meta), 'utf-8');
  return meta;
}

function readAllIndexedMediaDocs(): Array<{ name: string; text: string }> {
  try {
    if (!fs.existsSync(CLUB_MEDIA_DIR)) return [];
    const files = fs.readdirSync(CLUB_MEDIA_DIR).filter((f) => f.endsWith('.meta.json'));
    const docs: Array<{ name: string; text: string }> = [];
    for (const file of files.slice(-25)) {
      try {
        const meta = JSON.parse(
          fs.readFileSync(path.join(CLUB_MEDIA_DIR, file), 'utf-8'),
        ) as StoredClubMediaMeta;
        if (meta.extractedText && meta.extractedText.trim().length > 20) {
          docs.push({ name: meta.name, text: meta.extractedText.trim() });
        }
      } catch {
        // skip broken meta
      }
    }
    return docs;
  } catch {
    return [];
  }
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

function formatAiErrorForUser(err: unknown, lang: 'uk' | 'ru', fallbackUk: string, fallbackRu: string): string {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : 0;
  const message = err instanceof Error ? err.message : String(err || '');
  const lower = message.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    message.includes('API_KEY_INVALID') ||
    message.includes('401') ||
    message.includes('403') ||
    lower.includes('invalid api key')
  ) {
    return lang === 'uk'
      ? 'Перевірте коректність ключа GROQ_API_KEY у налаштуваннях сервера (Render Environment).'
      : 'Проверьте корректность ключа GROQ_API_KEY в настройках сервера (Render Environment).';
  }
  if (
    status === 429 ||
    message.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('tokens per minute')
  ) {
    return lang === 'uk'
      ? 'Перевищено ліміт запитів до Groq API (429). Зачекайте кілька секунд і повторіть спробу.'
Используйте код с осторожностью.
: 'Превышен лимит запросов к Groq API (429). Подождите несколько секунд и повторите попытку.';
}
if (
status === 413 ||
message.includes('413') ||
lower.includes('payload too large') ||
lower.includes('context_length_exceeded')
) {
return lang === 'uk'
? 'Занадто великий обсяг бази знань або історії діалогу для одного запиту. Оновіть сторінку чату або скоротіть обсяг статей у базі.'
: 'Слишком большой объём базы знаний или истории диалога для одного запроса. Обновите страницу чата или сократите объём статей в базе.';
}
return lang === 'uk' ? fallbackUk : fallbackRu;
}
// --- ВНУТРІШНЯ КОРПОРАТИВНА ПРОШИВКА (УКРАЇНСЬКА ОСНОВА 2026–2027) ---
const DEFAULT_POINT_RATE_UAH = 30; // 1 бал = 30 грн (100 балів = 3 000 грн)
const ROSLYNA_CORE_CONTEXT = `
1. ПРО КОМПАНІЮ «РОСЛИНА КАРПАТ», ВИРОБНИЦТВО ТА ЯКІСТЬ:
• Український виробник натуральних фітопрепаратів, дієтичних добавок, вітамінів, мінералів, амінокислот, фітосиропів, фітосвічок, лікувальних фіточаїв, доглядової косметики SYNEVIRIA та засобів «Еко-дім».
• На ринку понад 20–24 роки. Мережевий проєкт прямих продажів U'life запущено у січні 2021 року за участі лікарів, фітотерапевтів та діагностів.
• Виробництво: Україна, Львівська обл., Стрийський р-н, с. Добряни, вул. Карпатська, 1. Замкнутий виробничий цикл (від заготівлі дикорослої сировини у Карпатах і вхідного лабораторного контролю до автоматизованого виготовлення капсул/таблеток та ручного контролю фасування).
• Сертифікати та нагороди:
• ДСТУ ISO 9001:2015 (№ UA.130.СУЯ.120-26, дійсний з 03.04.2026 до 02.04.2029) — система управління якістю виробництва дієтичних добавок та екстрактів.
• ДСТУ ISO 22000:2019 (№ UA.8О130.СКБХП.113-24, дійсний з 23.09.2024 до 22.09.2027) — система керування безпечністю харчових продуктів.
• Гран-Прі «Вища проба» та «Золотий символ якості національних товарів та послуг».
• Офіційні посилання (завжди додавай у відповіді релевантні клікабельні посилання в форматі Markdown):
• Офіційний інтернет-магазин: Каталог магазину Рослина Карпат
• Онлайн-каталог продукції: Онлайн-каталог 2026–2027
• Реєстрація Бізнес-партнера U'life: Стати Бізнес-партнером (-30%)
• Офіційні контакти:
• Телефон / Viber менеджера для старту та уточнень: 095 177-28-95
• Гаряча лінія компанії: +38 (096) 096-8-096 (Пн–Пт: 9:00–18:00), телефон виробника: +38 067 672 72 72.
2. КАТАЛОГ ПРОДУКЦІЇ ТА ЦІНИ 2026–2027 (Ціна клієнта; для Бізнес-партнера діє знижка -30%, для постійного Клієнта — -10%):
2.1. Вітаміни, мінерали та комплекси для краси:
• Вітамін-Pro (DSM, Франція) — 60 капс. по 500 мг | 475 грн | 2 р/добу. Склад: вітаміни E, B1, B2, B6, C, біотин, ніацин, B12, D3 (1000 МО), фолієва та пантотенова кислоти. Призначення: відновлення нервової системи, мієлінової оболонки, при невралгіях, ішіасі, невритах.
• Гемоферум — 60 капс. по 500 мг | 370 грн | 2 р/добу. Склад: двовалентне залізо Fe (15 мг), вітамін C, B12, B9, екстракти часнику та шипшини. Призначення: кровотворення, відновлення при анемії, крововтратах, втомлюваності.
• Спіруліна Р.К. Chlorella — 60 капс. по 500 мг | 545 грн | 2 р/добу. Склад: спіруліна (400 мг), хлорела (100 мг). Призначення: білок, детокс від важких металів, витривалість, імунітет.
• Вітамін С+ — 60 капс. по 500 мг | 400 грн (партнер: 280 грн) | 2 р/добу. Склад: з шипшиною та ацеролою. Антиоксидант, опірність до інфекцій та стресів.
• Omega-3 Gold & Ocean — 60 капс. | 830 грн (партнер: 581 грн, 65 балів). Склад: риб'ячий жир 1000 мг (ЕПК 185 мг, ДГК 130 мг). Мозок, серце, судини.
• Вітамін D3 — капсули | холекальциферол 5000 МО. Імунітет, засвоєння кальцію та фосфору, щитоподібна залоза.
• Цинк (Zn) — 60 капс. по 400 мг | 475 грн | 1–2 р/добу. Цитрат цинку (25 мг). Імунітет, зір, шкіра, волосся, чоловіче здоров'я.
• Селен (Se) — 60 капс. по 400 мг | 425 грн | 1–2 р/добу. Селеніт натрію (110 мкг). Антиоксидантний захист, серце, щитоподібна залоза, печінка, простата.
• Коензим Q10-Pro — 60 капс. по 400 мг | 745 грн | 2 р/добу. Коензим Q10 (100 мг). Клітинна енергія, кардіопротектор, нормалізація холестерину та глюкози.
• Біотин-beauty — 60 капс. по 400 мг | 415 грн | 1–2 р/добу. Біотин (B7) 5000 мкг. Зміцнення волосся, нігтів, стан шкіри.
• Колагенум beauty — 60 капс. по 500 мг | 545 грн | 2 р/добу. Морський колаген (400 мг), гіалуронова кислота (10 мг), кісточка винограду (50 мг), вітамін C (40 мг). Пружність шкіри, зв'язки, суглоби.
2.2. Імунітет, застуда та природні антисептики:
• Антивірин — 60 капс./табл. по 500 мг | 405 грн (партнер: 284 грн, 38 балів) | 2 р/добу. Шоломниця байкальська, бархат амурський, кора мурашиного дерева, таволга, елеутерокок. Противірусний, жарознижувальний засіб при грипі, ГРВІ, бронхіті, ангіні.
• Імуностан-Antivirus — 60 капс. по 500 мг | 435 грн (партнер: 304,50 грн) | 2 р/добу. Ехінацея, прополіс, перга, сосновий пилок, часник, бузина, шипшина, селен. Імуномодулятор для профілактики та швидкого відновлення.
• L-Лізин Pro — 60 капс. по 500 мг | 405 грн (партнер: 284 грн, 40 балів) | 2 р/добу. L-лізин (500 мг). Блокує розмноження вірусів ГРВІ, грипу, герпесу, сприяє синтезу колагену.
• Цетрарія Карпатська — 60 табл. по 500 мг | 380 грн | 3 р/добу. Ісландський мох, буквиця, бузина, алтей, шавлія, чебрець, мати-й-мачуха. Верхні дихальні шляхи, виведення мокротиння.
• Аргентум-S — розчин 60 мл | 310 грн | 2,5–3 мл. Природний антисептик з чайним деревом для шкіри, ротової порожнини та інтимної зони.
• Аргентум-С — розчин 50 мл | 320 грн (партнер: 224 грн, 33 бали). Колоїдне срібло (20 мг/л) на деіонізованій воді. Антибактеріальна та протизапальна дія.
• Хлорофіліпт-Р.К. — розчин 50 мл | 605 грн | 2 р/добу. Хлорофіл з листя евкаліпта (3%). Протимікробний засіб проти стафілококів і стрептококів.
2.3. Очищення організму, протипаразитарний та протигрибковий захист:
• Лімфорен — 60 табл. по 500 мг | 395 грн | 2 р/добу. Конюшина лучна, підмаренник, кульбаба, кінський каштан, софора, ехінацея. Активація лімфовідтоку та очищення лімфи.
• Мікобен — 60 капс. по 500 мг | 545 грн (партнер: 381,50 грн) | 2 р/добу. Хітозано-глюкановий комплекс (250 мг), селен, вітамін C. Потужний біосорбент та імуномодулятор.
• Гельмінтозин — 60 табл. по 500 мг | 370 грн | 3 р/добу. Пижмо, полин, насіння гарбуза, деревій, м'ята. Протипаразитарний комплекс (нематоди, цестоди, лямблії).
• Холевітин — 60 табл. по 500 мг | 425 грн | 3 р/добу. Кора осики, деревій, м'ята, куркума, шипшина. Підтримка печінки, жовчогінна дія, при опісторхозі та лямбліозі.
• Дермісан — 60 табл./капс. по 500 мг | 395 грн | 2 р/добу. Лопух, пирій, нагідки, евкаліпт, абрикос, деревій. Очищення крові та шкіри при дерматитах, екземі, акне, алергіях.
• Фунгіцин — 60 капс. по 500 мг | 455 грн | 2 р/добу. На основі чорного горіха проти грибкової та дріжджової флори, молочниці, дисбактеріозу.
• Фіалергін — 60 табл. по 500 мг | 340 грн | 2 р/добу. Фіалка триколірна, череда, аронія, кульбаба, ромашка. Антигістамінна дія при алергіях.
2.4. Травлення, мікрофлора, печінка та підшлункова залоза:
• Біфідолактин symbiotic — 60 капс. по 500 мг | 415 грн | 2 р/добу. Лакто- та біфідобактерії БАТП-Ф + олігофруктоза (350 мг). Відновлення мікрофлори кишківника.
• Біфідолактин-D symbiotic — 60 капс. по 500 мг | 425 грн | 2 р/добу. Посилений симбіотик з ісландським мохом, чебрецем, аїром та топінамбуром.
• Гастрогіперин — 60 табл. по 500 мг | 375 грн | 2 р/добу. Аїр, солодка, нагідки, ромашка, верес. Зниження підвищеної кислотності, загоєння слизової шлунка.
• Ферментозин Р.К. — 60 капс. по 500 мг | 790 грн | 2 р/добу. Панкреатин, лактаза, бромелайн, папаїн, цинк цитрат. Системні ферменти для травлення.
• Травлесил — 60 табл. по 500 мг | 340 грн | 3 р/добу. Балабан, гірчак зміїний, фенхель, деревій, аїр, ромашка, цмин. При млявому травленні та зниженій кислотності.
• Чистоксин-МКЦ — 60 табл. по 500 мг | 370 грн | 3 р/добу. МКЦ, яблучний пектин, фенхель, подорожник, м'ята, сенна, ромашка. Очищення кишківника, контроль ваги та холестерину.
• Кліоветин — 30 саше | 675 грн. Натуральна клітковина з пектинами для відновлення роботи кишківника.
• Лецитин Р.К. Lecithin — 60 капс. по 500 мг | 480 грн | 2 р/добу. Соняшниковий лецитин (500 мг, без фітоестрогенів). Клітинні мембрани, печінка, пам'ять, судини.
• L-Таурин Pro — 60 капс. по 500 мг | 400 грн (партнер: 280 грн, 38 балів) | 2 р/добу. Серце, нервова система, зір, печінка, баланс цукру.
• Гепатовіт — 60 табл. по 500 мг. На основі розторопші для відновлення печінки та жовчовивідних шляхів.
• Берберин Р.К. — 60 капс. по 500 мг | 1 750 грн (партнер: 1 225 грн, 163 бали) | 2–3 р/добу. Регуляція глюкози та ліпідів, контроль ваги, підтримка печінки.
• Інулін з селеном — 60 табл. по 500 мг | 365 грн | 2 р/добу. Органічний інулін з топінамбуру + селен для підшлункової залози.
2.5. Серце, судини, ендокринна система, зір, пам'ять, нерви та сон:
• Енергітон Anti-sleep — 60 капс. по 400 мг | 350 грн | 2 р/добу. Гуарана, лимонник, родіола рожева, елеутерокок. Енергія мозку, бадьорість, при астенії.
• Капісудин — 60 капс. по 500 мг | 420 грн | 2 р/добу. Іглиця, виноградні кісточки, кінський каштан, шипшина, чіа. Зміцнення судин, проти набряків і варикозу.
• Вітакард — фітокомплекс для підтримки серця та судин.
• Ендокрин-М — 60 табл. по 500 мг | 365 грн | 2 р/добу. Лапчатка біла. Комплексна підтримка щитоподібної залози.
• Біо-йод organic — 60 капс. | 410 грн (партнер: 287 грн, 39 балів). Органічний йод для щитоподібної залози.
• Офтальмосан Lecithin — 60 табл. по 500 мг. Лютеїн, очанка, чорниця, цинк, таурин, вітаміни C, A. Захист та живлення зору.
• L-Глютамін Pro — 60 капс. по 500 мг | 385 грн (партнер: 270 грн, 37 балів) | 2 р/добу. Розумова активність, пам'ять, відновлення слизової кишківника.
• Гінкго білоба Lecithin — 60 табл. по 500 мг | 360 грн | 2 р/добу. Гінкго білоба, розмарин, лецитин, елеутерокок. Мозковий кровообіг, пам'ять, при ВСД.
• Нервостабін — 60 табл. по 500 мг | 365 грн | 2 р/добу. Валеріана, пустирник, хміль, меліса, півонія. М'який заспокійливий засіб без сонливості вдень.
• Магній-Р.К. — 60 капс. по 400 мг | 455 грн | 2 р/добу. Цитрат магнію (210 мг). Антистрес, зняття спазмів, підтримка серця та сну.
• Грифон-Vege 5-HTP — 60 капс. по 400 мг | 575 грн | 1 р/добу. 5-HTP з грифонії (50 мг), вітамін B6, цитрат магнію. Глибокий сон, настрій, зниження тривожності й апетиту.
• Мелатонін Р.К. — 60 капс. по 400 мг | 400 грн | 1 р/добу. Мелатонін (3 мг) + B6. Нормалізація циклу сну.
2.6. Опорно-руховий апарат, контроль ваги, сечовидільна, жіноча та чоловіча системи:
• Кальцимін — 60 капс. по 500 мг | 475 грн | 2 р/добу. Кальцій (гідроксиапатит, цитрат, яєчна шкаралупа), D3, K2, вітамін C, магній. Кістки, зуби, профілактика остеопорозу.
• Антиревматин-М — 60 табл. по 500 мг | 355 грн (партнер: 249 грн, 34 бали) | 2 р/добу. Кора верби білої, шабельник, лопух, оман, смородина, бузина. При артритах, артрозах, остеохондрозі, подагрі.
• Пропаїн — 60 капс. по 500 мг | 485 грн | 2 р/добу. Папаїн, босвелія, ресвератрол, глюкозамін, B6. Відновлення хребта при грижах, радикуліті.
• Хондротин-Pro — 60 капс. по 500 мг | 600 грн | 2 р/добу. Хондроїтин (210 мг), глюкозамін (220 мг), MSM (30 мг). Відновлення хрящової тканини та суглобів.
• L-Карнітин Pro — 60 капс. по 400 мг | 405 грн (партнер: 284 грн, 40 балів) | 2 р/добу. L-карнітин (150 мг) + вітамін C. Спалювання жирів, енергія.
• Ідеал-body universal — 60 капс. по 500 мг | 435 грн | 2 р/добу. Льон, бардакош, м'ята, гуарана, сенна, кропива, хвощ, солодка. Контроль апетиту та ваги.
• Діуретрин та Уроловіт — комплекси для нирок і сечовидільної системи (хвощ, спориш, береза, брусниця, мучниця, верес).
• Уростан — 60 капс. по 500 мг | 390 грн | 2 р/добу. Гарбуз, соя, іван-чай, кріп, звіробій, хміль. При гіперактивності сечового міхура та нетриманні.
• Ледіанорм — 60 табл. по 500 мг | 420 грн | 2 р/добу. Прутняк, броколі, матка борова, подорожник, деревій, розмарин. Жіноче здоров'я, ендометріоз, мастопатія, ПМС.
• Міо-Інозитол Pro — 60 капс. по 500 мг | 440 грн | 2 р/добу. Міо-інозитол (500 мг). Гормональний баланс, овуляція, контроль цукру.
• Клімаксин — 60 табл. по 500 мг | 370 грн | 2 р/добу. Матка борова, льон, материнка, шавлія, хміль, конюшина червона, глід, елеутерокок. Полегшення клімактеричного періоду.
• Фаворит-прост — фітокомплекс для чоловічого здоров'я.
2.7. Спеціалізовані форми, косметика та «Еко-дім»:
• Фітосвічки (по 10 шт. по 1500 мг, 1 р/добу): Болиголин-QD (745 грн, з технологією Quantum Dots), Болиголин (340 грн), Апі-вітин (340 грн), Вагіфлорин (340 грн), Гінекоурин (340 грн), Гельмінтин (340 грн), Прокторин (340 грн), Простарин-N (340 грн).
• Фітосиропи (100 мл, по 375 грн, 1–2 р/добу): Артишок – м'ята, Малина – шипшина, Пижмо – часник, Пустирник – меліса, Фенхель – ромашка, Цетрарія – солодка.
• Лікувальні фіточаї (45 г, 2 р/добу): Гастроентерологічний збір (162 грн), Глід лікувальний засіб (162 грн), Заспокійливий збір (162 грн), Ісландський мох (192 грн), Урологічний збір (162 грн).
• Косметичні крем-бальзами (50 мл, по 440 грн): Буквиця карпатська, Прополіс карпатський, Чорнокорінь карпатський, Календула карпатська.
• Натуральна косметика SYNEVIRIA (без SLES, SLS, парабенів, силіконів): Тонізуючий гель для вмивання (405 грн), Тонік-есенція 30+ (380 грн), Активна сироватка-бустер навколо очей (650 грн), Денний крем-ліфтинг (685 грн), Нічний крем-ліфтинг (710 грн), Біо-комплекс олій (500 грн), Крем-флюїд для рук (385 грн), Твердий шампунь (565 грн), Кератиново-колагенова маска (580 грн), Шампунь-есенція (450 грн), Бальзам-есенція (470 грн), Гель для душу (410 грн), Біо-дезодорант Flower Rhapsody (425 грн), Гель для інтимної гігієни Organic Care (405 грн).
• White Smile (75 мл, по 180 грн): Зубна гель-паста та Зубна паста для чутливих зубів.
• Лінійка «Еко-дім»: Засіб для миття посуду (270 грн), Засіб для ванної кімнати (310 грн), Засіб від застарілого жиру (350 грн), Засіб для миття підлоги (350 грн), Засіб для миття унітазу (350 грн), Гель для прання White (420 грн), Гель для прання Color (420 грн).
3. МАРКЕТИНГ-ПЛАН ТА ПАРТНЕРСЬКА ПРОГРАМА U'LIFE (ТОЧНА ТЕРМІНОЛОГІЯ):
• Статуси участі:
	1. Клієнт (знижка -10%): після реєстрації за реферальним посиланням та накопичення покупок на 1 000 грн (одноразово або за 6 міс.). Збереження знижки: замовлення від 1 разу на 6 місяців на будь-яку суму.
	2. Бізнес-партнер / БП (знижка -30%): реєстрація за офіційним партнерським посиланням. Збереження статусу БП: виконання Активної кваліфікації (АК) щонайменше 1 раз на 2 місяці. Відновлення статусу БП: виконання у поточному місяці ПО 100 / ГО 500 балів (можливо не більше 3 разів).
• Точні терміни:
• ПО — Персональний обсяг (особисті закупки в балах за календарний місяць).
• ГО — Груповий обсяг (обсяг в балах партнёра та його групи).
• ОС — Обсяг структури (3 покоління).
• АК — Активна кваліфікація.
• Правило балансу гілок 60/40 (Статусний обсяг): найбільша гілка не може перевищувати 60% від ОС, решта обсягу має становити мінімум 40%. До рівня «Лідер Premier Діамант» немає вимоги щодо кількості гілок (можна виконувати ОС самостійно: ПО = ОС), а від статусу «Лідер Сапфір» скасовується вимога щодо ГО.
• Джерела доходу БП:
	1. Клієнтський бонус (до 30%): миттєва різниця між ціною клієнта та ціною партнера (напр., з 1 комплексної програми за 1 700 грн дохід = 510 грн, з 10 програм = 5 100 грн).
	2. Основний бонус: 15% (на рівні Бізнес-Партнер) або 20% (від рівня Менеджер і вище) від товарообігу першого покоління в балах.
	3. Премія за Активну кваліфікацію (АК): щомісячна надбавка від 8% до 32%.
	4. Лідерська премія: 5–10% з 6 поколінь (від рівня Лідер Гранд Діамант).
	5. Премія за Розвиток: +3% з 7-го покоління (Лідер Гранд Діамант) та з 7-го і 8-го поколінь (Лідер Elit Діамант).
• Повна таблиця кваліфікацій (ПО | ГО | ОС 3 покоління | Основний бонус | Премія за АК | Додатково):
• Бізнес-Партнер: ПО 100 | ГО 400 | ОС 400 | Осн. бонус 15% | АК —
• Менеджер: ПО 100 | ГО 400 | ОС 1 000 | Осн. бонус 20% | АК —
• Лідер: ПО 100 | ГО 400 | ОС 2 000 | Осн. бонус 20% | АК 8%
• Лідер Срібло: ПО 100 | ГО 400 | ОС 4 000 | Осн. бонус 20% | АК 16%
• Лідер Золото: ПО 100 | ГО 400 | ОС 8 000 | Осн. бонус 20% | АК 24% | Право відкриття РП
• Лідер Рубін: ПО 100 | ГО 400 | ОС 18 000 | Осн. бонус 20% | АК 28%
• Лідер Смарагд: ПО 100 | ГО 400 | ОС 36 000 | Осн. бонус 20% | АК 29%
• Лідер Сапфір: ПО 100 | ГО — | ОС 70 000 | Осн. бонус 20% | АК 30%
• Лідер Діамант: ПО 100 | ГО — | ОС 150 000 | Осн. бонус 20% | АК 31%
• Лідер Гранд Діамант: ПО 100 | ГО — | ОС 300 000 | Осн. бонус 20% | АК 32% | Лідерська 5–10% (6 пок.) + Розвиток 3% (7 пок.)
• Лідер Premier Діамант: ПО 100 | ГО — | ОС 600 000 | Осн. бонус 20% | АК 32% | Лідерська 5–10% (6 пок.)
• Лідер Elit Діамант: ПО 100 | ГО — | ОС 1 000 000 | Осн. бонус 20% | АК 32% | Лідерська 5–10% (6 пок.) + Розвиток 3% (7 і 8 пок.)
• Подарункова програма для новачків «Успішний старт» (4 місяці поспіль з місяця реєстрації):
• 1-й місяць (ГО від 400 балів) -> «Нервостабін Валеріана» (60 табл.)
• 2-й місяць (ГО від 500 балів) -> «Біфідолактин Symbiotic» (60 капс.)
• 3-й місяць (ГО від 600 балів) -> «Аргентум-С» (50 мл)
• 4-й місяць (ГО від 700 балів) -> «Офтальмосан Lutein» (60 табл.)
• Регіональне представництво (РП):
• Умови відкриття: кваліфікація не нижче «Лідер Золото», оформлення ФОП, окреме приміщення з вивіскою, закупівля товару на РП від 8 000 балів, право на регіональну націнку до 10%.
• Бонус РП від закупки в балах: 8 000 Б -> 45% (3 600 грн); 13 000 Б -> 55% (7 150 грн); 22 000 Б -> 60% (13 200 грн); 45 000 Б -> 67% (30 150 грн); 67 000 Б -> 77% (51 590 грн); 100 000 Б -> 90% (90 000 грн).
`;
const MODE_INSTRUCTIONS: Record<string, string> = {
business:
'Сфокусуйся на стратегії бізнесу U’life, маркетинг-плані, розрахунку ПО/ГО/ОС у балах та гривнях, рості команди та відкритті Регіонального представництва (РП). Допомагай вести індивідуальний бізнес-план і контролювати прогрес користувача.',
products:
'Сфокусуйся на підборі та поясненні фітокомплексів, вітамінів, амінокислот, фітосвічок, сиропів та оздоровчих програм «Рослина Карпат». Завжди давай клікабельні посилання на каталог і нагадуй, що дієтичні добавки не замінюють лікування у лікаря.',
onboarding:
'Сфокусуйся на покроковому індивідуальному навчанні новачка: від реєстрації, програми «Успішний старт» (400->500->600->700 балів) та особистого знайомства з продуктом до перших клієнтів. Став практичні завдання і перевіряй їх виконання.',
objections:
'Помоги партнеру м’яко, емпатично та без тиску відпрацьовувати заперечення клієнтів і кандидатів («дорого», «я подумаю», «не вмію продавати», «немає часу», «працюємо з іншими»). Давай готові живі скрипти діалогів за методикою без «Так, але...».',
};
// --- Closed Club Exclusive Content ---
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
'Программа включает: (1) Аудит структуры и поиск точек роста ГО; (2) Практикум по открытию и развитию Регионального Представительства; (3) Экскурсию по стандартам качества сырья; (4) Стратегическую сессию с личным планом на 90 дней.',
},
{
id: 'exc-system-30',
title: 'Закрытая методичка: «90 дней от первого заказа до команды»',
type: 'playbook',
dateLabel: 'Редакция 2027 · Внутренний стандарт',
format: 'Пошаговый регламент и шаблоны',
speaker: 'Наставнический совет U’life',
summary:
'Полный рабочий сценарий запуска новичка: план встреч, структура презентации U’life на 15 минут, скрипты повторных касаний и контроля ПО/ГО.',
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
'Ключевые разделы разбора: критерии готовности партнёра к открытию пункта (статус Лідер Золото, ФОП, закупка від 8 000 балів), расчёт стартового складского минимума и работа с базой официального сайта.',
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
'Перед эфиром участники направляют вопросы администратору. На встрече разбираем реальные кейсы без постановки диагнозов, учимся оформлять персональную карту сопровождения клиента.',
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
'Триденний інтенсив для активних партнерів: розбір кейсів зростання до рівня Лідера Золото та Діаманта, жива робота з позиціонуванням і планування року.',
details:
'Програма включає: (1) Аудит структури й пошук точок зростання ГО та ОС; (2) Практикум із відкриття та розвитку Регіонального Представництва; (3) Екскурсію стандартами якості сировини у с. Добряни; (4) Стратегічну сесію з особистим планом на 90 днів.',
},
{
id: 'exc-system-30',
title: 'Закрита методичка: «90 днів від першого замовлення до команди»',
type: 'playbook',
dateLabel: 'Редакція 2027 · Внутрішній стандарт',
format: 'Покроковий регламент і шаблони',
speaker: 'Наставницька рада U’life',
summary:
'Повний робочий сценарій запуску новачка: план зустрічей, структура презентації U’life на 15 хвилин, скрипти повторних контактів і контролю ПО/ГО.',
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
'Ключові розділи розбору: критерії готовності партнера до відкриття пункту (статус Лідер Золото, ФОП, закупівля від 8 000 балів), розрахунок стартового складського мінімуму та робота з базою офіційного сайту.',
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
'Перед ефіром учасники надсилають запитання адміністратору. На зустрічі розбираємо реальні кейси без постановки діагнозів, вчимося оформлювати персональну карту супроводу клієнта.',
},
];
const defaultIds = new Set(DEFAULT_EXCLUSIVE_MATERIALS.map((item) => item.id));
const defaultUkById = new Map(DEFAULT_EXCLUSIVE_MATERIALS_UK.map((item) => [item.id, item]));
const defaultRuById = new Map(DEFAULT_EXCLUSIVE_MATERIALS.map((item) => [item.id, item]));
const DELETED_STARTERS_FILE = path.resolve(__dirname, '.data', 'club_deleted_starters.json');
function loadDeletedStarterIds(): Set {
try {
if (!fs.existsSync(DELETED_STARTERS_FILE)) return new Set();
const raw = JSON.parse(fs.readFileSync(DELETED_STARTERS_FILE, 'utf-8')) as unknown;
if (!Array.isArray(raw)) return new Set();
return new Set(raw.filter((id): id is string => typeof id === 'string' && defaultIds.has(id)));
} catch {
return new Set();
}
}
function saveDeletedStarterIds(ids: Set): void {
const dir = path.dirname(DELETED_STARTERS_FILE);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
const clean = Array.from(ids).filter((id) => defaultIds.has(id));
fs.writeFileSync(DELETED_STARTERS_FILE, JSON.stringify(clean, null, 2), 'utf-8');
}
// --- Firebase Config & Server-Side Admin Verification ---
interface FirebaseClientConfig {
projectId: string;
firestoreDatabaseId: string;
apiKey: string;
}
let fbConfig: FirebaseClientConfig | null = null;
try {
const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
if (fs.existsSync(cfgPath)) {
const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Partial;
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
'googleapis.com';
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
verifier.update(${headerB64}.${payloadB64});
verifier.end();
const signatureValid = verifier.verify(cert, base64UrlToBuffer(sigB64));
if (!signatureValid) return null;
const nowSec = Math.floor(Date.now() / 1000);
if (payload.iss !== https://google.com${fbConfig.projectId}) return null;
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
pointRateUah: number;
}
interface ServerKbDoc {
title: string;
category: string;
content: string;
sourceUrl?: string;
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
pointRateUah: DEFAULT_POINT_RATE_UAH,
};
type FirestoreValue = {
stringValue?: string;
booleanValue?: boolean;
integerValue?: string;
doubleValue?: number;
};
function getFsString(fields: Record<string, FirestoreValue> | undefined, key: string, maxLen: number): string {
const val = fields?.[key]?.stringValue;
return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}
function getFsBool(fields: Record<string, FirestoreValue> | undefined, key: string, fallback: boolean): boolean {
const val = fields?.[key]?.booleanValue;
return typeof val === 'boolean' ? val : fallback;
}
function getFsNumber(fields: Record<string, FirestoreValue> | undefined, key: string, fallback: number): number {
const raw = fields?.[key];
if (!raw) return fallback;
if (typeof raw.doubleValue === 'number' && Number.isFinite(raw.doubleValue) && raw.doubleValue > 0) {
return raw.doubleValue;
}
if (typeof raw.integerValue === 'string') {
const num = Number(raw.integerValue);
if (Number.isFinite(num) && num > 0) return num;
}
return fallback;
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
const baseUrl = https://googleapis.com{encodeURIComponent( fbConfig.projectId, )}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents;
const [settingsRes, kbRes] = await Promise.allSettled([
fetch(${baseUrl}/app_settings/chat_config?key=${encodeURIComponent(fbConfig.apiKey)}),
fetch(${baseUrl}:runQuery?key=${encodeURIComponent(fbConfig.apiKey)}, {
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
limit: 100,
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
systemPrompt: getFsString(fields, 'systemPrompt', 8000),
coreContextOverride: getFsString(fields, 'coreContextOverride', 15000),
modeBusiness: getFsString(fields, 'modeBusiness', 2000),
modeProducts: getFsString(fields, 'modeProducts', 2000),
modeOnboarding: getFsString(fields, 'modeOnboarding', 2000),
modeObjections: getFsString(fields, 'modeObjections', 2000),
disclaimerTextUk: getFsString(fields, 'disclaimerTextUk', 400),
disclaimerTextRu: getFsString(fields, 'disclaimerTextRu', 400),
usePublishedKnowledgeBase: getFsBool(fields, 'usePublishedKnowledgeBase', true),
responseLanguagePolicy: policy,
pointRateUah: getFsNumber(fields, 'pointRateUah', DEFAULT_POINT_RATE_UAH),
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
title: getFsString(f, 'title', 200),
category: getFsString(f, 'category', 80),
content: getFsString(f, 'content', 15000),
sourceUrl: getFsString(f, 'sourceUrl', 400),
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
app.use(express.json({ limit: '50mb' }));
// Health check
app.get('/api/health', (_req, res) => {
res.json({ ok: true });
});
// Admin endpoint to immediately invalidate server cache after saving KB or chat settings
app.post('/api/admin/cache-refresh', requireFirebaseAdmin, (_req, res) => {
invalidateAdminDataCache();
res.json({ ok: true });
});
// --- Built-in Parser for Official Website roslynakarpat.com.ua ---
function stripHtmlToPlainText(html: string): string {
return html
.replace(/<script[\s\(\S \)]?</script>/gi, ' ')
.replace(/<style[\s\(\S \)]?</style>/gi, ' ')
.replace(/<noscript[\s\(\S \)]*?</noscript>/gi, ' ')
.replace(/<[^>]+>/g, ' ')
.replace(/ /gi, ' ')
.replace(/&/gi, '&')
.replace(/"/gi, '"')
.replace(/'|'/gi, "'")
.replace(/\s+/g, ' ')
.trim();
}
app.post('/api/admin/parse-url', requireFirebaseAdmin, async (req, res) => {
const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
if (!rawUrl) {
res.status(400).json({ error: 'Вкажіть посилання зі сторінки сайту roslynakarpat.com.ua.' });
return;
}
let parsedUrl: URL;
try {
parsedUrl = new URL(rawUrl.startsWith('http') ? rawUrl : https://${rawUrl});
} catch {
res.status(400).json({ error: 'Некоректний формат URL.' });
return;
}
const host = parsedUrl.hostname.toLowerCase();
if (!host.includes('roslynakarpat.com.ua') && !host.includes('karpathealth.com.ua')) {
res.status(400).json({
error: 'Парсер підтримує лише офіційні домени roslynakarpat.com.ua та karpathealth.com.ua.',
});
return;
}
try {
const pageResp = await fetch(parsedUrl.toString(), {
headers: {
'User-Agent': 'Mozilla/5.0 (compatible; RoslynaKarpatBot/1.0)',
Accept: 'text/html,application/xhtml+xml',
},
});
if (!pageResp.ok) {
res.status(502).json({
error: Не вдалося завантажити сторінку (HTTP ${pageResp.status}). Перевірте посилання.,
});
return;
}
const html = await pageResp.text();
const titleMatch = html.match(/<title[^>]>([\s\(\S \)]?)</title>/i);
const rawPageTitle = titleMatch ? stripHtmlToPlainText(titleMatch[1]) : parsedUrl.pathname;
const plainText = stripHtmlToPlainText(html).slice(0, 14000);
if (plainText.length < 80) {
res.status(422).json({ error: 'На сторінці не знайдено достатньо текстового вмісту.' });
return;
}
// Structure parsed content cleanly in Ukrainian using Groq
if (getGroqApiKey()) {
const structuredRaw = await callGroq(
[
'Ти — контент-редактор корпоративної бази знань українського бренду «Рослина Карпат».',
'Очисти сирий текст веб-сторінки від навігаційного сміття та сформуй точну, структуровану картку документа українською мовою.',
'Поверни відповідь строго у форматі JSON: { "title": "Назва товару або статті", "category": "Продукція | Маркетинг | Акції | Інструкції", "content": "Детальний структурований опис: склад, ціна, призначення, спосіб застосування" }.',
'Не вигадуй фактів, яких немає в тексті сторінки.',
].join('\n'),
URL сторінки: ${parsedUrl.toString()}\nЗаголовок сторінки: ${rawPageTitle}\n\nТекст сторінки:\n${plainText},
true,
);
const parsedJson = JSON.parse(structuredRaw || '{}') as {
title?: string;
category?: string;
content?: string;
};
res.json({
title: String(parsedJson.title || rawPageTitle).slice(0, 180),
category: String(parsedJson.category || 'Продукція').slice(0, 60),
content: ${String(parsedJson.content || plainText).trim()}\n\nДжерело: ${parsedUrl.toString()},
sourceUrl: parsedUrl.toString(),
});
return;
}
res.json({
title: rawPageTitle.slice(0, 180),
category: 'Продукція',
content: ${plainText.slice(0, 4000)}\n\nДжерело: ${parsedUrl.toString()},
sourceUrl: parsedUrl.toString(),
});
} catch (err) {
console.error('URL parse error:', err);
res.status(500).json({ error: 'Помилка під час парсингу сторінки сайту.' });
}
});
// --- Club Materials («Клуб Здорових і Багатих») ---
async function checkClubMembershipViaUserToken(uid: string, idToken: string): Promise {
if (!fbConfig) return false;
const url = https://googleapis.com{encodeURIComponent( fbConfig.projectId, )}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents/club_requests/${encodeURIComponent( uid, )}?key=${encodeURIComponent(fbConfig.apiKey)};
try {
const resp = await fetch(url, {
headers: { Authorization: Bearer ${idToken} },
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
const manualText = typeof req.body?.extractedText === 'string' ? req.body.extractedText.trim() : '';
if (!rawName || !mimeType || !base64Data) {
res.status(400).json({ error: 'Передано неповні дані файлу.' });
return;
}
if (!ALLOWED_CLUB_MIMES.has(mimeType)) {
res.status(400).json({ error: Непідтримуваний тип файлу: ${mimeType} });
return;
}
const buffer = Buffer.from(base64Data, 'base64');
if (buffer.length <= 0 || buffer.length > MAX_CLUB_UPLOAD_BYTES) {
res.status(400).json({ error: 'Розмір файлу має бути від 1 Б до 25 МБ.' });
return;
}
try {
const meta = saveClubMediaBuffer(buffer, rawName, mimeType, 'file', manualText);
res.json({
id: meta.id,
name: meta.name,
mimeType: meta.mimeType,
size: meta.size,
indexedForAi: Boolean(meta.extractedText),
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
const binPath = path.join(CLUB_MEDIA_DIR, ${assetId}.bin);
const totalSize = meta.size;
res.setHeader('Content-Type', meta.mimeType);
res.setHeader('Accept-Ranges', 'bytes');
res.setHeader('Cache-Control', 'private, max-age=3600');
if (req.query.download === '1') {
const asciiFallback = meta.name.replace(/[^\x20-\x7E]/g, '_') || 'download';
res.setHeader(
'Content-Disposition',
attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(meta.name)},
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
res.setHeader('Content-Range', bytes ${start}-${end}/${totalSize});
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
const metaPath = path.join(CLUB_MEDIA_DIR, ${assetId}.meta.json);
const binPath = path.join(CLUB_MEDIA_DIR, ${assetId}.bin);
if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
if (fs.existsSync(binPath)) fs.unlinkSync(binPath);
res.json({ ok: true });
} catch (err) {
console.error('Club media delete error:', err);
res.status(500).json({ error: 'Не вдалося видалити файл.' });
}
});
// --- Admin-Only AI Creative Studio for Club Library (Powered by Groq) ---
app.post('/api/club/ai/article', requireFirebaseAdmin, async (req, res) => {
const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
if (!getGroqApiKey()) {
res.status(500).json({
error: lang === 'uk'
? 'Ключ GROQ_API_KEY не знайдено в налаштуваннях сервера.'
: 'Ключ GROQ_API_KEY не найден в настройках сервера.',
});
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
.slice(0, 10)
.map((a) => ### ${a.title}\n${a.content.slice(0, 1500)})
.join('\n\n');
const interaction = await ai.interactions.create({
input: [
Тема статті/матеріалу: ${topic},
audience ? Цільова аудиторія: ${audience} : '',
tone ? Стиль подачі: ${tone} : '',
lang === 'uk'
? 'Напиши всю статтю грамотною українською мовою.'
: 'Напиши всю статью грамотным русским языком.',
'Поверни відповідь строго у форматі JSON з ключами: "title", "summary", "format", "bodyMarkdown", "imagePrompt", "videoPrompt".',
]
.filter(Boolean)
.join('\n'),
system_instruction: [
'Ти — досвідчений редактор і наставник закритого «Клубу Здорових і Багатих» бренду «Рослина Карпат» (партнерська програма U’life).',
'Створюй структуровані, теплі, практичні статті у форматі Markdown (заголовки ##, списки, практичні кроки, короткі абзаци).',
'Використовуй лише реальні продукти з наданої бази знань, не вигадуй неіснуючі препарати.',
ROSLYNA_CORE_CONTEXT,
kbSnippet ? Матеріали бази знань:\n${kbSnippet} : '',
]
.filter(Boolean)
.join('\n\n'),
response_format: {
type: 'text',
mime_type: 'application/json',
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
error: formatAiErrorForUser(
err,
lang,
'Не вдалося згенерувати статтю. Спробуйте ще раз.',
'Не удалось сгенерировать статью. Попробуйте ещё раз.',
),
});
}
});
// Image generation (Pollinations.ai)
app.post('/api/club/ai/image', requireFirebaseAdmin, async (req, res) => {
const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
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
const dimensions: Record<'16:9' | '1:1' | '4:3' | '9:16', { w: number; h: number }> = {
'16:9': { w: 1024, h: 576 },
'1:1': { w: 1024, h: 1024 },
'4:3': { w: 1024, h: 768 },
'9:16': { w: 576, h: 1024 },
};
const { w, h } = dimensions[aspectRatio];
try {
const seed = Math.floor(Math.random() * 1000000);
const url = https://pollinations.ai{encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true;
const imgResp = await fetch(url);
if (!imgResp.ok) throw new Error(Image fetch failed: HTTP ${imgResp.status});
const buffer = Buffer.from(await imgResp.arrayBuffer());
const mimeType = 'image/jpeg';
const meta = saveClubMediaBuffer(buffer, club-image-${Date.now()}.jpg, mimeType, 'img');
const signedUrl = buildSignedMediaUrl(meta.id);
res.json({
assetId: meta.id,
name: meta.name,
mimeType: meta.mimeType,
size: meta.size,
signedUrl,
previewDataUrl: data:${mimeType};base64,${buffer.toString('base64')},
});
} catch (err) {
console.error('Club AI image error:', err);
res.status(500).json({
error: lang === 'uk'
? 'Не вдалося згенерувати картинку. Спробуйте змінити запит або повторити пізніше.'
: 'Не удалось сгенерировать картинку. Попробуйте изменить запрос или повторить позже.',
});
}
});
// Presentation deck generation (Powered by Groq JSON mode)
app.post('/api/club/ai/presentation', requireFirebaseAdmin, async (req, res) => {
const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
if (!getGroqApiKey()) {
res.status(500).json({
error: lang === 'uk'
? 'Ключ GROQ_API_KEY не знайдено в налаштуваннях сервера.'
: 'Ключ GROQ_API_KEY не найден в настройках сервера.',
});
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
const { articles } = await fetchAuthoritativeChatContext();
const kbSnippet = articles
.slice(0, 10)
.map((a) => ### ${a.title}\n${a.content.slice(0, 1500)})
.join('\n\n');
const interaction = await ai.interactions.create({
input: [
Створи структуру презентації рівно із ${slideCount} слайдів.,
Тема презентації: ${topic},
audience ? Аудиторія: ${audience} : '',
lang === 'uk'
? 'Весь текст слайдів і нотаток спікера напиши грамотною українською мовою.'
: 'Весь текст слайдов и заметок спикера напиши грамотным русским языком.',
'Поверни відповідь строго у форматі JSON зі структурою: { "title": "...", "summary": "...", "slides": [ { "title": "...", "bullets": ["...", "..."], "speakerNotes": "..." } ] }.',
]
.filter(Boolean)
.join('\n'),
system_instruction: [
'Ти — методолог презентацій закритого «Клубу Здорових і Багатих» («Рослина Карпат», U’life).',
'Кожен слайд повинен мати ємний заголовок, 3–5 коротких конкретних булетів (10–18 слів) і підказку спікеру (speakerNotes).',
'Використовуй лише реальні продукти та факти з бази знань нижче.',
ROSLYNA_CORE_CONTEXT,
kbSnippet ? Матеріали бази знань:\n${kbSnippet} : '',
]
.filter(Boolean)
.join('\n\n'),
response_format: {
type: 'text',
mime_type: 'application/json',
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
error: formatAiErrorForUser(
err,
lang,
'Не вдалося згенерувати презентацію. Спробуйте ще раз.',
'Не удалось сгенерировать презентацию. Попробуйте ещё раз.',
),
});
}
});
app.post('/api/club/ai/video', requireFirebaseAdmin, async (req, res) => {
const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
res.status(501).json({
error: lang === 'uk'
? 'Генерація відео недоступна на поточному тарифі ШІ (використовується текстова модель Groq). Ви можете завантажити готовий відеофайл MP4/WebM у бібліотеку Клубу вручну.'
: 'Генерация видео недоступна на текущем тарифе ИИ (используется текстовая модель Groq). Вы можете загрузить готовый видеофайл MP4/WebM в библиотеку Клуба вручную.',
});
});
// --- AI Consultant, Personal Planner & Business Mentor (Streaming SSE via Groq API) ---
interface ChatMessageInput {
role: 'user' | 'assistant';
text: string;
}
app.post('/api/chat', async (req, res) => {
if (!getGroqApiKey()) {
res.status(500).json({
error: 'Ключ GROQ_API_KEY не знайдено в налаштуваннях сервера (Render Environment).',
});
return;
}
const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
const lang: 'uk' | 'ru' = req.body?.lang === 'ru' ? 'ru' : 'uk';
const modeKey = typeof req.body?.mode === 'string' && req.body.mode in MODE_INSTRUCTIONS
? req.body.mode
: 'business';
// Optional personalized client context (name, active plan, progress notes)
const userName = typeof req.body?.userName === 'string' ? req.body.userName.trim().slice(0, 80) : '';
const userPlanContext = typeof req.body?.userPlan === 'string' ? req.body.userPlan.trim().slice(0, 3000) : '';
const sanitizedMessages: ChatMessageInput[] = rawMessages
.slice(-18)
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
const { settings, articles } = await fetchAuthoritativeChatContext();
const pointRate = settings.pointRateUah || DEFAULT_POINT_RATE_UAH;
let langRule: string;
if (settings.responseLanguagePolicy === 'force_uk') {
langRule =
'ОБОВ’ЯЗКОВА ВКАЗІВКА АДМІНІСТРАТОРА: відповідай ЗАВЖДИ виключно грамотною українською мовою, незалежно від мови запитання.';
} else if (settings.responseLanguagePolicy === 'force_ru') {
langRule =
'ОБЯЗАТЕЛЬНОЕ УКАЗАНИЕ АДМИНИСТРАТОРА: отвечай ВСЕГДА исключительно грамотным русским языком, независимо от языка вопроса.';
} else if (settings.responseLanguagePolicy === 'match_user') {
langRule =
'Відповідай тією самою мовою, якою написано останнє повідомлення користувача (українською або російською).';
} else {
langRule =
lang === 'uk'
? 'Основна мова інтерфейсу — УКРАЇНСЬКА. Відповідай природною, грамотною українською мовою (якщо користувач явно пише російською — відповідай російською).'
: 'Основной язык интерфейса — РУССКИЙ. Отвечай естественным, грамотным русским языком (если пользователь явно пишет на украинском — отвечай на украинском).';
}
const modeCustomMap: Record<string, string> = {
business: settings.modeBusiness,
products: settings.modeProducts,
onboarding: settings.modeOnboarding,
objections: settings.modeObjections,
};
const activeModeInstruction = modeCustomMap[modeKey] || MODE_INSTRUCTIONS[modeKey];
// Combine Firestore published KB + text extracted from uploaded Club files
const kbContextParts: string[] = [];
let charBudget = 110000;
if (settings.usePublishedKnowledgeBase && articles.length > 0) {
articles.forEach((art, idx) => {
if (charBudget <= 0) return;
const sliceText = art.content.slice(0, charBudget);
const urlLine = art.sourceUrl ? \nПосилання на джерело: ${art.sourceUrl} : '';
const chunk = === ДЖЕРЕЛО [${idx + 1}] | Категорія: ${art.category || 'Загальне'} | Назва: ${art.title} ===\n${sliceText}${urlLine}\n=== КІНЕЦЬ ДЖЕРЕЛА [${idx + 1}] ===;
kbContextParts.push(chunk);
charBudget -= chunk.length;
});
}
const indexedMediaDocs = readAllIndexedMediaDocs();
if (indexedMediaDocs.length > 0 && charBudget > 2000) {
indexedMediaDocs.forEach((doc, idx) => {
if (charBudget <= 0) return;
const sliceText = doc.text.slice(0, Math.min(12000, charBudget));
const chunk = === ЗАВАНТАЖЕНИЙ ФАЙЛ [${idx + 1}]: ${doc.name} ===\n${sliceText}\n=== КІНЕЦЬ ФАЙЛУ [${idx + 1}] ===;
kbContextParts.push(chunk);
charBudget -= chunk.length;
});
}
const knowledgeText = kbContextParts.join('\n\n');
const personalizationBlock = [
userName
? ІМ'Я СПІВРОЗМОВНИКА: ${userName}. Звертайся до людини на ім'я тепло, поважно та індивідуально. Пам'ятай контекст усієї поточної розмови.
: 'Якщо ім’я користувача ще невідоме і це доречно на початку діалогу — ввічливо познайомся та уточни ім’я для персонального супроводу.',
userPlanContext
? ЗБЕРЕЖЕНИЙ ІНДИВІДУАЛЬНИЙ ПЛАН ТА ПРОГРЕС КОРИСТУВАЧА:\n${userPlanContext}\nОбов'язково враховуй цей план, допомагай аналізувати прогрес, підводити підсумки та коригувати наступні кроки.
: 'Якщо користувач хоче скласти індивідуальний план (по здоров’ю, продажах, ПО/ГО чи рекрутингу) — розбий ціль на конкретні вимірювані кроки (за методикою SMART) з контрольними точками та проси звітувати про виконання.',
].join('\n');
const systemInstruction = [
'Ти — офіційний ШІ-консультант, бізнес-наставник та персональний коуч бренду «Рослина Карпат» і партнерської програми U’life.',
'РЕЖИМ СУВОРОГО ЗАЗЕМЛЕННЯ (ЯК NOTEBOOKLM): твоїм єдиним джерелом фактів про товари, склади, ціни, бали, акції та маркетинг-план є блок [БАЗА ЗНАНЬ] нижче.',
langRule,
АКТУАЛЬНИЙ КУРС БАЛУ ДЛЯ РОЗРАХУНКІВ: 1 бал (Б) = ${pointRate} грн (відповідно 100 балів = ${100 * pointRate} грн, 400 балів = ${400 * pointRate} грн). Завжди використовуй саме цей курс при переведенні балів у гривні та навпаки, показуючи прозору формулу розрахунку.,
personalizationBlock,
'ОФОРМЛЕННЯ ТА ПОСИЛАННЯ:\n' +
'- Структуруй відповіді чітким Markdown: короткі абзаци, марковані списки, таблиці для порівнянь і розрахунків.\n' +
'- Усі посилання оформлюй як зрозумілі клікабельні Markdown-посилання (наприклад: Переглянути в каталозі Рослина Карпат або Зареєструватися як Бізнес-партнер).',
settings.systemPrompt
? ОБОВ’ЯЗКОВІ ВКАЗІВКИ АДМІНІСТРАТОРА (НАЙВИЩИЙ ПРІОРИТЕТ — суворо виконуй у кожній відповіді):\n${settings.systemPrompt}
: '',
'Режим поточної консультації: ' + activeModeInstruction,
'КРИТИЧНІ ЗАБОРОНИ (ZERO HALLUCINATION):\n' +
'1. КАТЕГОРИЧНО ЗАБОРОНЕНО вигадувати назви товарів, артикули, склади, ціни чи акції, яких немає у [БАЗІ ЗНАНЬ] нижче.\n' +
'2. Якщо інформації про конкретний товар або умову немає у наданій базі — чесно повідом, що в поточній базі знань немає точних даних по цьому питанню, і запропонуй перевірити актуальний асортимент на офіційному сайті Рослина Карпат або уточнити у менеджера (095 177-28-95).\n' +
'3. Називай продукти та кваліфікації ТОЧНО так, як вони записані у базі знань.\n' +
'4. Не став медичних діагнозів і не скасовуй призначення лікаря.',
'=== [БАЗА ЗНАНЬ: ОСНОВНИЙ ДОВІДНИК 2026–2027] ===\n' + ROSLYNA_CORE_CONTEXT,
settings.coreContextOverride
? \n=== [БАЗА ЗНАНЬ: ДОДАТКОВИЙ КОНТЕКСТ АДМІНІСТРАТОРА] ===\n${settings.coreContextOverride}
: '',
knowledgeText
? \n=== [БАЗА ЗНАНЬ: ОПУБЛИКОВАНІ ДОКУМЕНТИ ТА ЗАВАНТАЖЕНІ ФАЙЛИ] ===\n${knowledgeText}
: '',
]
.filter(Boolean)
.join('\n\n');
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
res.write(data: ${JSON.stringify(payload)}\n\n);
};
try {
const stream = await ai.interactions.create({
input: inputSteps,
system_instruction: systemInstruction,
stream: true,
store: false,
});
let emittedText = false;
for await (const event of stream) {
if (event.event_type === 'error') {
throw new Error('Groq stream returned an error event.');
}
if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
emittedText = true;
sendEvent({ type: 'delta', text: event.delta.text });
}
}
if (!emittedText) {
throw new Error('Groq stream completed with empty response.');
}
sendEvent({ type: 'done' });
} catch (err: unknown) {
console.error('Groq API error:', err);
const userFriendly = formatAiErrorForUser(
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
console.log(Рослина Карпат сервер запущено на http://localhost:${PORT});
});
}
startServer().catch((err) => {
console.error('Failed to start server:', err);
process.exit(1);
});
