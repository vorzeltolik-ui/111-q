import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  CheckCircle2,
  Circle,
  Clock,
  FileSpreadsheet,
  FileText,
  ArrowRight,
  LogOut,
  Plus,
  Trash2,
  Users,
  X,
  XCircle,
  Download,
  Sparkles,
  CheckSquare,
} from 'lucide-react';
import { CLUB_LIMITS, type ClubMembershipData } from '../lib/club';
import {
  type AdminMessageData,
  type RegisteredPartnerSummary,
  type SendAdminMessagePayload,
  type SendSupportMessagePayload,
  type SupportMessageData,
} from '../lib/messages';
import { CabinetMessagesPanel } from './CabinetMessagesPanel';
import { PARTNER_RANKS } from '../data/roslynaData';
import { getLocalizedCatalog, getRankLabel, UI_STRINGS, type Lang } from '../i18n/translations';
import {
  exportPartnerReportExcel,
  exportPartnerReportPDF,
  type MetricEntry,
  type NoteEntry,
  type PartnerProfileData,
  type ProgressEntry,
} from '../lib/exports';

type CabinetTab = 'roadmap' | 'metrics' | 'calculator' | 'reports' | 'messages';
type LearningFocus = 'sales' | 'team' | 'product';
type DailyTimeBudget = '30m' | '1_2h' | '3h_plus';

interface DownloadableScript {
  id: string;
  titleUk: string;
  titleRu: string;
  descUk: string;
  descRu: string;
  filename: string;
  contentUk: string;
  contentRu: string;
}

const WORK_SCRIPTS: DownloadableScript[] = [
  {
    id: 'script-first-touch',
    titleUk: 'Скрипт №1: Перше повідомлення знайомим про «Рослина Карпат»',
    titleRu: 'Скрипт №1: Первое сообщение знакомым о «Рослина Карпат»',
    descUk: '3 м’які варіанти діалогу без нав’язування для теплого кола та соцмереж.',
    descRu: '3 мягких варианта диалога без навязывания для тёплого круга и соцсетей.',
    filename: 'Roslyna_Karpat_Script_First_Touch.txt',
    contentUk: `СКРИПТ №1: ПЕРШЕ ПОВІДОМЛЕННЯ ЗНАЙОМИМ («РОСЛИНА КАРПАТ»)

Варіант 1 (Через особистий досвід і турботу):
«Привіт, [Ім'я]! Як твої справи? Слухай, я зараз відкрила для себе українського виробника натуральних фітокомплексів із Карпат — "Рослина Карпат" (виробництво на Львівщині, сертифікати ISO 9001 та ISO 22000). Собі взяла базову програму для підтримки імунітету та енергії — дуже задоволена складом без хімії. Згадала про тебе, бо ти теж цінуєш натуральний догляд. Хочеш, скину електронний каталог подивитися? Можу також оформити тобі постійну клієнтську знижку -10%».

Варіант 2 (Для соцмереж / відповідь на реакцію в сторіс):
«Дякую за реакцію, [Ім'я]! Якраз зараз проходжу курс з карпатських фітокомплексів. Якщо цікаво, можу підказати, що є в лінійці для [імунітету / суглобів / травлення / еко-дому] і надіслати актуальний прайс 2026–2027».

Варіант 3 (Запрошення на партнерську програму U'life):
«Привіт, [Ім'я]! Ти зараз розглядаєш варіанти додаткового доходу онлайн без стартових вкладень? Я співпрацюю з українським брендом "Рослина Карпат" (проєкт U'life): знижка партнера -30%, готовий інтернет-магазин, логістику компанія бере на себе. Якщо цікаво — розкажу за 10 хвилин, як це працює».

Офіційний каталог: https://roslynakarpat.com.ua`,
    contentRu: `СКРИПТ №1: ПЕРВОЕ СООБЩЕНИЕ ЗНАКОМЫМ («РОСЛИНА КАРПАТ»)

Вариант 1 (Через личный опыт и заботу):
«Привет, [Имя]! Как твои дела? Слушай, я сейчас открыла для себя украинского производителя натуральных фитокомплексов из Карпат — "Рослина Карпат" (производство во Львовской области, сертификаты ISO 9001 и ISO 22000). Себе взяла базовую программу для поддержки иммунитета и энергии — очень довольна составом без химии. Вспомнила о тебе, потому что ты тоже ценишь натуральный уход. Хочешь, скину электронный каталог посмотреть? Могу также оформить тебе постоянную клиентскую скидку -10%».

Вариант 2 (Для соцсетей / ответ на реакцию в сторис):
«Спасибо за реакцию, [Имя]! Как раз сейчас прохожу курс из карпатских фитокомплексов. Если интересно, могу подсказать, что есть в линейке для [иммунитета / суставов / пищеварения / эко-дома] и прислать актуальный прайс 2026–2027».

Вариант 3 (Приглашение в партнёрскую программу U'life):
«Привет, [Имя]! Ты сейчас рассматриваешь варианты дополнительного дохода онлайн без стартовых вложений? Я сотрудничаю с украинским брендом "Рослина Карпат" (проект U'life): скидка партнёра -30%, готовый интернет-магазин, логистику компания берёт на себя. Если интересно — расскажу за 10 минут, как это работает».

Официальный каталог: https://roslynakarpat.com.ua`,
  },
  {
    id: 'script-objections',
    titleUk: 'Скрипт №2: Відпрацювання 5 головних заперечень (без «Так, але...»)',
    titleRu: 'Скрипт №2: Отработка 5 главных возражений (без «Да, но...»)',
    descUk: 'Готові формули відповідей на «Дорого», «Я подумаю», «Не вмію продавати», «Не вірю в БАДи».',
    descRu: 'Готовые формулы ответов на «Дорого», «Я подумаю», «Не умею продавать», «Не верю в БАДы».',
    filename: 'Roslyna_Karpat_Objections_Guide.txt',
    contentUk: `СКРИПТ №2: ВІДПРАЦЮВАННЯ ЗАПЕРЕЧЕНЬ КЛІЄНТІВ ТА КАНДИДАТІВ

Правило №1: Ніколи не кажіть «Так, але...». Використовуйте «Розумію вас, саме тому...».

1. «Для мене це дорого»
Відповідь: «Розумію, що ви уважно ставитеся до бюджету. Саме тому важливо порахувати вартість 1 дня курсу: більшість комплексів "Рослина Карпат" (наприклад, Вітамін-Pro або Антиревматин-М за 355–475 грн) розраховані на 30 днів прийому — це близько 12–15 грн на день. Плюс ми можемо оформити для вас постійну клієнтську знижку -10% при накопиченні 1 000 грн або партнерську -30%».

2. «Я подумаю»
Відповідь: «Звісно, [Ім'я], це правильний підхід. Підкажіть, будь ласка, що саме для вас зараз найважливіше зважити — склад продукту, сумісність чи вартість курсу? Давайте я дам точні факти, щоб вам було легше прийняти рішення».

3. «Я не вірю в БАДи, купую тільки в аптеці»
Відповідь: «Дуже поважаю вашу обережність у питаннях здоров'я. Саме тому варто звернути увагу на стандарти виробництва: "Рослина Карпат" має власну лабораторію в с. Добряни на Львівщині та сертифікати якості ДСТУ ISO 9001:2015 і безпеки ДСТУ ISO 22000:2019. Ми не замінюємо лікування у лікаря, а даємо якісну фітопідтримку».

4. «Я не вмію продавати і не хочу нав’язуватися»
Відповідь: «І не потрібно нав’язуватися! У проєкті U'life найкраще працюють щирі рекомендації та особистий досвід. Ви просто ділитеся своїм результатом і даєте людині реферальне посилання — компанія сама оформлює замовлення, пакує та відправляє його клієнту».

5. «У мене немає часу»
Відповідь: «Саме тому модель U'life зручна: на старті достатньо 30–40 хвилин на день, щоб вести діалоги в месенджерах або ділитися оглядами у соцмережах за готовими шаблонами».`,
    contentRu: `СКРИПТ №2: ОТРАБОТКА ВОЗРАЖЕНИЙ КЛИЕНТОВ И КАНДИДАТОВ

Правило №1: Никогда не говорите «Да, но...». Используйте «Понимаю вас, именно поэтому...».

1. «Для меня это дорого»
Ответ: «Понимаю, что вы внимательно относитесь к бюджету. Именно поэтому важно посчитать стоимость 1 дня курса: большинство комплексов "Рослина Карпат" (например, Витамин-Pro или Антиревматин-М за 355–475 грн) рассчитаны на 30 дней приёма — это около 12–15 грн в день. Плюс мы можем оформить для вас постоянную клиентскую скидку -10% при накоплении 1 000 грн или партнёрскую -30%».

2. «Я подумаю»
Ответ: «Конечно, [Имя], это правильный подход. Подскажите, пожалуйста, что именно для вас сейчас важнее всего взвесить — состав продукта, совместимость или стоимость курса? Давайте я дам точные факты, чтобы вам было легче принять решение».

3. «Я не верю в БАДы, покупаю только в аптеке»
Ответ: «Очень уважаю вашу осторожность в вопросах здоровья. Именно поэтому стоит обратить внимание на стандарты производства: "Рослина Карпат" имеет собственную лабораторию в с. Добряны во Львовской области и сертификаты качества ДСТУ ISO 9001:2015 и безопасности ДСТУ ISO 22000:2019. Мы не заменяем лечение у врача, а даём качественную фитоподдержку».

4. «Я не умею продавать и не хочу навязываться»
Ответ: «И не нужно навязываться! В проекте U'life лучше всего работают искренние рекомендации и личный опыт. Вы просто делитесь своим результатом и даёте человеку реферальную ссылку — компания сама оформляет заказ, упаковывает и отправляет его клиенту».

5. «У меня нет времени»
Ответ: «Именно поэтому модель U'life удобна: на старте достаточно 30–40 минут в день, чтобы вести диалоги в мессенджерах или делиться обзорами в соцсетях по готовым шаблонам».`,
  },
  {
    id: 'script-successful-start',
    titleUk: 'Чек-лист №3: Програма «Успішний старт» та кваліфікації U’life',
    titleRu: 'Чек-лист №3: Программа «Успешный старт» и квалификации U’life',
    descUk: 'Покрокова пам’ятка на 4 місяці (400 → 500 → 600 → 700 Б) + таблиця кваліфікацій та курсу балу.',
    descRu: 'Пошаговая памятка на 4 месяца (400 → 500 → 600 → 700 Б) + таблица квалификаций и курса балла.',
    filename: 'Ulife_Successful_Start_Checklist.txt',
    contentUk: `ЧЕК-ЛИСТ ПАРТНЕРА U'LIFE: «УСПІШНИЙ СТАРТ» ТА КВАЛІФІКАЦІЇ

Орієнтовний курс: 1 бал = 30 грн (100 балів = 3 000 грн).
Знижка Бізнес-партнера (БП): -30% від ціни клієнта.

ПРОГРАМА «УСПІШНИЙ СТАРТ» (для нових БП з місяця реєстрації):
[ ] 1-й місяць: ГО від 400 балів -> Подарунок №1: «Нервостабін Валеріана» (60 табл.)
[ ] 2-й місяць: ГО від 500 балів -> Подарунок №2: «Біфідолактин Symbiotic» (60 капс.)
[ ] 3-й місяць: ГО від 600 балів -> Подарунок №3: «Аргентум-С» (50 мл)
[ ] 4-й місяць: ГО від 700 балів -> Подарунок №4: «Офтальмосан Lutein» (60 табл.)

ОСНОВНІ КВАЛІФІКАЦІЇ (ПО | ГО | ОС 3 покоління | Осн. бонус | Премія АК):
- Бізнес-Партнер: ПО 100 | ГО 400 | ОС 400 | 15% | —
- Менеджер: ПО 100 | ГО 400 | ОС 1 000 | 20% | —
- Лідер: ПО 100 | ГО 400 | ОС 2 000 | 20% | 8%
- Лідер Срібло: ПО 100 | ГО 400 | ОС 4 000 | 20% | 16%
- Лідер Золото: ПО 100 | ГО 400 | ОС 8 000 | 20% | 24% (+ право відкриття РП)
- Лідер Рубін: ПО 100 | ГО 400 | ОС 18 000 | 20% | 28%
- Лідер Смарагд: ПО 100 | ГО 400 | ОС 36 000 | 20% | 29%
- Лідер Сапфір: ПО 100 | ОС 70 000 | 20% | 30%
- Лідер Діамант: ПО 100 | ОС 150 000 | 20% | 31%
• Лідер Гранд Діамант: ПО 100 | ОС 300 000 | 20% | 32% (+ Лідерська 5–10% та Розвиток 3%)
Реєстрація партнера: roslynakarpat.com.ua, contentRu: ЧЕК-ЛИСТ ПАРТНЁРА U'LIFE: «УСПЕШНЫЙ СТАРТ» И КВАЛИФИКАЦИИ
Ориентировочный курс: 1 балл = 30 грн (100 баллов = 3 000 грн).
Скидка Бизнес-партнёра (БП): -30% от цены клиента.
ПРОГРАММА «УСПЕШНЫЙ СТАРТ» (для новых БП с месяца регистрации):
[ ] 1-й месяц: ГО от 400 баллов -> Подарок №1: «Нервостабін Валеріана» (60 табл.)
[ ] 2-й месяц: ГО от 500 баллов -> Подарок №2: «Біфідолактин Symbiotic» (60 капс.)
[ ] 3-й месяц: ГО от 600 баллов -> Подарок №3: «Аргентум-С» (50 мл)
[ ] 4-й месяц: ГО от 700 баллов -> Подарок №4: «Офтальмосан Lutein» (60 табл.)
ОСНОВНЫЕ КВАЛИФИКАЦИИ (ПО | ГО | ОС 3 поколения | Осн. бонус | Премия АК):
• Бизнес-Партнёр: ПО 100 | ГО 400 | ОС 400 | 15% | —
• Менеджер: ПО 100 | ГО 400 | ОС 1 000 | 20% | —
• Лидер: ПО 100 | ГО 400 | ОС 2 000 | 20% | 8%
• Лидер Серебро: ПО 100 | ГО 400 | ОС 4 000 | 20% | 16%
• Лидер Золото: ПО 100 | ГО 400 | ОС 8 000 | 20% | 24% (+ право открытия РП)
• Лидер Рубин: ПО 100 | ГО 400 | ОС 18 000 | 20% | 28%
• Лидер Изумруд: ПО 100 | ГО 400 | ОС 36 000 | 20% | 29%
• Лидер Сапфир: ПО 100 | ОС 70 000 | 20% | 30%
• Лидер Бриллиант: ПО 100 | ОС 150 000 | 20% | 31%
• Лидер Гранд Бриллиант: ПО 100 | ОС 300 000 | 20% | 32% (+ Лидерская 5–10% и Развитие 3%)
Регистрация партнёра: roslynakarpat.com.ua`,
},
];
function downloadTextFile(filename: string, content: string) {
const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
const url = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = url;
a.download = filename;
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
URL.revokeObjectURL(url);
}
interface PartnerCabinetViewProps {
lang: Lang;
isSignedIn: boolean;
isAdmin: boolean;
authLoading: boolean;
profile: PartnerProfileData | null;
progress: Record<string, ProgressEntry>;
metrics: MetricEntry[];
notes: NoteEntry[];
clubMembership: ClubMembershipData | null;
pendingClubRequestsCount: number;
supportMessages: SupportMessageData[];
adminMessages: AdminMessageData[];
readAdminMessageIds: Set;
registeredPartners: RegisteredPartnerSummary[];
unreadMessagesBadge: number;
openMessagesSignal: number;
onSignIn: () => Promise;
onSignOut: () => Promise;
onSaveProfile: (updated: Partial) => Promise;
onToggleStep: (stepId: string, completed: boolean, note: string) => Promise;
onSaveMetric: (entry: MetricEntry) => Promise;
onDeleteMetric: (monthKey: string) => Promise;
onRequestClubAccess: (note: string) => Promise;
onMarkClubNoticeSeen: () => Promise;
onSendSupportMessage: (payload: SendSupportMessagePayload) => Promise;
onDeleteSupportMessage: (id: string) => Promise;
onMarkSupportReplyRead: (id: string) => Promise;
onAdminReplySupportMessage: (id: string, reply: string) => Promise;
onSendAdminMessage: (payload: SendAdminMessagePayload) => Promise;
onDeleteAdminMessage: (id: string) => Promise;
onMarkAdminMessageRead: (id: string) => Promise;
onMarkAllAdminMessagesRead: () => Promise;
onOpenClub: () => void;
onAskMentor: (prompt: string, mode?: 'business' | 'onboarding' | 'products' | 'objections') => void;
}
export function PartnerCabinetView({
lang,
isSignedIn,
isAdmin,
authLoading,
profile,
progress,
metrics,
notes,
clubMembership,
pendingClubRequestsCount,
supportMessages,
adminMessages,
readAdminMessageIds,
registeredPartners,
unreadMessagesBadge,
openMessagesSignal,
onSignIn,
onSignOut,
onSaveProfile,
onToggleStep,
onSaveMetric,
onDeleteMetric,
onRequestClubAccess,
onMarkClubNoticeSeen,
onSendSupportMessage,
onDeleteSupportMessage,
onMarkSupportReplyRead,
onAdminReplySupportMessage,
onSendAdminMessage,
onDeleteAdminMessage,
onMarkAdminMessageRead,
onMarkAllAdminMessagesRead,
onOpenClub,
onAskMentor,
}: PartnerCabinetViewProps) {
const t = UI_STRINGS[lang].cabinet;
const { roadmap } = getLocalizedCatalog(lang);
const [tab, setTab] = useState('roadmap');
const [authError, setAuthError] = useState<string | null>(null);
const [saveNotice, setSaveNotice] = useState<string | null>(null);
const [exportBusy, setExportBusy] = useState<'xlsx' | 'pdf' | null>(null);
// Personalized learning preferences
const [learningFocus, setLearningFocus] = useState('sales');
const [dailyTime, setDailyTime] = useState('1_2h');
useEffect(() => {
if (openMessagesSignal > 0) {
setTab('messages');
}
}, [openMessagesSignal]);
const [clubFormOpen, setClubFormOpen] = useState(false);
const [clubNoteDraft, setClubNoteDraft] = useState('');
const [clubBusy, setClubBusy] = useState(false);
const [clubError, setClubError] = useState<string | null>(null);
const [editingStepId, setEditingStepId] = useState<string | null>(null);
const [stepNoteDraft, setStepNoteDraft] = useState('');
const currentMonth = new Date().toISOString().slice(0, 7);
const [monthKey, setMonthKey] = useState(currentMonth);
const [loVal, setLoVal] = useState('');
const [goVal, setGoVal] = useState('');
const [clientsVal, setClientsVal] = useState('');
const [partnersVal, setPartnersVal] = useState('');
const [incomeVal, setIncomeVal] = useState('');
const [metricError, setMetricError] = useState<string | null>(null);
const [calcRetailSales, setCalcRetailSales] = useState(12000);
const [calcGroupVolume, setCalcGroupVolume] = useState(60000);
const [calcActivityPct, setCalcActivityPct] = useState(16);
const [calcTeamPct, setCalcTeamPct] = useState(20);
const [calcLeaderVolume, setCalcLeaderVolume] = useState(0);
const [calcLeaderPct, setCalcLeaderPct] = useState(5);
const [pName, setPName] = useState(profile?.displayName || '');
const [pCity, setPCity] = useState(profile?.city || '');
const [pRank, setPRank] = useState(profile?.rank || PARTNER_RANKS[0]);
const [pLoGoal, setPLoGoal] = useState(String(profile?.personalVolumeGoal ?? 100));
const [pGoGoal, setPGoGoal] = useState(String(profile?.groupVolumeGoal ?? 400));
const [pRef, setPRef] = useState(profile?.referralCode || '');
const syncProfileDraft = () => {
if (!profile) return;
setPName(profile.displayName);
setPCity(profile.city);
setPRank(profile.rank);
setPLoGoal(String(profile.personalVolumeGoal));
setPGoGoal(String(profile.groupVolumeGoal));
setPRef(profile.referralCode);
};
const completedSteps = useMemo(
() => roadmap.filter((s) => progress[s.id]?.completed).length,
[roadmap, progress],
);
const completionPct = Math.round((completedSteps / roadmap.length) * 100);
const sortedMetrics = useMemo(
() => [...metrics].sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
[metrics],
);
const latestMetric = sortedMetrics[sortedMetrics.length - 1] || null;
const totalClients = sortedMetrics.reduce((s, m) => s + m.newClients, 0);
const totalPartners = sortedMetrics.reduce((s, m) => s + m.newPartners, 0);
const stages = useMemo(() => {
const map = new Map<number, { title: string; steps: typeof roadmap }>();
for (const step of roadmap) {
const existing = map.get(step.stageNumber);
if (existing) {
existing.steps.push(step);
} else {
map.set(step.stageNumber, { title: step.stageTitle, steps: [step] });
}
}
return Array.from(map.entries()).map(([num, data]) => ({ num, ...data }));
}, [roadmap]);
const localeTag = lang === 'uk' ? 'uk-UA' : 'ru-RU';
if (authLoading) {
return (

{t.loading}

);
}
if (!isSignedIn || !profile) {
return (

{t.guestKicker}
{t.guestTitle}
{t.guestSub}
{t.feat1Title}
{t.feat1Sub}
{t.feat2Title}
{t.feat2Sub}
{t.feat3Title}
{t.feat3Sub}
{authError && (
{authError}
)}
<button
type="button"
onClick={async () => {
setAuthError(null);
try {
await onSignIn();
} catch (err: unknown) {
setAuthError(
err instanceof Error
? err.message
: lang === 'uk'
? 'Не вдалося увійти через Google.'
: 'Не удалось войти через Google.',
);
}
}}
className="px-6 py-3 text-sm font-medium text-white bg-[#1E4D38] rounded-xl hover:bg-[#163B2B] transition-colors whitespace-nowrap"
>
{t.googleBtn}




);
}
const handleMetricSubmit = async (e: React.FormEvent) => {
e.preventDefault();
setMetricError(null);
if (!/^\d{4}-\d{2}$/.test(monthKey)) {
setMetricError(
lang === 'uk'
? 'Формат місяця має бути РРРР-ММ (наприклад: 2026-12).'
: 'Формат месяца должен быть ГГГГ-ММ (например: 2026-12).',
);
return;
}
const entry: MetricEntry = {
monthKey,
personalVolume: Math.max(0, Math.min(1000000, Number(loVal) || 0)),
groupVolume: Math.max(0, Math.min(10000000, Number(goVal) || 0)),
newClients: Math.max(0, Math.min(10000, Math.round(Number(clientsVal) || 0))),
newPartners: Math.max(0, Math.min(10000, Math.round(Number(partnersVal) || 0))),
estimatedIncome: Math.max(0, Math.min(5000000, Number(incomeVal) || 0)),
};
await onSaveMetric(entry);
setLoVal('');
setGoVal('');
setClientsVal('');
setPartnersVal('');
setIncomeVal('');
setSaveNotice(
lang === 'uk' ? Показники за ${monthKey} збережено. : Показатели за ${monthKey} сохранены.,
);
setTimeout(() => setSaveNotice(null), 2600);
};
const handleProfileSave = async (e: React.FormEvent) => {
e.preventDefault();
await onSaveProfile({
displayName: pName.trim() || profile.displayName,
city: pCity.trim(),
rank: pRank,
personalVolumeGoal: Math.max(0, Math.min(100000, Number(pLoGoal) || 0)),
groupVolumeGoal: Math.max(0, Math.min(1000000, Number(pGoGoal) || 0)),
referralCode: pRef.trim(),
});
setSaveNotice(lang === 'uk' ? 'Профіль і цілі оновлено.' : 'Профиль и цели обновлены.');
setTimeout(() => setSaveNotice(null), 2600);
};
const handleExportExcel = () => {
setExportBusy('xlsx');
try {
exportPartnerReportExcel({ profile, progress, metrics: sortedMetrics, notes, lang });
} finally {
setExportBusy(null);
}
};
const handleExportPDF = async () => {
setExportBusy('pdf');
try {
await exportPartnerReportPDF({ profile, progress, metrics: sortedMetrics, notes, lang });
} finally {
setExportBusy(null);
}
};
const retailIncome = Math.round(calcRetailSales * 0.3);
const activityIncome = Math.round(calcGroupVolume * (calcActivityPct / 100));
const teamIncome = Math.round(calcGroupVolume * (calcTeamPct / 100));
const leaderIncome = Math.round(calcLeaderVolume * (calcLeaderPct / 100));
const totalEstimated = retailIncome + activityIncome + teamIncome + leaderIncome;
const focusLabels: Record<LearningFocus, string> = {
sales: lang === 'uk' ? 'Клієнти та особисті продажі (-30%)' : 'Клиенты и личные продажи (-30%)',
team: lang === 'uk' ? 'Побудова команди та рекрутинг U’life' : 'Построение команды и рекрутинг U’life',
product: lang === 'uk' ? 'Експертиза у фітокомплексах та програмах' : 'Экспертиза в фитокомплексах и программах',
};
const timeLabels: Record<DailyTimeBudget, string> = {
'30m': lang === 'uk' ? '30–40 хв / день' : '30–40 мин / день',
'1_2h': lang === 'uk' ? '1–2 год / день' : '1–2 ч / день',
'3h_plus': lang === 'uk' ? '3+ год / день (фокус на лідерство)' : '3+ ч / день (фокус на лидерство)',
};
return (
{getRankLabel(profile.rank, lang)} · {profile.city || t.cityFallback}
{isAdmin ?  · ${t.adminLabel} : ''}
{profile.displayName}
{t.goalLabel} ПО {profile.personalVolumeGoal} Б · ГО {profile.groupVolumeGoal} Б
<button
type="button"
onClick={handleExportExcel}
disabled={exportBusy !== null}
className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
>

Excel (.xlsx)

<button
type="button"
onClick={() => void handleExportPDF()}
disabled={exportBusy !== null}
className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
>

{exportBusy === 'pdf' ? t.exportBusyPDF : 'PDF (.pdf)'}

<button
type="button"
onClick={() => void onSignOut()}
className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D] transition-colors whitespace-nowrap"
>

{t.signOut}

{/* Клуб Здорових і Багатих — status / request form / admin alert */}
{isAdmin ? (
pendingClubRequestsCount > 0 && (
{lang === 'uk'
? Нові заявки до Клубу Здорових і Багатих: ${pendingClubRequestsCount}
: Новые заявки в Клуб Здоровых и Богатых: ${pendingClubRequestsCount}}



{lang === 'uk' ? 'Переглянути заявки' : 'Просмотреть заявки'}


)
) : clubMembership?.status === 'approved' ? (
{lang === 'uk'
? 'Доступ до Клубу Здорових і Багатих надано!'
: 'Доступ в Клуб Здоровых и Богатых выдан!'}
{clubMembership.adminComment
? clubMembership.adminComment
: lang === 'uk'
? 'Ексклюзивні навчальні матеріали, методички та анонси подій уже відкриті для вас.'
: 'Эксклюзивные учебные материалы, методички и анонсы событий уже открыты для вас.'}
{lang === 'uk' ? 'Перейти до Клубу' : 'Перейти в Клуб'}


{!clubMembership.approvedNoticeSeen && (
<button
type="button"
onClick={() => void onMarkClubNoticeSeen()}
aria-label={lang === 'uk' ? 'Позначити прочитаним' : 'Отметить прочитанным'}
className="p-2 text-[#3F5449] hover:text-[#15241D] rounded-lg"
>


)}

) : clubMembership?.status === 'pending' ? (
{lang === 'uk'
? 'Запит до Клубу Здорових і Багатих очікує підтвердження'
: 'Запрос в Клуб Здоровых и Богатых ожидает подтверждения'}
{lang === 'uk'
? 'Базовий курс із 16 кроків відкритий вільно. Щойно адміністратор схвалить вступ, тут з’явиться сповіщення.'
: 'Базовый курс из 16 шагов открыт свободно. Как только администратор одобрит вступление, здесь появится уведомление.'}
{lang === 'uk' ? 'Сторінка Клубу' : 'Страница Клуба'}

) : (
{clubMembership?.status === 'rejected' ? (

) : (

)}
{clubMembership?.status === 'rejected'
? lang === 'uk'
? 'Запит до Клубу Здорових і Багатих було відхилено'
: 'Запрос в Клуб Здоровых и Богатых был отклонён'
: lang === 'uk'
? 'Клуб Здорових і Багатих'
: 'Клуб Здоровых и Богатых'}
{clubMembership?.status === 'rejected' && clubMembership.adminComment
? clubMembership.adminComment
: lang === 'uk'
? 'Навчання в кабінеті вільне, а доступ до матеріалів та подій Клубу надається адміністратором за запитом.'
: 'Обучение в кабинете свободно, а доступ к материалам и событиям Клуба выдаётся администратором по запросу.'}
{!clubFormOpen && (
<button
type="button"
onClick={() => {
setClubError(null);
setClubNoteDraft(clubMembership?.note || '');
setClubFormOpen(true);
}}
className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors self-start sm:self-auto whitespace-nowrap"
>
{clubMembership?.status === 'rejected'
? lang === 'uk'
? 'Подати запит повторно'
: 'Подать запрос повторно'
: lang === 'uk'
? 'Запросити доступ до Клубу'
: 'Запросить доступ в Клуб'}

)}
{clubFormOpen && (
<form
onSubmit={async (e) => {
e.preventDefault();
setClubBusy(true);
setClubError(null);
try {
await onRequestClubAccess(clubNoteDraft.trim());
setClubFormOpen(false);
setSaveNotice(
lang === 'uk'
? 'Запит на вступ до Клубу Здорових і Багатих надіслано адміністратору.'
: 'Запрос на вступление в Клуб Здоровых и Богатых отправлен администратору.',
);
setTimeout(() => setSaveNotice(null), 3200);
} catch (err: unknown) {
setClubError(
err instanceof Error
? err.message
: lang === 'uk'
? 'Не вдалося надіслати запит.'
: 'Не удалось отправить запрос.',
);
} finally {
setClubBusy(false);
}
}}
className="pt-3 border-t border-[#E7EFE9] space-y-2.5"
>
{lang === 'uk'
? 'Коротка нотатка для адміністратора (необов’язково)'
: 'Короткая заметка для администратора (необязательно)'}
<textarea
rows={2}
maxLength={CLUB_LIMITS.note}
value={clubNoteDraft}
onChange={(e) => setClubNoteDraft(e.target.value)}
placeholder={
lang === 'uk'
? 'Розкажіть коротко про ваш етап у бізнесі або місто…'
: 'Расскажите коротко о вашем этапе в бизнесе или городе…'
}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
{clubError && {clubError}}


{clubBusy
? lang === 'uk'
? 'Надсилання…'
: 'Отправка…'
: lang === 'uk'
? 'Надіслати запит'
: 'Отправить запрос'}

<button
type="button"
onClick={() => setClubFormOpen(false)}
className="px-3 py-2 text-xs text-[#4E6358]"
>
{t.cancel}



)}
)}
{t.kpiTraining}
{completionPct}%
{completedSteps} {t.kpiStepsOf} {roadmap.length} {t.kpiStepsWord}
{lang === 'uk' ? 'Останній ПО (бали)' : 'Последний ПО (баллы)'}
{latestMetric ? latestMetric.personalVolume : 0}
{latestMetric ? latestMetric.monthKey : t.kpiNoData}
{lang === 'uk' ? 'Останній ГО (бали)' : 'Последний ГО (баллы)'}
{latestMetric ? latestMetric.groupVolume : 0}
{latestMetric ? latestMetric.monthKey : t.kpiNoData}
{t.kpiClientsPartners}
{totalClients} / {totalPartners}
{t.kpiForMonths} {sortedMetrics.length} {t.kpiMonthsWord}
{saveNotice && (

{saveNotice}

)}
{(['roadmap', 'metrics', 'calculator', 'reports', 'messages'] as CabinetTab[]).map((tabKey) => {
const label =
tabKey === 'messages'
? isAdmin
? lang === 'uk'
? 'Повідомлення і розсилка'
: 'Сообщения и рассылка'
: lang === 'uk'
? 'Зв’язок з адміном'
: 'Связь с админом'
: t.tabs[tabKey];
return (
<button
key={tabKey}
type="button"
onClick={() => {
if (tabKey === 'reports') syncProfileDraft();
setTab(tabKey);
}}
className={px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${ tab === tabKey ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358] hover:text-[#15241D]' }}
>
{label}
{tabKey === 'messages' && unreadMessagesBadge > 0 && (

{unreadMessagesBadge}

)}

);
})}
{tab === 'roadmap' && (

{/* Personalized Learning Configurator */}
{lang === 'uk'
? 'Індивідуальне навчання під ваші вподобання та час'
: 'Индивидуальное обучение под ваши предпочтения и время'}
{lang === 'uk'
? 'Оберіть ваш пріоритетний фокус і доступний час на день — ШІ-наставник сформує персональний план із завданнями та контролем виконання.'
: 'Выберите ваш приоритетный фокус и доступное время в день — ИИ-наставник сформирует персональный план с заданиями и контролем выполнения.'}
<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? Мене звати ${profile.displayName}. Склади для мене індивідуальне покрокове навчання на тиждень. Мій фокус: «${focusLabels[learningFocus]}», вільний час: ${timeLabels[dailyTime]}. Дай 3 конкретні практичні завдання і перевір їх виконання, коли я надішлю звіт.
: Меня зовут ${profile.displayName}. Составь для меня индивидуальное пошаговое обучение на неделю. Мой фокус: «${focusLabels[learningFocus]}», свободное время: ${timeLabels[dailyTime]}. Дай 3 конкретных практических задания и проверь их выполнение, когда я пришлю отчёт.,
'onboarding',
)
}
className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-xl hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0"
>
{lang === 'uk' ? 'Сформувати мій маршрут із ШІ' : 'Сформировать мой маршрут с ИИ'}


{lang === 'uk' ? 'Ваш пріоритетний напрямок:' : 'Ваше приоритетное направление:'}
{(['sales', 'team', 'product'] as LearningFocus[]).map((fKey) => (
<button
key={fKey}
type="button"
onClick={() => setLearningFocus(fKey)}
className={px-3 py-1.5 text-xs rounded-lg border transition-colors ${ learningFocus === fKey ? 'bg-[#1E4D38] text-white border-[#1E4D38]' : 'bg-[#F7F9F7] text-[#3F5449] border-[#D7E2D9] hover:border-[#1E4D38]' }}
>
{focusLabels[fKey]}

))}

{lang === 'uk' ? 'Скільки часу готові приділяти щодня:' : 'Сколько времени готовы уделять ежедневно:'}
{(['30m', '1_2h', '3h_plus'] as DailyTimeBudget[]).map((tKey) => (
<button
key={tKey}
type="button"
onClick={() => setDailyTime(tKey)}
className={px-3 py-1.5 text-xs rounded-lg border transition-colors ${ dailyTime === tKey ? 'bg-[#1E4D38] text-white border-[#1E4D38]' : 'bg-[#F7F9F7] text-[#3F5449] border-[#D7E2D9] hover:border-[#1E4D38]' }}
>
{timeLabels[tKey]}

))}


{/* Downloadable Ready-to-Use Work Scripts */}
{lang === 'uk'
? 'Готові робочі скрипти та чек-листи для скачування'
: 'Готовые рабочие скрипты и чек-листы для скачивания'}
{lang === 'uk'
? 'Завантажуйте перевірені шаблони діалогів, відповідей на заперечення та таблицю «Успішного старту» у зручному текстовому форматі.'
: 'Скачивайте проверенные шаблоны диалогов, ответов на возражения и таблицу «Успешного старта» в удобном текстовом формате.'}
{WORK_SCRIPTS.map((script) => (



{lang === 'uk' ? script.titleUk : script.titleRu}
{lang === 'uk' ? script.descUk : script.descRu}
<button
type="button"
onClick={() =>
downloadTextFile(
script.filename,
lang === 'uk' ? script.contentUk : script.contentRu,
)
}
className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
>

{lang === 'uk' ? 'Завантажити (.txt)' : 'Скачать (.txt)'}

<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? Адаптуй під мою ситуацію та цільову аудиторію цей матеріал: «${script.titleUk}».
: Адаптируй под мою ситуацию и целевую аудиторию этот материал: «${script.titleRu}».,
'objections',
)
}
className="text-xs font-medium text-[#1E4D38] hover:underline whitespace-nowrap"
>
{lang === 'uk' ? 'Адаптувати в чаті' : 'Адаптировать в чате'}



))}
{t.overallProgress}

{completedSteps} / {roadmap.length} ({completionPct}%)



<div
className="h-full bg-[#1E4D38] transition-all duration-300"
style={{ width: ${completionPct}% }}
/>

{stages.map((stage) => (
0{stage.num}. {stage.title}


{stage.steps.map((step) => {
const entry = progress[step.id];
const done = Boolean(entry?.completed);
const isEditing = editingStepId === step.id;
return (


<button
type="button"
onClick={() => void onToggleStep(step.id, !done, entry?.note || '')}
className="mt-0.5 shrink-0 text-[#1E4D38] hover:opacity-80"
>
{done ? (

) : (

)}



<h3
className={text-sm sm:text-base font-semibold ${ done ? 'text-[#4E6358] line-through' : 'text-[#15241D]' }}
>
{step.stepNumber}. {step.title}


<button
type="button"
onClick={() => {
if (isEditing) {
setEditingStepId(null);
} else {
setEditingStepId(step.id);
setStepNoteDraft(entry?.note || '');
}
}}
className="text-[#4E6358] hover:text-[#15241D] underline underline-offset-4 whitespace-nowrap"
>
{entry?.note ? t.editNote : t.addNote}

<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? Перевір моє виконання практичного завдання за кроком №${step.stepNumber} «${step.title}» (${step.actionTask}). ${ entry?.note ? Мій звіт: ${entry.note} : 'Допоможи мені виконати це завдання покроково та дай зворотний зв’язок.' }
: Проверь моё выполнение практического задания по шагу №${step.stepNumber} «${step.title}» (${step.actionTask}). ${ entry?.note ? Мой отчёт: ${entry.note} : 'Помоги мне выполнить это задание пошагово и дай обратную связь.' },
'onboarding',
)
}
className="inline-flex items-center gap-1 font-medium text-[#1E4D38] hover:text-[#123324] whitespace-nowrap"
>

{lang === 'uk' ? 'Перевірити з ШІ' : 'Проверить с ИИ'}


{step.description}
{t.practicePrefix} {step.actionTask}
{entry?.note && !isEditing && (
{t.notePrefix} {entry.note}
)}
{isEditing && (

<textarea
rows={2}
maxLength={1500}
value={stepNoteDraft}
onChange={(e) => setStepNoteDraft(e.target.value)}
placeholder={
lang === 'uk'
? 'Впишіть ваш звіт по завданню або результат, щоб надіслати його на перевірку ШІ…'
: 'Впишите ваш отчёт по заданию или результат, чтобы отправить его на проверку ИИ…'
}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

<button
type="button"
onClick={async () => {
await onToggleStep(step.id, true, stepNoteDraft.trim());
setEditingStepId(null);
}}
className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E4D38] rounded-md hover:bg-[#163B2B]"
>
{lang === 'uk' ? 'Зберегти звіт і зарахувати крок' : 'Сохранить отчёт и зачесть шаг'}

<button
type="button"
onClick={() => setEditingStepId(null)}
className="px-3 py-1.5 text-xs text-[#4E6358]"
>
{t.cancel}



)}



);
})}

))}

)}
{tab === 'metrics' && (


<form
onSubmit={(e) => void handleMetricSubmit(e)}
className="lg:col-span-4 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4"
>

{t.metricsFormTitle}

{t.monthLabel}
<input
type="month"
required
value={monthKey}
onChange={(e) => setMonthKey(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>


{lang === 'uk' ? 'ПО (бали)' : 'ПО (баллы)'}
<input
type="number"
min="0"
value={loVal}
onChange={(e) => setLoVal(e.target.value)}
placeholder="100"
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
/>

{lang === 'uk' ? 'ГО (бали)' : 'ГО (баллы)'}
<input
type="number"
min="0"
value={goVal}
onChange={(e) => setGoVal(e.target.value)}
placeholder="400"
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
/>

{t.clientsLabel}
<input
type="number"
min="0"
value={clientsVal}
onChange={(e) => setClientsVal(e.target.value)}
placeholder="6"
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
/>

{t.partnersLabel}
<input
type="number"
min="0"
value={partnersVal}
onChange={(e) => setPartnersVal(e.target.value)}
placeholder="2"
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
/>


{t.incomeLabel}
<input
type="number"
min="0"
value={incomeVal}
onChange={(e) => setIncomeVal(e.target.value)}
placeholder="9500"
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
/>

{metricError && {metricError}}


{t.saveMonthBtn}

{t.chartTitle}

{sortedMetrics.length > 0 && (
<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? 'Проаналізуй мою динаміку показників ПО, ГО та нових партнерів за останні місяці і підкажи, що покращити в наступному місяці за методикою PDCA.'
: 'Проанализируй мою динамику показателей ПО, ГО и новых партнёров за последние месяцы и подскажи, что улучшить в следующем месяце по методике PDCA.',
'business',
)
}
className="text-xs font-medium text-[#1E4D38] hover:underline"
>
{lang === 'uk' ? 'Аналіз прогресу з ШІ →' : 'Анализ прогресса с ИИ →'}

)}

{sortedMetrics.length === 0 ? (
{t.chartEmpty}
) : (


<BarChart data={sortedMetrics} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>

<XAxis dataKey="monthKey" tick={{ fontSize: 12, fill: '#4E6358' }} />
<YAxis tick={{ fontSize: 12, fill: '#4E6358' }} />
<Tooltip
contentStyle={{
borderRadius: '10px',
borderColor: '#D7E2D9',
fontSize: '12px',
}}
/>
<Legend wrapperStyle={{ fontSize: '12px' }} />
<Bar
dataKey="personalVolume"
name={lang === 'uk' ? 'ПО (бали)' : 'ПО (баллы)'}
fill="#7CA38E"
radius={[4, 4, 0, 0]}
/>
<Bar
dataKey="groupVolume"
name={lang === 'uk' ? 'ГО (бали)' : 'ГО (баллы)'}
fill="#1E4D38"
radius={[4, 4, 0, 0]}
/>



)}

{sortedMetrics.length > 0 && (
{sortedMetrics.map((m) => (
))}

{lang === 'uk' ? 'Місяць' : 'Месяц'}	ПО	ГО	{lang === 'uk' ? 'Клієнти' : 'Клиенты'}	{lang === 'uk' ? 'Партнери' : 'Партнёры'}	{lang === 'uk' ? 'Дохід' : 'Доход'}	{lang === 'uk' ? 'Дія' : 'Действие'}
{m.monthKey}
	{m.personalVolume}	{m.groupVolume}	{m.newClients}	{m.newPartners}	{m.estimatedIncome}	

Що додано та оновлено в кабінеті партнера:Экспортировать в Таблицы
)}

)}
{tab === 'calculator' && (



{t.calcTitle}
{lang === 'uk'
? 'Орієнтовний розрахунок за маркетинг-планом U’life (курс: 1 бал = 30 грн, 100 балів = 3 000 грн; правило балансу гілок 60/40).'
: 'Ориентировочный расчёт по маркетинг-плану U’life (курс: 1 балл = 30 грн, 100 баллов = 3 000 грн; правило баланса веток 60/40).'}
{t.calcRetail}

{calcRetailSales.toLocaleString(localeTag)} грн


<input
type="range"
min={0}
max={80000}
step={1000}
value={calcRetailSales}
onChange={(e) => setCalcRetailSales(Number(e.target.value))}
className="w-full accent-[#1E4D38]"
/>
{lang === 'uk' ? 'Обсяг структури (ОС, 3 покоління) у грн' : 'Объём структуры (ОС, 3 поколения) в грн'}


{calcGroupVolume.toLocaleString(localeTag)} грн ({Math.round(calcGroupVolume / 30)} Б)


<input
type="range"
min={0}
max={500000}
step={3000}
value={calcGroupVolume}
onChange={(e) => setCalcGroupVolume(Number(e.target.value))}
className="w-full accent-[#1E4D38]"
/>
{lang === 'uk' ? 'Премія за Активну кваліфікацію (АК)' : 'Премия за Активную квалификацию (АК)'}
<select
value={calcActivityPct}
onChange={(e) => setCalcActivityPct(Number(e.target.value))}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
>
{[0, 8, 16, 24, 28, 29, 30, 31, 32].map((pct) => (

{pct}%

))}


{lang === 'uk' ? 'Основний бонус (15% або 20%)' : 'Основной бонус (15% или 20%)'}
<select
value={calcTeamPct}
onChange={(e) => setCalcTeamPct(Number(e.target.value))}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
>
{[0, 15, 20].map((pct) => (

{pct === 0 ? t.calcTeamNone : ${pct}%}

))}


{t.calcLeaderVol}
<input
type="number"
min={0}
step={5000}
value={calcLeaderVolume}
onChange={(e) => setCalcLeaderVolume(Math.max(0, Number(e.target.value) || 0))}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
/>

{t.calcLeaderPct}
<select
value={calcLeaderPct}
onChange={(e) => setCalcLeaderPct(Number(e.target.value))}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
>
{[5, 8, 10].map((pct) => (

{pct}%

))}




{t.calcTotalLabel}
{totalEstimated.toLocaleString(localeTag)} {t.currency}
{lang === 'uk' ? 'Клієнтський бонус (30%)' : 'Клиентский бонус (30%)'}

{retailIncome.toLocaleString(localeTag)}



{lang === 'uk'
? Премія за АК (${calcActivityPct}%)
: Премия за АК (${calcActivityPct}%)}

{activityIncome.toLocaleString(localeTag)}



{lang === 'uk'
? Основний бонус (${calcTeamPct}%)
: Основной бонус (${calcTeamPct}%)}

{teamIncome.toLocaleString(localeTag)}



{lang === 'uk'
? Лідерська премія (${calcLeaderPct}%)
: Лидерская премия (${calcLeaderPct}%)}

{leaderIncome.toLocaleString(localeTag)}


<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? Мій цільовий орієнтир в U’life — близько ${totalEstimated.toLocaleString(localeTag)} грн на місяць (особисті продажі ${calcRetailSales} грн, ОС ${calcGroupVolume} грн / ${Math.round(calcGroupVolume / 30)} балів). Склади реалістичний план дій на 90 днів для досягнення цієї цілі з урахуванням балансу гілок 60/40.
: Мой целевой ориентир в U’life — около ${totalEstimated.toLocaleString(localeTag)} грн в месяц (личные продажи ${calcRetailSales} грн, ОС ${calcGroupVolume} грн / ${Math.round(calcGroupVolume / 30)} баллов). Составь реалистичный план действий на 90 дней для достижения этой цели с учётом баланса веток 60/40.,
'business',
)
}
className="w-full py-2.5 px-4 text-sm font-medium text-[#122B20] bg-white rounded-lg hover:bg-[#EDF2EE] transition-colors"
>
{t.calcPlanBtn}



)}
{tab === 'reports' && (

<form
onSubmit={(e) => void handleProfileSave(e)}
className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4"
>
{t.profileTitle}

{t.labelName}
<input
type="text"
required
maxLength={120}
value={pName}
onChange={(e) => setPName(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
/>

{t.labelCity}
<input
type="text"
maxLength={100}
value={pCity}
onChange={(e) => setPCity(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
/>

{t.labelRank}
<select
value={pRank}
onChange={(e) => setPRank(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
>
{PARTNER_RANKS.map((r) => (

{getRankLabel(r, lang)}

))}


{t.labelRef}
<input
type="text"
maxLength={40}
value={pRef}
onChange={(e) => setPRef(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
/>

{lang === 'uk' ? 'Ціль по ПО (балів на місяць)' : 'Цель по ПО (баллов в месяц)'}
<input
type="number"
min={0}
max={100000}
value={pLoGoal}
onChange={(e) => setPLoGoal(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
/>

{lang === 'uk' ? 'Ціль по ГО (балів на місяць)' : 'Цель по ГО (баллов в месяц)'}
<input
type="number"
min={0}
max={1000000}
value={pGoGoal}
onChange={(e) => setPGoGoal(e.target.value)}
className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
/>



{t.saveChanges}

{t.exportTitle}
{t.exportSub}
<button
type="button"
onClick={handleExportExcel}
disabled={exportBusy !== null}
className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-xl hover:bg-[#E4EEE6] transition-colors"
>

{t.exportExcel}

<button
type="button"
onClick={() => void handleExportPDF()}
disabled={exportBusy !== null}
className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#1E4D38] rounded-xl hover:bg-[#163B2B] transition-colors"
>

{exportBusy === 'pdf' ? t.exportBusyPDF : t.exportPDF}

{t.exportHint}
)}
{tab === 'messages' && (

)}

);
}
