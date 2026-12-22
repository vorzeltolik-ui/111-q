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
  readAdminMessageIds: Set<string>;
  registeredPartners: RegisteredPartnerSummary[];
  unreadMessagesBadge: number;
  openMessagesSignal: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSaveProfile: (updated: Partial<PartnerProfileData>) => Promise<void>;
  onToggleStep: (stepId: string, completed: boolean, note: string) => Promise<void>;
  onSaveMetric: (entry: MetricEntry) => Promise<void>;
  onDeleteMetric: (monthKey: string) => Promise<void>;
  onRequestClubAccess: (note: string) => Promise<void>;
  onMarkClubNoticeSeen: () => Promise<void>;
  onSendSupportMessage: (payload: SendSupportMessagePayload) => Promise<void>;
  onDeleteSupportMessage: (id: string) => Promise<void>;
  onMarkSupportReplyRead: (id: string) => Promise<void>;
  onAdminReplySupportMessage: (id: string, reply: string) => Promise<void>;
  onSendAdminMessage: (payload: SendAdminMessagePayload) => Promise<number>;
  onDeleteAdminMessage: (id: string) => Promise<void>;
  onMarkAdminMessageRead: (id: string) => Promise<void>;
  onMarkAllAdminMessagesRead: () => Promise<void>;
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

  const [tab, setTab] = useState<CabinetTab>('roadmap');
  const [authError, setAuthError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<'xlsx' | 'pdf' | null>(null);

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
  const [calcTeamPct, setCalcTeamPct] = useState(15);
  const [calcLeaderVolume, setCalcLeaderVolume] = useState(0);
  const [calcLeaderPct, setCalcLeaderPct] = useState(5);

  const [pName, setPName] = useState(profile?.displayName || '');
  const [pCity, setPCity] = useState(profile?.city || '');
  const [pRank, setPRank] = useState(profile?.rank || PARTNER_RANKS[0]);
  const [pLoGoal, setPLoGoal] = useState(String(profile?.personalVolumeGoal ?? 200));
  const [pGoGoal, setPGoGoal] = useState(String(profile?.groupVolumeGoal ?? 1500));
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
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-sm text-[#4E6358]">
        {t.loading}
      </div>
    );
  }

  if (!isSignedIn || !profile) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="bg-white border border-[#D7E2D9] rounded-2xl p-8 sm:p-12 text-center space-y-6">
          <p className="text-xs text-[#4E6358]">{t.guestKicker}</p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#15241D] leading-tight text-balance">
            {t.guestTitle}
          </h1>
          <p className="text-sm sm:text-base text-[#3F5449] max-w-2xl mx-auto leading-relaxed">
            {t.guestSub}
          </p>

          <div className="grid sm:grid-cols-3 gap-4 max-w-2xl mx-auto text-left pt-2">
            <div className="p-4 bg-[#F4F7F4] rounded-xl">
              <p className="text-sm font-semibold text-[#15241D]">{t.feat1Title}</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.feat1Sub}</p>
            </div>
            <div className="p-4 bg-[#F4F7F4] rounded-xl">
              <p className="text-sm font-semibold text-[#15241D]">{t.feat2Title}</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.feat2Sub}</p>
            </div>
            <div className="p-4 bg-[#F4F7F4] rounded-xl">
              <p className="text-sm font-semibold text-[#15241D]">{t.feat3Title}</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.feat3Sub}</p>
            </div>
          </div>

          {authError && (
            <p className="text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg px-4 py-2.5 max-w-md mx-auto">
              {authError}
            </p>
          )}

          <div className="pt-2">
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
            </button>
          </div>
        </div>
      </div>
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
      lang === 'uk' ? `Показники за ${monthKey} збережено.` : `Показатели за ${monthKey} сохранены.`,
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

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16 space-y-6">
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div>
          <p className="text-xs text-[#4E6358] mb-1">
            {getRankLabel(profile.rank, lang)} · {profile.city || t.cityFallback}
            {isAdmin ? ` · ${t.adminLabel}` : ''}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#15241D] leading-tight">
            {profile.displayName}
          </h1>
          <p className="text-xs text-[#5A7064] mt-1 tabular-nums">
            {t.goalLabel} ЛО {profile.personalVolumeGoal} · ГО {profile.groupVolumeGoal}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportBusy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => void handleExportPDF()}
            disabled={exportBusy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {exportBusy === 'pdf' ? t.exportBusyPDF : 'PDF (.pdf)'}
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t.signOut}
          </button>
        </div>
      </section>

      {/* Клуб Здорових і Багатих — status / request form / admin alert */}
      {isAdmin ? (
        pendingClubRequestsCount > 0 && (
          <section className="bg-[#FCF7EC] border border-[#EAD9B0] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm text-[#6B460E]">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'uk'
                  ? `Нові заявки до Клубу Здорових і Багатих: ${pendingClubRequestsCount}`
                  : `Новые заявки в Клуб Здоровых и Богатых: ${pendingClubRequestsCount}`}
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenClub}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors self-start sm:self-auto whitespace-nowrap"
            >
              {lang === 'uk' ? 'Переглянути заявки' : 'Просмотреть заявки'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>
        )
      ) : clubMembership?.status === 'approved' ? (
        <section className="bg-[#ECF6EF] border border-[#BBD8C5] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#1E4D38] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#15241D]">
                {lang === 'uk'
                  ? 'Доступ до Клубу Здорових і Багатих надано!'
                  : 'Доступ в Клуб Здоровых и Богатых выдан!'}
              </p>
              <p className="text-xs text-[#2B4337] mt-0.5">
                {clubMembership.adminComment
                  ? clubMembership.adminComment
                  : lang === 'uk'
                    ? 'Ексклюзивні навчальні матеріали, методички та анонси подій уже відкриті для вас.'
                    : 'Эксклюзивные учебные материалы, методички и анонсы событий уже открыты для вас.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenClub}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
            >
              {lang === 'uk' ? 'Перейти до Клубу' : 'Перейти в Клуб'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {!clubMembership.approvedNoticeSeen && (
              <button
                type="button"
                onClick={() => void onMarkClubNoticeSeen()}
                aria-label={lang === 'uk' ? 'Позначити прочитаним' : 'Отметить прочитанным'}
                className="p-2 text-[#3F5449] hover:text-[#15241D] rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </section>
      ) : clubMembership?.status === 'pending' ? (
        <section className="bg-[#FCF7EC] border border-[#EAD9B0] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#8A5A12] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#15241D]">
                {lang === 'uk'
                  ? 'Запит до Клубу Здорових і Багатих очікує підтвердження'
                  : 'Запрос в Клуб Здоровых и Богатых ожидает подтверждения'}
              </p>
              <p className="text-xs text-[#6B460E] mt-0.5">
                {lang === 'uk'
                  ? 'Базовий курс із 16 кроків відкритий вільно. Щойно адміністратор схвалить вступ, тут з’явиться сповіщення.'
                  : 'Базовый курс из 16 шагов открыт свободно. Как только администратор одобрит вступление, здесь появится уведомление.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenClub}
            className="text-xs font-medium text-[#1E4D38] hover:underline whitespace-nowrap self-start sm:self-auto"
          >
            {lang === 'uk' ? 'Сторінка Клубу' : 'Страница Клуба'}
          </button>
        </section>
      ) : (
        <section className="bg-white border border-[#D7E2D9] rounded-2xl px-5 py-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              {clubMembership?.status === 'rejected' ? (
                <XCircle className="w-5 h-5 text-[#8E2A2A] shrink-0 mt-0.5" />
              ) : (
                <Users className="w-5 h-5 text-[#1E4D38] shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-sm font-semibold text-[#15241D]">
                  {clubMembership?.status === 'rejected'
                    ? lang === 'uk'
                      ? 'Запит до Клубу Здорових і Багатих було відхилено'
                      : 'Запрос в Клуб Здоровых и Богатых был отклонён'
                    : lang === 'uk'
                      ? 'Клуб Здорових і Багатих'
                      : 'Клуб Здоровых и Богатых'}
                </p>
                <p className="text-xs text-[#4E6358] mt-0.5">
                  {clubMembership?.status === 'rejected' && clubMembership.adminComment
                    ? clubMembership.adminComment
                    : lang === 'uk'
                      ? 'Навчання в кабінеті вільне, а доступ до матеріалів та подій Клубу надається адміністратором за запитом.'
                      : 'Обучение в кабинете свободно, а доступ к материалам и событиям Клуба выдаётся администратором по запросу.'}
                </p>
              </div>
            </div>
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
              </button>
            )}
          </div>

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
              <label className="block text-xs font-medium text-[#3B5246]">
                {lang === 'uk'
                  ? 'Коротка нотатка для адміністратора (необов’язково)'
                  : 'Короткая заметка для администратора (необязательно)'}
              </label>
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
              {clubError && <p className="text-xs text-[#7B1E1E]">{clubError}</p>}
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={clubBusy}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
                >
                  {clubBusy
                    ? lang === 'uk'
                      ? 'Надсилання…'
                      : 'Отправка…'
                    : lang === 'uk'
                      ? 'Надіслати запит'
                      : 'Отправить запрос'}
                </button>
                <button
                  type="button"
                  onClick={() => setClubFormOpen(false)}
                  className="px-3 py-2 text-xs text-[#4E6358]"
                >
                  {t.cancel}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#D7E2D9] rounded-xl p-5">
          <p className="text-xs text-[#5A7064]">{t.kpiTraining}</p>
          <p className="font-mono text-2xl font-medium text-[#1E4D38] mt-1 tabular-nums">
            {completionPct}%
          </p>
          <p className="text-xs text-[#4E6358] mt-1 tabular-nums">
            {completedSteps} {t.kpiStepsOf} {roadmap.length} {t.kpiStepsWord}
          </p>
        </div>
        <div className="bg-white border border-[#D7E2D9] rounded-xl p-5">
          <p className="text-xs text-[#5A7064]">{t.kpiLastLO}</p>
          <p className="font-mono text-2xl font-medium text-[#15241D] mt-1 tabular-nums">
            {latestMetric ? latestMetric.personalVolume : 0}
          </p>
          <p className="text-xs text-[#4E6358] mt-1">
            {latestMetric ? latestMetric.monthKey : t.kpiNoData}
          </p>
        </div>
        <div className="bg-white border border-[#D7E2D9] rounded-xl p-5">
          <p className="text-xs text-[#5A7064]">{t.kpiLastGO}</p>
          <p className="font-mono text-2xl font-medium text-[#15241D] mt-1 tabular-nums">
            {latestMetric ? latestMetric.groupVolume : 0}
          </p>
          <p className="text-xs text-[#4E6358] mt-1">
            {latestMetric ? latestMetric.monthKey : t.kpiNoData}
          </p>
        </div>
        <div className="bg-white border border-[#D7E2D9] rounded-xl p-5">
          <p className="text-xs text-[#5A7064]">{t.kpiClientsPartners}</p>
          <p className="font-mono text-2xl font-medium text-[#15241D] mt-1 tabular-nums">
            {totalClients} / {totalPartners}
          </p>
          <p className="text-xs text-[#4E6358] mt-1 tabular-nums">
            {t.kpiForMonths} {sortedMetrics.length} {t.kpiMonthsWord}
          </p>
        </div>
      </section>

      {saveNotice && (
        <div className="px-4 py-2.5 text-sm text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg">
          {saveNotice}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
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
              className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                tab === tabKey ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              <span>{label}</span>
              {tabKey === 'messages' && unreadMessagesBadge > 0 && (
                <span className="px-1.5 py-0.5 text-[11px] font-mono leading-none rounded bg-[#1E4D38] text-white tabular-nums">
                  {unreadMessagesBadge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'roadmap' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#D7E2D9] rounded-xl p-5">
            <div className="flex items-center justify-between text-xs text-[#4E6358] mb-2">
              <span>{t.overallProgress}</span>
              <span className="font-mono font-medium text-[#1E4D38] tabular-nums">
                {completedSteps} / {roadmap.length} ({completionPct}%)
              </span>
            </div>
            <div className="w-full h-2 bg-[#E5EDE7] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1E4D38] transition-all duration-300"
                style={{ width: `${completionPct}%` }}
              />
            </div>
          </div>

          {stages.map((stage) => (
            <section key={stage.num} className="space-y-3">
              <h2 className="font-display text-2xl font-semibold text-[#15241D]">
                0{stage.num}. {stage.title}
              </h2>
              <div className="bg-white border border-[#D7E2D9] rounded-xl divide-y divide-[#E7EFE9]">
                {stage.steps.map((step) => {
                  const entry = progress[step.id];
                  const done = Boolean(entry?.completed);
                  const isEditing = editingStepId === step.id;
                  return (
                    <div key={step.id} className="p-5">
                      <div className="flex items-start gap-3.5">
                        <button
                          type="button"
                          onClick={() => void onToggleStep(step.id, !done, entry?.note || '')}
                          className="mt-0.5 shrink-0 text-[#1E4D38] hover:opacity-80"
                        >
                          {done ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5 text-[#9BB0A2]" />
                          )}
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <h3
                              className={`text-sm sm:text-base font-semibold ${
                                done ? 'text-[#4E6358] line-through' : 'text-[#15241D]'
                              }`}
                            >
                              {step.stepNumber}. {step.title}
                            </h3>
                            <div className="flex items-center gap-3 text-xs shrink-0">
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
                              </button>
                              <button
                                type="button"
                                onClick={() => onAskMentor(step.mentorPrompt, 'onboarding')}
                                className="inline-flex items-center gap-1 font-medium text-[#1E4D38] hover:text-[#123324] whitespace-nowrap"
                              >
                                {t.toMentor}
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <p className="text-sm text-[#4E6358] mt-1 leading-relaxed">
                            {step.description}
                          </p>
                          <p className="text-xs text-[#2B4337] mt-2">
                            {t.practicePrefix} {step.actionTask}
                          </p>
                          {entry?.note && !isEditing && (
                            <p className="mt-2.5 text-xs text-[#3D5247] bg-[#F4F7F4] rounded-lg px-3 py-2">
                              {t.notePrefix} {entry.note}
                            </p>
                          )}
                          {isEditing && (
                            <div className="mt-3 space-y-2">
                              <textarea
                                rows={2}
                                maxLength={1500}
                                value={stepNoteDraft}
                                onChange={(e) => setStepNoteDraft(e.target.value)}
                                className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                              />
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await onToggleStep(step.id, done, stepNoteDraft.trim());
                                    setEditingStepId(null);
                                  }}
                                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E4D38] rounded-md hover:bg-[#163B2B]"
                                >
                                  {t.save}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingStepId(null)}
                                  className="px-3 py-1.5 text-xs text-[#4E6358]"
                                >
                                  {t.cancel}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {tab === 'metrics' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => void handleMetricSubmit(e)}
              className="lg:col-span-4 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4"
            >
              <h2 className="font-sans text-base font-semibold text-[#15241D]">
                {t.metricsFormTitle}
              </h2>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.monthLabel}
                </label>
                <input
                  type="month"
                  required
                  value={monthKey}
                  onChange={(e) => setMonthKey(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">{t.loLabel}</label>
                  <input
                    type="number"
                    min="0"
                    value={loVal}
                    onChange={(e) => setLoVal(e.target.value)}
                    placeholder="250"
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">{t.goLabel}</label>
                  <input
                    type="number"
                    min="0"
                    value={goVal}
                    onChange={(e) => setGoVal(e.target.value)}
                    placeholder="1800"
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {t.clientsLabel}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={clientsVal}
                    onChange={(e) => setClientsVal(e.target.value)}
                    placeholder="6"
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3B5246] mb-1">
                    {t.partnersLabel}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={partnersVal}
                    onChange={(e) => setPartnersVal(e.target.value)}
                    placeholder="2"
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.incomeLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  value={incomeVal}
                  onChange={(e) => setIncomeVal(e.target.value)}
                  placeholder="9500"
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              {metricError && <p className="text-xs text-[#7B1E1E]">{metricError}</p>}
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors"
              >
                <Plus className="w-4 h-4" />
                {t.saveMonthBtn}
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-[#D7E2D9] rounded-2xl p-6">
              <h2 className="font-sans text-base font-semibold text-[#15241D] mb-4">
                {t.chartTitle}
              </h2>
              {sortedMetrics.length === 0 ? (
                <div className="h-[280px] flex flex-col items-center justify-center text-center bg-[#F7F9F7] rounded-xl p-6">
                  <p className="text-sm text-[#4E6358] max-w-sm">{t.chartEmpty}</p>
                </div>
              ) : (
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sortedMetrics} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2EAE4" />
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
                      <Bar dataKey="personalVolume" name={t.loLabel} fill="#7CA38E" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="groupVolume" name={t.goLabel} fill="#1E4D38" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {sortedMetrics.length > 0 && (
            <div className="bg-white border border-[#D7E2D9] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F0F5F1] border-b border-[#D7E2D9] text-xs font-medium text-[#3B5246]">
                    <th className="py-3 px-4">{lang === 'uk' ? 'Місяць' : 'Месяц'}</th>
                    <th className="py-3 px-4 text-right">ЛО</th>
                    <th className="py-3 px-4 text-right">ГО</th>
                    <th className="py-3 px-4 text-right">{lang === 'uk' ? 'Клієнти' : 'Клиенты'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'uk' ? 'Партнери' : 'Партнёры'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'uk' ? 'Дохід' : 'Доход'}</th>
                    <th className="py-3 px-4 text-right">{lang === 'uk' ? 'Дія' : 'Действие'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7EFE9] text-sm tabular-nums">
                  {sortedMetrics.map((m) => (
                    <tr key={m.monthKey} className="hover:bg-[#F9FBF9]">
                      <td className="py-3 px-4 font-mono">{m.monthKey}</td>
                      <td className="py-3 px-4 text-right">{m.personalVolume}</td>
                      <td className="py-3 px-4 text-right font-medium text-[#1E4D38]">
                        {m.groupVolume}
                      </td>
                      <td className="py-3 px-4 text-right">{m.newClients}</td>
                      <td className="py-3 px-4 text-right">{m.newPartners}</td>
                      <td className="py-3 px-4 text-right">{m.estimatedIncome}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void onDeleteMetric(m.monthKey)}
                          aria-label={m.monthKey}
                          className="text-[#6B7E74] hover:text-[#8E2A2A] p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'calculator' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">{t.calcTitle}</h2>
              <p className="text-xs text-[#4E6358] mt-1 leading-relaxed">{t.calcSub}</p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#3B5246]">{t.calcRetail}</span>
                  <span className="font-mono font-medium tabular-nums">
                    {calcRetailSales.toLocaleString(localeTag)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80000}
                  step={1000}
                  value={calcRetailSales}
                  onChange={(e) => setCalcRetailSales(Number(e.target.value))}
                  className="w-full accent-[#1E4D38]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[#3B5246]">{t.calcGO}</span>
                  <span className="font-mono font-medium tabular-nums">
                    {calcGroupVolume.toLocaleString(localeTag)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={500000}
                  step={5000}
                  value={calcGroupVolume}
                  onChange={(e) => setCalcGroupVolume(Number(e.target.value))}
                  className="w-full accent-[#1E4D38]"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#3B5246] mb-1">{t.calcActivity}</label>
                  <select
                    value={calcActivityPct}
                    onChange={(e) => setCalcActivityPct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  >
                    {[8, 12, 16, 20, 24, 28, 32].map((pct) => (
                      <option key={pct} value={pct}>
                        {pct}%
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#3B5246] mb-1">{t.calcTeam}</label>
                  <select
                    value={calcTeamPct}
                    onChange={(e) => setCalcTeamPct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  >
                    {[0, 15, 17, 20].map((pct) => (
                      <option key={pct} value={pct}>
                        {pct === 0 ? t.calcTeamNone : `${pct}%`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[#E6EEE8]">
                <div>
                  <label className="block text-xs text-[#3B5246] mb-1">{t.calcLeaderVol}</label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={calcLeaderVolume}
                    onChange={(e) => setCalcLeaderVolume(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#3B5246] mb-1">{t.calcLeaderPct}</label>
                  <select
                    value={calcLeaderPct}
                    onChange={(e) => setCalcLeaderPct(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                  >
                    {[5, 7, 10].map((pct) => (
                      <option key={pct} value={pct}>
                        {pct}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#163628] text-white rounded-2xl p-6 space-y-5">
            <div>
              <p className="text-xs text-[#CFE0D5]">{t.calcTotalLabel}</p>
              <p className="font-mono text-4xl font-medium tabular-nums mt-1">
                {totalEstimated.toLocaleString(localeTag)} {t.currency}
              </p>
            </div>
            <div className="space-y-2.5 pt-4 border-t border-white/15 text-sm tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#D4E3D9]">
                  {lang === 'uk' ? 'Роздрібна маржа (до 30%)' : 'Розничная маржа (до 30%)'}
                </span>
                <span className="font-mono">{retailIncome.toLocaleString(localeTag)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D4E3D9]">
                  {lang === 'uk'
                    ? `Премія за активність (${calcActivityPct}%)`
                    : `Премия за активность (${calcActivityPct}%)`}
                </span>
                <span className="font-mono">{activityIncome.toLocaleString(localeTag)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D4E3D9]">
                  {lang === 'uk'
                    ? `Командний бонус (${calcTeamPct}%)`
                    : `Командный бонус (${calcTeamPct}%)`}
                </span>
                <span className="font-mono">{teamIncome.toLocaleString(localeTag)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#D4E3D9]">
                  {lang === 'uk'
                    ? `Лідерський бонус (${calcLeaderPct}%)`
                    : `Лидерский бонус (${calcLeaderPct}%)`}
                </span>
                <span className="font-mono">{leaderIncome.toLocaleString(localeTag)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onAskMentor(
                  lang === 'uk'
                    ? `Мій цільовий орієнтир в U’life — близько ${totalEstimated.toLocaleString(localeTag)} грн на місяць (особисті продажі ${calcRetailSales} грн, ГО ${calcGroupVolume} грн). Склади реалістичний план дій на 90 днів для досягнення цієї цілі.`
                    : `Мой целевой ориентир в U’life — около ${totalEstimated.toLocaleString(localeTag)} грн в месяц (личные продажи ${calcRetailSales} грн, ГО ${calcGroupVolume} грн). Составь реалистичный план действий на 90 дней для достижения этой цели.`,
                  'business',
                )
              }
              className="w-full py-2.5 px-4 text-sm font-medium text-[#122B20] bg-white rounded-lg hover:bg-[#EDF2EE] transition-colors"
            >
              {t.calcPlanBtn}
            </button>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handleProfileSave(e)}
            className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">{t.profileTitle}</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.labelName}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.labelCity}
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={pCity}
                  onChange={(e) => setPCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.labelRank}
                </label>
                <select
                  value={pRank}
                  onChange={(e) => setPRank(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                >
                  {PARTNER_RANKS.map((r) => (
                    <option key={r} value={r}>
                      {getRankLabel(r, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">{t.labelRef}</label>
                <input
                  type="text"
                  maxLength={40}
                  value={pRef}
                  onChange={(e) => setPRef(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.labelLoGoal}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={pLoGoal}
                  onChange={(e) => setPLoGoal(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.labelGoGoal}
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  value={pGoGoal}
                  onChange={(e) => setPGoGoal(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors"
            >
              {t.saveChanges}
            </button>
          </form>

          <div className="lg:col-span-5 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">{t.exportTitle}</h2>
            <p className="text-sm text-[#4E6358] leading-relaxed">{t.exportSub}</p>
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={exportBusy !== null}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-xl hover:bg-[#E4EEE6] transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {t.exportExcel}
              </button>
              <button
                type="button"
                onClick={() => void handleExportPDF()}
                disabled={exportBusy !== null}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-white bg-[#1E4D38] rounded-xl hover:bg-[#163B2B] transition-colors"
              >
                <FileText className="w-4 h-4" />
                {exportBusy === 'pdf' ? t.exportBusyPDF : t.exportPDF}
              </button>
            </div>
            <p className="text-xs text-[#5A7064]">{t.exportHint}</p>
          </div>
        </div>
      )}

      {tab === 'messages' && (
        <CabinetMessagesPanel
          lang={lang}
          isAdmin={isAdmin}
          currentUid={profile.uid}
          supportMessages={supportMessages}
          adminMessages={adminMessages}
          readAdminMessageIds={readAdminMessageIds}
          registeredPartners={registeredPartners}
          onSendSupportMessage={onSendSupportMessage}
          onDeleteSupportMessage={onDeleteSupportMessage}
          onMarkSupportReplyRead={onMarkSupportReplyRead}
          onAdminReplySupportMessage={onAdminReplySupportMessage}
          onSendAdminMessage={onSendAdminMessage}
          onDeleteAdminMessage={onDeleteAdminMessage}
          onMarkAdminMessageRead={onMarkAdminMessageRead}
          onMarkAllAdminMessagesRead={onMarkAllAdminMessagesRead}
        />
      )}
    </div>
  );
}
