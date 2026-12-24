import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Copy,
  Check,
  RotateCcw,
  BookmarkPlus,
  ArrowRight,
  BookOpen,
  SlidersHorizontal,
  X,
  Shuffle,
  ExternalLink,
  Target,
} from 'lucide-react';
import { HERO_IMAGES } from '../data/roslynaData';
import { UI_STRINGS, type Lang } from '../i18n/translations';
import {
  CHAT_SETTINGS_LIMITS,
  DEFAULT_CHAT_SETTINGS,
  type ChatSettingsData,
  type ResponseLanguagePolicy,
} from '../lib/chatSettings';

export type MentorMode = 'business' | 'products' | 'onboarding' | 'objections';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface MentorViewProps {
  lang: Lang;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  mode: MentorMode;
  setMode: (m: MentorMode) => void;
  chatSettings: ChatSettingsData;
  isAdmin: boolean;
  userName?: string;
  userPlan?: string;
  onSaveChatSettings: (settings: ChatSettingsData) => Promise<void>;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  isSignedIn: boolean;
  onOpenCabinet: () => void;
  onOpenKnowledgeBase: () => void;
  onSaveAnswerAsNote?: (title: string, text: string) => Promise<void>;
}

const MODE_KEYS: MentorMode[] = ['business', 'products', 'onboarding', 'objections'];

const RANDOM_PROMPTS_POOL: Record<Lang, Record<MentorMode, string[]>> = {
  uk: {
    business: [
      'Склади мій індивідуальний план виходу на кваліфікацію Лідер Золото (ОС 8 000 балів) за 60 днів.',
      'Розрахуй мій дохід у балах та гривнях на рівні Лідер Срібло (ОС 4 000 Б) при балансі гілок 60/40.',
      'Які умови та бонуси при відкритті Регіонального Представництва (РП) на 13 000 та 22 000 балів?',
      'Поясни різницю між ПО, ГО та ОС у маркетинг-плані U’life на конкретному прикладі.',
      'Як правильно розподілити 3 активні гілки за правилом 60/40, щоб не втратити кваліфікацію?',
      'Склади стратегію зростання товарообігу команди за циклом PDCA на найближчий місяць.',
    ],
    products: [
      'Підбери базову програму очищення організму та підтримки печінки з каталогу 2026–2027 із цінами.',
      'Які комплекси порекомендувати для зміцнення імунітету в сезон застуд (Антивірин, Цетрарія, L-Лізин)?',
      'Розкажи про фітосвічки з технологією Quantum Dots (QD) та їхні відмінності від класичних.',
      'Склади програму для суглобів та хребта (Хондротин-Pro, Антиревматин-М, Пропаїн, бальзам Чорнокорінь).',
      'Які засоби догляду SYNEVIRIA та Еко-дім підійдуть для першого знайомства клієнта з брендом?',
      'Поясни склад, дозування та переваги Omega-3 Gold & Ocean та Вітамін-Pro (DSM, Франція).',
    ],
    onboarding: [
      'Склади мій покроковий чек-лист на перші 14 днів у U’life, щоб виконати 1-й місяць «Успішного старту» (400 балів).',
      'Як пройти всі 4 місяці програми «Успішний старт» (400 → 500 → 600 → 700 балів) і забрати всі подарунки?',
      'Дай 3 готові шаблони першого повідомлення знайомим про натуральну продукцію «Рослина Карпат».',
      'Як правильно оформити клієнта на постійну знижку -10% (накопичення 1 000 грн) або партнера на -30%?',
      'Склади план контенту на тиждень для Instagram / TikTok без нав’язливих продажів.',
      'Перевір мій прогрес за останній місяць і допоможи скоригувати цілі за методикою SMART.',
    ],
    objections: [
      'Клієнт каже: «Для мене це дорого». Дай 3 м’які варіанти відповіді через цінність курсу без «Так, але...».',
      'Як етично відповісти кандидату на заперечення: «У мене зовсім немає часу на додатковий бізнес»?',
      'Клієнт відповідає: «Я подумаю». Які 3 уточнюючі запитання поставити, щоб виявити прихований сумнів?',
      'Як відповісти на скепсис: «Я не вірю в БАДи, купую тільки в аптеці» (аргументи про ISO 9001 та ISO 22000)?',
      'Кандидат каже: «Я не вмію продавати і нав’язуватися людям». Дай готовий скрипт діалогу.',
      'Як відповісти на заперечення: «Ми вже користуємося продукцією іншої компанії»?',
    ],
  },
  ru: {
    business: [
      'Составь мой индивидуальный план выхода на квалификацию Лидер Золото (ОС 8 000 баллов) за 60 дней.',
      'Рассчитай мой доход в баллах и гривнах на уровне Лидер Серебро (ОС 4 000 Б) при балансе веток 60/40.',
      'Какие условия и бонусы при открытии Регионального Представительства (РП) на 13 000 и 22 000 баллов?',
      'Объясни разницу между ПО, ГО и ОС в маркетинг-плане U’life на конкретном примере.',
      'Как правильно распределить 3 активные ветки по правилу 60/40, чтобы не потерять квалификацию?',
      'Составь стратегию роста товарооборота команды по циклу PDCA на ближайший месяц.',
    ],
    products: [
      'Подбери базовую программу очищения организма и поддержки печени из каталога 2026–2027 с ценами.',
      'Какие комплексы порекомендовать для укрепления иммунитета в сезон простуд (Антивирин, Цетрария, L-Лизин)?',
      'Расскажи о фитосвечах с технологией Quantum Dots (QD) и их отличиях от классических.',
      'Составь программу для суставов и позвоночника (Хондротин-Pro, Антиревматин-М, Пропаин, бальзам Чорнокорінь).',
      'Какие средства ухода SYNEVIRIA и Эко-дом подойдут для первого знакомства клиента с брендом?',
      'Объясни состав, дозировку и преимущества Omega-3 Gold & Ocean и Витамин-Pro (DSM, Франция).',
    ],
    onboarding: [
      'Составь мой пошаговый чек-лист на первые 14 дней в U’life для выполнения 1-го месяца «Успешного старта» (400 баллов).',
      'Как пройти все 4 месяца программы «Успешный старт» (400 → 500 → 600 → 700 баллов) и забрать все подарки?',
      'Дай 3 готовых шаблона первого сообщения знакомым о натуральной продукции «Рослина Карпат».',
      'Как правильно оформить клиента на постоянную скидку -10% (накопление 1 000 грн) или партнёра на -30%?',
      'Составь план контента на неделю для Instagram / TikTok без навязчивых продаж.',
      'Проверь мой прогресс за последний месяц и помоги скорректировать цели по методике SMART.',
    ],
    objections: [
      'Клиент говорит: «Для меня это дорого». Дай 3 мягких варианта ответа через ценность курса без «Да, но...».',
      'Как этично ответить кандидату на возражение: «У меня совсем нет времени на дополнительный бизнес»?',
      'Клиент отвечает: «Я подумаю». Какие 3 уточняющих вопроса задать, чтобы выявить скрытое сомнение?',
      'Как ответить на скепсис: «Я не верю в БАДы, покупаю только в аптеке» (аргументы про ISO 9001 и ISO 22000)?',
      'Кандидат говорит: «Я не умею продавать и навязываться людям». Дай готовый скрипт диалога.',
      'Как ответить на возражение: «Мы уже пользуемся продукцией другой компании»?',
    ],
  },
};

function pickRandomPrompts(pool: string[], count = 4): string[] {
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function formatTime(lang: Lang): string {
  return new Date().toLocaleTimeString(lang === 'uk' ? 'uk-UA' : 'ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MentorView({
  lang,
  messages,
  setMessages,
  mode,
  setMode,
  chatSettings,
  isAdmin,
  userName = '',
  userPlan = '',
  onSaveChatSettings,
  pendingPrompt,
  onConsumePendingPrompt,
  isSignedIn,
  onOpenCabinet,
  onOpenKnowledgeBase,
  onSaveAnswerAsNote,
}: MentorViewProps) {
  const t = UI_STRINGS[lang].mentor;
  const activeModeMeta = t.modes[mode];

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [savedPlanId, setSavedPlanId] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [promptSeed, setPromptSeed] = useState(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Admin-only AI settings panel state
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<ChatSettingsData>(chatSettings);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const visiblePrompts = useMemo(() => {
    const pool = RANDOM_PROMPTS_POOL[lang]?.[mode] || activeModeMeta.prompts;
    return pickRandomPrompts(pool, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, mode, promptSeed]);

  useEffect(() => {
    setDraft(chatSettings);
  }, [chatSettings]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isStreaming]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || isStreaming) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: formatTime(lang),
    };
    const assistantId = `a-${Date.now() + 1}`;
    const placeholderMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: formatTime(lang),
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderMsg]);
    setInput('');
    setIsStreaming(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          mode,
          userName,
          userPlan,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

Используйте код с осторожностью.
if (!response.ok) {
let serverErr: string = t.connError;
try {
const data = await response.json();
if (data?.error) serverErr = data.error;
} catch {
// keep fallback
}
throw new Error(serverErr);
}
const reader = response.body?.getReader();
if (!reader) {
throw new Error(t.connError);
}
const decoder = new TextDecoder('utf-8');
let buffer = '';
let fullText = '';
while (true) {
const { done, value } = await reader.read();
if (done) break;
buffer += decoder.decode(value, { stream: true });
const lines = buffer.split('\n');
buffer = lines.pop() || '';
for (const line of lines) {
const trimmed = line.trim();
if (!trimmed.startsWith('data:')) continue;
const jsonStr = trimmed.slice(5).trim();
if (!jsonStr) continue;
try {
const event = JSON.parse(jsonStr) as { type: string; text?: string; error?: string };
if (event.type === 'delta' && event.text) {
fullText += event.text;
setMessages((prev) =>
prev.map((m) => (m.id === assistantId ? { ...m, text: fullText } : m)),
);
} else if (event.type === 'error') {
throw new Error(event.error || t.connError);
}
} catch (parseErr) {
if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
throw parseErr;
}
}
}
}
if (!fullText.trim()) {
setMessages((prev) => prev.filter((m) => m.id !== assistantId));
setError(t.emptyError);
} else {
setPromptSeed((s) => s + 1);
}
} catch (err: unknown) {
const msg = err instanceof Error ? err.message : t.connError;
setError(msg);
setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.text.trim().length > 0));
} finally {
setIsStreaming(false);
}
};
useEffect(() => {
if (pendingPrompt && !isStreaming) {
const promptToRun = pendingPrompt;
onConsumePendingPrompt();
void sendMessage(promptToRun);
}
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [pendingPrompt]);
const handleKeyDown = (e: React.KeyboardEvent) => {
if (e.key === 'Enter' && !e.shiftKey) {
e.preventDefault();
void sendMessage(input);
}
};
const handleCopy = async (id: string, text: string) => {
try {
await navigator.clipboard.writeText(text);
setCopiedId(id);
setTimeout(() => setCopiedId(null), 1800);
} catch {
// clipboard fallback omitted cleanly
}
};
const handleSave = async (msg: ChatMessage) => {
if (!onSaveAnswerAsNote) return;
const title = msg.text.replace(/[#*`]/g, '').trim().slice(0, 64) || t.assistantName;
await onSaveAnswerAsNote(title, msg.text);
setSavedId(msg.id);
setTimeout(() => setSavedId(null), 2200);
};
const handleSaveAsPlan = async (msg: ChatMessage) => {
if (!onSaveAnswerAsNote) return;
const cleanSnippet = msg.text.replace(/[#*]/g, '').trim().slice(0, 50) || 'Мій план'; const planTitle = lang === 'uk' ? Індивідуальний план: ${cleanSnippet}:Индивидуальный план: ${cleanSnippet}`;
await onSaveAnswerAsNote(planTitle, msg.text);
setSavedPlanId(msg.id);
setTimeout(() => setSavedPlanId(null), 2500);
};
const handleSaveSettings = async (e: React.FormEvent) => {
e.preventDefault();
if (!isAdmin) return;
setSettingsError(null);
setSettingsSavedMsg(null);
setSettingsSaving(true);
try {
await onSaveChatSettings(draft);
setSettingsSavedMsg(
lang === 'uk'
? 'Налаштування та вказівки для чату збережено. Вони вже діють для всіх користувачів.'
: 'Настройки и указания для чата сохранены. Они уже действуют для всех пользователей.',
);
setTimeout(() => setSettingsSavedMsg(null), 3500);
} catch (err: unknown) {
setSettingsError(
err instanceof Error
? err.message
: lang === 'uk'
? 'Не вдалося зберегти налаштування.'
: 'Не удалось сохранить настройки.',
);
} finally {
setSettingsSaving(false);
}
};
const effectiveDisclaimer =
lang === 'uk'
? chatSettings.disclaimerTextUk.trim() || t.disclaimer
: chatSettings.disclaimerTextRu.trim() || t.disclaimer;
return (

{/* Compact editorial hero strip */}
{!heroImgFailed && (
<img
src={HERO_IMAGES.carpathians}
alt="Карпатські ліси на світанку"
referrerPolicy="no-referrer"
onError={() => setHeroImgFailed(true)}
className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
/>
)}


{t.kicker}
{userName
? lang === 'uk'
? Вітаємо, ${userName}! ${t.heroTitle}
: Добро пожаловать, ${userName}! ${t.heroTitle}
: t.heroTitle}
{t.heroSub}
{t.kbBtn}


{isSignedIn ? t.cabinetBtnSignedIn : t.cabinetBtnGuest}



{/* Admin-only AI Chat Settings & Instructions Panel */}
{isAdmin && showSettings && (
{lang === 'uk'
? 'Пульт керування ШІ-чатом та курсом балу (лише адміністратор)'
: 'Пульт управления ИИ-чатом и курсом балла (только администратор)'}
{lang === 'uk'
? 'Ці правила та курс балу миттєво застосовуються на сервері до кожного запиту в чаті.'
: 'Эти правила и курс балла мгновенно применяются на сервере к каждому запросу в чате.'}
<button
type="button"
onClick={() => setShowSettings(false)}
aria-label={lang === 'uk' ? 'Закрити налаштування' : 'Закрыть настройки'}
className="p-1.5 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
>


<form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-4">
{/* Quick presets for admin instructions */}


{lang === 'uk' ? 'Швидкі вказівки:' : 'Быстрые указания:'}

<button
type="button"
onClick={() =>
setDraft((d) => ({
...d,
systemPrompt: ${d.systemPrompt ? d.systemPrompt + '\n' : ''}• Завжди пропонуй клієнту або партнеру 1 конкретний наступний крок та клікабельне посилання на офіційний каталог..trim(),
}))
}
className="px-2.5 py-1 text-xs bg-[#F0F5F1] text-[#1E4D38] border border-[#CFE0D4] rounded-md hover:bg-[#E3EDE6]"
>
{lang === 'uk' ? '+ Завжди давати наступний крок' : '+ Всегда давать следующий шаг'}

<button
type="button"
onClick={() =>
setDraft((d) => ({
...d,
systemPrompt: ${d.systemPrompt ? d.systemPrompt + '\n' : ''}• При підборі продукції обов'язково уточнюй вік, наявність алергій і нагадуй про консультацію лікаря..trim(),
}))
}
className="px-2.5 py-1 text-xs bg-[#F0F5F1] text-[#1E4D38] border border-[#CFE0D4] rounded-md hover:bg-[#E3EDE6]"
>
{lang === 'uk' ? '+ Уточнювати алергії та вік' : '+ Уточнять аллергии и возраст'}

{lang === 'uk'
? 'Головні вказівки для виконання чатом (пріоритетні інструкції)'
: 'Главные указания для выполнения чатом (приоритетные инструкции)'}
<textarea
rows={4}
maxLength={CHAT_SETTINGS_LIMITS.systemPrompt}
value={draft.systemPrompt}
onChange={(e) => setDraft((d) => ({ ...d, systemPrompt: e.target.value }))}
placeholder={
lang === 'uk'
? 'Впишіть будь-які обов’язкові правила для ШІ: акції місяця, стиль спілкування, акценти на конкретних товарах…'
: 'Впишите любые обязательные правила для ИИ: акции месяца, стиль общения, акценты на конкретных товарах…'
}
className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
{draft.systemPrompt.length} / {CHAT_SETTINGS_LIMITS.systemPrompt}
{lang === 'uk' ? 'Курс 1 балу в гривнях (грн)' : 'Курс 1 балла в гривнах (грн)'}
<input
type="number"
min={1}
max={1000}
step="0.5"
value={draft.pointRateUah ?? 30}
onChange={(e) =>
setDraft((d) => ({
...d,
pointRateUah: Math.max(1, Number(e.target.value) || 30),
}))
}
className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
{lang === 'uk'
? 100 балів = ${100 * (draft.pointRateUah ?? 30)} грн
: 100 баллов = ${100 * (draft.pointRateUah ?? 30)} грн}
{lang === 'uk' ? 'Політика мови відповідей' : 'Политика языка ответов'}
<select
value={draft.responseLanguagePolicy}
onChange={(e) =>
setDraft((d) => ({
...d,
responseLanguagePolicy: e.target.value as ResponseLanguagePolicy,
}))
}
className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
>

{lang === 'uk'
? 'За мовою інтерфейсу (UA за замовчуванням)'
: 'По языку интерфейса (UA по умолчанию)'}


{lang === 'uk' ? 'Завжди українською' : 'Всегда на украинском'}


{lang === 'uk' ? 'Завжди російською' : 'Всегда на русском'}


{lang === 'uk' ? 'Мовою повідомлення користувача' : 'На языке сообщения пользователя'}


{t.modes.business.label}
<textarea
rows={2}
maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
value={draft.modeBusiness}
onChange={(e) => setDraft((d) => ({ ...d, modeBusiness: e.target.value }))}
placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{t.modes.products.label}
<textarea
rows={2}
maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
value={draft.modeProducts}
onChange={(e) => setDraft((d) => ({ ...d, modeProducts: e.target.value }))}
placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{t.modes.onboarding.label}
<textarea
rows={2}
maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
value={draft.modeOnboarding}
onChange={(e) => setDraft((d) => ({ ...d, modeOnboarding: e.target.value }))}
placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{t.modes.objections.label}
<textarea
rows={2}
maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
value={draft.modeObjections}
onChange={(e) => setDraft((d) => ({ ...d, modeObjections: e.target.value }))}
placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{lang === 'uk'
? 'Додаткові корпоративні факти / умови маркетингу (опціонально)'
: 'Дополнительные корпоративные факты / условия маркетинга (опционально)'}
<textarea
rows={3}
maxLength={CHAT_SETTINGS_LIMITS.coreContextOverride}
value={draft.coreContextOverride}
onChange={(e) => setDraft((d) => ({ ...d, coreContextOverride: e.target.value }))}
placeholder={
lang === 'uk'
? 'Актуальні акції, нові позиції каталогу, оновлені правила кваліфікації…'
: 'Актуальные акции, новые позиции каталога, обновлённые правила квалификации…'
}
className="w-full px-3.5 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
{lang === 'uk' ? 'Дисклеймер під чатом (UA)' : 'Дисклеймер под чатом (UA)'}
<input
type="text"
maxLength={CHAT_SETTINGS_LIMITS.disclaimerText}
value={draft.disclaimerTextUk}
onChange={(e) => setDraft((d) => ({ ...d, disclaimerTextUk: e.target.value }))}
placeholder={UI_STRINGS.uk.mentor.disclaimer}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{lang === 'uk' ? 'Дисклеймер під чатом (RU)' : 'Дисклеймер под чатом (RU)'}
<input
type="text"
maxLength={CHAT_SETTINGS_LIMITS.disclaimerText}
value={draft.disclaimerTextRu}
onChange={(e) => setDraft((d) => ({ ...d, disclaimerTextRu: e.target.value }))}
placeholder={UI_STRINGS.ru.mentor.disclaimer}
className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{settingsError && (
{settingsError}
)}
{settingsSavedMsg && (
{settingsSavedMsg}
)}
{settingsSaving
? lang === 'uk'
? 'Збереження…'
: 'Сохранение…'
: lang === 'uk'
? 'Зберегти налаштування чату'
: 'Сохранить настройки чата'}

<button
type="button"
onClick={() => setDraft({ ...DEFAULT_CHAT_SETTINGS })}
className="px-4 py-2 text-xs font-medium text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D]"
>
{lang === 'uk' ? 'Скинути поля до стандартних' : 'Сбросить поля к стандартным'}



)}
{/* Main AI Mentor Chat Workspace */}
{MODE_KEYS.map((key) => (
<button
key={key}
role="tab"
type="button"
aria-selected={mode === key}
onClick={() => setMode(key)}
className={px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${ mode === key ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358] hover:text-[#15241D]' }}
>
{t.modes[key].label}

))}
{isAdmin && (
<button
type="button"
onClick={() => setShowSettings((v) => !v)}
className={inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${ showSettings ? 'bg-[#1E4D38] text-white border-[#1E4D38]' : 'bg-[#F0F5F1] text-[#1E4D38] border-[#CFE0D4] hover:bg-[#E4EEE6]' }}
>

{lang === 'uk' ? 'Налаштування ШІ' : 'Настройки ИИ'}

)}
{messages.length > 0 && (
<button
type="button"
onClick={() => {
setMessages([]);
setError(null);
setPromptSeed((s) => s + 1);
}}
disabled={isStreaming}
className="inline-flex items-center gap-1.5 text-[#4E6358] hover:text-[#15241D] transition-colors whitespace-nowrap disabled:opacity-50"
>

{t.newChat}

)}

{/* Conversation Area */}

{messages.length === 0 ? (


{userName
? lang === 'uk'
? ${userName}, з чого почнемо сьогодні?
: ${userName}, с чего начнём сегодня?
: t.emptyTitle}
{lang === 'uk'
? 'Я спираюся на структурований довідник «Рослина Карпат» 2026–2027, точний маркетинг-план U’life, завантажені файли та ваш індивідуальний прогрес.'
: 'Я опираюсь на структурированный справочник «Рослина Карпат» 2026–2027, точный маркетинг-план U’life, загруженные файлы и ваш индивидуальный прогресс.'}
{lang === 'uk' ? 'Випадкові ідеї для старту діалогу:' : 'Случайные идеи для старта диалога:'}

<button
type="button"
onClick={() => setPromptSeed((s) => s + 1)}
className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:underline"
>

{lang === 'uk' ? 'Інші підказки' : 'Другие подсказки'}

{visiblePrompts.map((prompt) => (
<button
key={prompt}
type="button"
onClick={() => void sendMessage(prompt)}
className="w-full px-4 py-3 text-sm text-[#1C3328] bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl hover:border-[#1E4D38] hover:bg-[#F0F5F1] transition-colors flex items-center justify-between gap-4 text-left"
>
{prompt}


))}


) : (
messages.map((msg) => (
<div
key={msg.id}
className={flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}}
>
<div
className={
msg.role === 'user'
? 'max-w-[85%] sm:max-w-[72%] bg-[#1E4D38] text-white px-4 py-3 rounded-2xl rounded-tr-sm'
: 'max-w-[95%] sm:max-w-[85%] bg-[#F4F7F4] border border-[#DFE8E1] text-[#15241D] px-5 py-4 rounded-2xl rounded-tl-sm'
}
>
<div
className={flex items-center justify-between gap-4 text-[11px] mb-1.5 ${ msg.role === 'user' ? 'text-white/75' : 'text-[#5A7064]' }}
>

{msg.role === 'user' ? userName || t.you : t.assistantName}

{msg.timestamp}
{msg.role === 'user' ? (
{msg.text}
) : msg.text ? (

<ReactMarkdown
remarkPlugins={[remarkGfm]}
components={{
a: ({ href, children }) => (

{children}


),
}}
>
{msg.text}


) : (
{t.thinking}
)}
{msg.role === 'assistant' && msg.text && !isStreaming && (

<button
type="button"
onClick={() => void handleCopy(msg.id, msg.text)}
className="inline-flex items-center gap-1.5 hover:text-[#15241D] transition-colors whitespace-nowrap"
>
{copiedId === msg.id ? (
<>

{t.copied}
</>
) : (
<>

{t.copy}
</>
)}
{isSignedIn && onSaveAnswerAsNote && (
<>
<button
type="button"
onClick={() => void handleSave(msg)}
className="inline-flex items-center gap-1.5 hover:text-[#15241D] transition-colors whitespace-nowrap"
>
{savedId === msg.id ? (
<>

{t.savedNote}
</>
) : (
<>

{t.saveNote}
</>
)}
<button
type="button"
onClick={() => void handleSaveAsPlan(msg)}
className="inline-flex items-center gap-1.5 text-[#1E4D38] font-medium hover:underline transition-colors whitespace-nowrap"
>
{savedPlanId === msg.id ? (
<>

{lang === 'uk' ? 'План зафіксовано!' : 'План зафиксирован!'}
</>
) : (
<>

{lang === 'uk' ? 'Зберегти як мій план' : 'Сохранить как мой план'}
</>
)}

</>
)}

)}


))
)}

{/* Dynamic quick-chip suggestions while chatting */}
{messages.length > 0 && !isStreaming && (

<button
type="button"
onClick={() => setPromptSeed((s) => s + 1)}
title={lang === 'uk' ? 'Оновити підказки' : 'Обновить подсказки'}
className="p-1.5 text-[#1E4D38] bg-white border border-[#CFE0D4] rounded-lg hover:bg-[#EAF2EC] shrink-0"
>


{visiblePrompts.slice(0, 3).map((prompt) => (
<button
key={prompt}
type="button"
onClick={() => void sendMessage(prompt)}
className="px-3 py-1.5 text-xs text-[#1E4D38] bg-white border border-[#CFE0D4] rounded-full hover:border-[#1E4D38] hover:bg-[#EDF4EF] transition-colors whitespace-nowrap shrink-0"
>
{prompt.length > 58 ? ${prompt.slice(0, 58)}… : prompt}

))}

)}
{error && (

{error}

)}
<form
onSubmit={(e) => {
e.preventDefault();
void sendMessage(input);
}}
className="flex items-end gap-3"
>
{t.inputLabel}
<textarea
ref={inputRef}
id="mentor-input"
rows={2}
value={input}
onChange={(e) => setInput(e.target.value)}
onKeyDown={handleKeyDown}
placeholder={activeModeMeta.placeholder}
disabled={isStreaming}
className="flex-1 resize-none rounded-xl border border-[#CBD8CE] bg-white px-4 py-3 text-sm text-[#15241D] placeholder:text-[#6B8075] focus:outline-none focus:border-[#1E4D38] focus:ring-2 focus:ring-[#1E4D38]/15 disabled:opacity-60"
/>
<button
type="submit"
disabled={isStreaming || !input.trim()}
aria-label={t.send}
className="h-[46px] px-5 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-[#1E4D38] rounded-xl hover:bg-[#163B2B] transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
>

{t.send}

{effectiveDisclaimer}
{!isSignedIn && (
{t.stepUpTitle}
{t.stepUpSub}
{t.stepUpBtn}

)}

);
}
