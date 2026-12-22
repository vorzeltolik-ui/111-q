import React, { useEffect, useRef, useState } from 'react';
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
  onSaveChatSettings: (settings: ChatSettingsData) => Promise<void>;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  isSignedIn: boolean;
  onOpenCabinet: () => void;
  onOpenKnowledgeBase: () => void;
  onSaveAnswerAsNote?: (title: string, text: string) => Promise<void>;
}

const MODE_KEYS: MentorMode[] = ['business', 'products', 'onboarding', 'objections'];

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
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Admin-only AI settings panel state
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<ChatSettingsData>(chatSettings);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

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
      // Do NOT send any client extraSources or instructions — the server loads
      // admin-only chat settings and published Knowledge Base directly from Firestore.
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          mode,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-16 space-y-6">
      {/* Compact editorial hero strip so chat mentor sits front and center */}
      <section className="relative overflow-hidden rounded-2xl bg-[#163628] text-white">
        {!heroImgFailed && (
          <img
            src={HERO_IMAGES.carpathians}
            alt="Карпатські ліси на світанку"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#0F261C]/90 via-[#143326]/70 to-[#143326]/35" />
        <div className="relative z-10 px-6 sm:px-10 py-8 sm:py-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs tracking-wide text-[#D8E5DD] mb-2">{t.kicker}</p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold leading-tight tracking-tight text-balance">
              {t.heroTitle}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-[#E2ECE6] leading-relaxed max-w-xl">
              {t.heroSub}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenKnowledgeBase}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white border border-white/30 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              {t.kbBtn}
            </button>
            <button
              type="button"
              onClick={onOpenCabinet}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#122B20] bg-white rounded-lg hover:bg-[#EDF2EE] transition-colors whitespace-nowrap"
            >
              {isSignedIn ? t.cabinetBtnSignedIn : t.cabinetBtnGuest}
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Admin-only AI Chat Settings & Instructions Panel */}
      {isAdmin && showSettings && (
        <section className="bg-white border border-[#1E4D38]/35 rounded-2xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {lang === 'uk'
                  ? 'Налаштування та вказівки для ШІ-чату (лише адміністратор)'
                  : 'Настройки и указания для ИИ-чата (только администратор)'}
              </h2>
              <p className="text-xs text-[#4E6358] mt-1">
                {lang === 'uk'
                  ? 'Ці правила застосовуються на сервері до кожного запиту в чаті. Партнери та гості не можуть змінювати їх або передавати власні системні інструкції.'
                  : 'Эти правила применяются на сервере к каждому запросу в чате. Партнёры и гости не могут изменять их или передавать собственные системные инструкции.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              aria-label={lang === 'uk' ? 'Закрити налаштування' : 'Закрыть настройки'}
              className="p-1.5 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                {lang === 'uk'
                  ? 'Головні вказівки для виконання чатом (пріоритетні інструкції)'
                  : 'Главные указания для выполнения чатом (приоритетные инструкции)'}
              </label>
              <textarea
                rows={4}
                maxLength={CHAT_SETTINGS_LIMITS.systemPrompt}
                value={draft.systemPrompt}
                onChange={(e) => setDraft((d) => ({ ...d, systemPrompt: e.target.value }))}
                placeholder={
                  lang === 'uk'
                    ? 'Наприклад: Завжди завершуй відповідь пропозицією конкретного кроку. Не згадуй сторонніх брендів. У разі запитань про ліки нагадуй звернутися до лікаря…'
                    : 'Например: Всегда завершай ответ предложением конкретного шага. Не упоминай сторонние бренды. При вопросах о лекарствах напоминай обратиться к врачу…'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
              <p className="text-[11px] text-[#5A7064] mt-1 tabular-nums">
                {draft.systemPrompt.length} / {CHAT_SETTINGS_LIMITS.systemPrompt}
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                  {lang === 'uk' ? 'Політика мови відповідей' : 'Политика языка ответов'}
                </label>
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
                  <option value="follow_ui">
                    {lang === 'uk'
                      ? 'За мовою інтерфейсу (UA за замовчуванням)'
                      : 'По языку интерфейса (UA по умолчанию)'}
                  </option>
                  <option value="force_uk">
                    {lang === 'uk' ? 'Завжди українською' : 'Всегда на украинском'}
                  </option>
                  <option value="force_ru">
                    {lang === 'uk' ? 'Завжди російською' : 'Всегда на русском'}
                  </option>
                  <option value="match_user">
                    {lang === 'uk' ? 'Мовою повідомлення користувача' : 'На языке сообщения пользователя'}
                  </option>
                </select>
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2.5 text-sm text-[#15241D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.usePublishedKnowledgeBase}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, usePublishedKnowledgeBase: e.target.checked }))
                    }
                    className="rounded border-[#CBD8CE] text-[#1E4D38] focus:ring-[#1E4D38]"
                  />
                  <span>
                    {lang === 'uk'
                      ? 'Враховувати опубліковану Базу знань у відповідях'
                      : 'Учитывать опубликованную Базу знаний в ответах'}
                  </span>
                </label>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[#E6EEE8]">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.modes.business.label}
                </label>
                <textarea
                  rows={2}
                  maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
                  value={draft.modeBusiness}
                  onChange={(e) => setDraft((d) => ({ ...d, modeBusiness: e.target.value }))}
                  placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.modes.products.label}
                </label>
                <textarea
                  rows={2}
                  maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
                  value={draft.modeProducts}
                  onChange={(e) => setDraft((d) => ({ ...d, modeProducts: e.target.value }))}
                  placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.modes.onboarding.label}
                </label>
                <textarea
                  rows={2}
                  maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
                  value={draft.modeOnboarding}
                  onChange={(e) => setDraft((d) => ({ ...d, modeOnboarding: e.target.value }))}
                  placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {t.modes.objections.label}
                </label>
                <textarea
                  rows={2}
                  maxLength={CHAT_SETTINGS_LIMITS.modeInstruction}
                  value={draft.modeObjections}
                  onChange={(e) => setDraft((d) => ({ ...d, modeObjections: e.target.value }))}
                  placeholder={lang === 'uk' ? 'Порожньо = стандартна інструкція' : 'Пусто = стандартная инструкция'}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {lang === 'uk'
                  ? 'Додаткові корпоративні факти / умови маркетингу (опціонально)'
                  : 'Дополнительные корпоративные факты / условия маркетинга (опционально)'}
              </label>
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
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {lang === 'uk' ? 'Дисклеймер під чатом (UA)' : 'Дисклеймер под чатом (UA)'}
                </label>
                <input
                  type="text"
                  maxLength={CHAT_SETTINGS_LIMITS.disclaimerText}
                  value={draft.disclaimerTextUk}
                  onChange={(e) => setDraft((d) => ({ ...d, disclaimerTextUk: e.target.value }))}
                  placeholder={UI_STRINGS.uk.mentor.disclaimer}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {lang === 'uk' ? 'Дисклеймер під чатом (RU)' : 'Дисклеймер под чатом (RU)'}
                </label>
                <input
                  type="text"
                  maxLength={CHAT_SETTINGS_LIMITS.disclaimerText}
                  value={draft.disclaimerTextRu}
                  onChange={(e) => setDraft((d) => ({ ...d, disclaimerTextRu: e.target.value }))}
                  placeholder={UI_STRINGS.ru.mentor.disclaimer}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
            </div>

            {settingsError && (
              <p className="text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg px-3.5 py-2">
                {settingsError}
              </p>
            )}
            {settingsSavedMsg && (
              <p className="text-sm text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg px-3.5 py-2">
                {settingsSavedMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={settingsSaving}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors disabled:opacity-50"
              >
                {settingsSaving
                  ? lang === 'uk'
                    ? 'Збереження…'
                    : 'Сохранение…'
                  : lang === 'uk'
                    ? 'Зберегти налаштування чату'
                    : 'Сохранить настройки чата'}
              </button>
              <button
                type="button"
                onClick={() => setDraft({ ...DEFAULT_CHAT_SETTINGS })}
                className="px-4 py-2 text-xs font-medium text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D]"
              >
                {lang === 'uk' ? 'Скинути поля до стандартних' : 'Сбросить поля к стандартным'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Main AI Mentor Chat Workspace */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#E3ECE5] flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div
            role="tablist"
            aria-label={t.inputLabel}
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F0F5F1] rounded-lg"
          >
            {MODE_KEYS.map((key) => (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={mode === key}
                onClick={() => setMode(key)}
                className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === key
                    ? 'bg-white text-[#15241D] shadow-sm'
                    : 'text-[#4E6358] hover:text-[#15241D]'
                }`}
              >
                {t.modes[key].label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-[#4E6358]">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${
                  showSettings
                    ? 'bg-[#1E4D38] text-white border-[#1E4D38]'
                    : 'bg-[#F0F5F1] text-[#1E4D38] border-[#CFE0D4] hover:bg-[#E4EEE6]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                {lang === 'uk' ? 'Налаштування ШІ' : 'Настройки ИИ'}
              </button>
            )}
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                }}
                disabled={isStreaming}
                className="inline-flex items-center gap-1.5 text-[#4E6358] hover:text-[#15241D] transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {t.newChat}
              </button>
            )}
          </div>
        </div>

        {/* Conversation Area */}
        <div className="min-h-[380px] max-h-[580px] overflow-y-auto px-4 sm:px-6 py-6 space-y-6">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-8 text-center">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#15241D] mb-2">
                {t.emptyTitle}
              </h2>
              <p className="text-sm text-[#4E6358] leading-relaxed mb-6">
                {lang === 'uk'
                  ? 'Я спираюся на офіційні дані «Рослина Карпат», партнерської програми U’life та матеріали бази знань, затверджені адміністратором.'
                  : 'Я опираюсь на официальные данные «Рослина Карпат», партнёрской программы U’life и материалы базы знаний, утверждённые администратором.'}
              </p>

              <div className="grid sm:grid-cols-1 gap-2.5 text-left">
                {activeModeMeta.prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="w-full px-4 py-3 text-sm text-[#1C3328] bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl hover:border-[#1E4D38] hover:bg-[#F0F5F1] transition-colors flex items-center justify-between gap-4 text-left"
                  >
                    <span>{prompt}</span>
                    <ArrowRight className="w-4 h-4 text-[#4E6358] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={
                    msg.role === 'user'
                      ? 'max-w-[85%] sm:max-w-[72%] bg-[#1E4D38] text-white px-4 py-3 rounded-2xl rounded-tr-sm'
                      : 'max-w-[95%] sm:max-w-[85%] bg-[#F4F7F4] border border-[#DFE8E1] text-[#15241D] px-5 py-4 rounded-2xl rounded-tl-sm'
                  }
                >
                  <div
                    className={`flex items-center justify-between gap-4 text-[11px] mb-1.5 ${
                      msg.role === 'user' ? 'text-white/75' : 'text-[#5A7064]'
                    }`}
                  >
                    <span className="font-medium">
                      {msg.role === 'user' ? t.you : t.assistantName}
                    </span>
                    <span className="tabular-nums">{msg.timestamp}</span>
                  </div>

                  {msg.role === 'user' ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                  ) : msg.text ? (
                    <div className="rk-prose">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="text-sm text-[#4E6358]">{t.thinking}</p>
                  )}

                  {msg.role === 'assistant' && msg.text && !isStreaming && (
                    <div className="mt-3 pt-2.5 border-t border-[#E0E8E2] flex items-center gap-4 text-xs text-[#4E6358]">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.text)}
                        className="inline-flex items-center gap-1.5 hover:text-[#15241D] transition-colors whitespace-nowrap"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#1E4D38]" />
                            {t.copied}
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            {t.copy}
                          </>
                        )}
                      </button>

                      {isSignedIn && onSaveAnswerAsNote && (
                        <button
                          type="button"
                          onClick={() => void handleSave(msg)}
                          className="inline-flex items-center gap-1.5 hover:text-[#15241D] transition-colors whitespace-nowrap"
                        >
                          {savedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#1E4D38]" />
                              {t.savedNote}
                            </>
                          ) : (
                            <>
                              <BookmarkPlus className="w-3.5 h-3.5" />
                              {t.saveNote}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={chatEndRef} />
        </div>

        {error && (
          <div className="mx-4 sm:mx-6 mb-3 px-4 py-3 text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg">
            {error}
          </div>
        )}

        <div className="px-4 sm:px-6 py-4 border-t border-[#E3ECE5] bg-[#FBFDFB]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-end gap-3"
          >
            <label htmlFor="mentor-input" className="sr-only">
              {t.inputLabel}
            </label>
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
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{t.send}</span>
            </button>
          </form>
          <p className="mt-2.5 text-xs text-[#5A7064]">{effectiveDisclaimer}</p>
        </div>
      </section>

      {!isSignedIn && (
        <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-6 py-5 bg-[#EDF3EE] border border-[#D7E2D9] rounded-xl">
          <div>
            <h3 className="font-sans text-base font-semibold text-[#15241D]">{t.stepUpTitle}</h3>
            <p className="text-sm text-[#4E6358] mt-1">{t.stepUpSub}</p>
          </div>
          <button
            type="button"
            onClick={onOpenCabinet}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0"
          >
            {t.stepUpBtn}
          </button>
        </section>
      )}
    </div>
  );
}
