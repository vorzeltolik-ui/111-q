import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Link2,
  Mail,
  Paperclip,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getRankLabel, type Lang } from '../i18n/translations';
import {
  ATTACHMENT_ACCEPT_ATTR,
  MESSAGE_LIMITS,
  downloadAttachmentSafely,
  formatFileSize,
  normalizeSafeHttpUrl,
  readFileAsSafeAttachment,
  type AdminMessageData,
  type MessageAttachment,
  type RegisteredPartnerSummary,
  type SendAdminMessagePayload,
  type SendSupportMessagePayload,
  type SupportMessageData,
} from '../lib/messages';

interface CabinetMessagesPanelProps {
  lang: Lang;
  isAdmin: boolean;
  currentUid: string;
  supportMessages: SupportMessageData[];
  adminMessages: AdminMessageData[];
  readAdminMessageIds: Set<string>;
  registeredPartners: RegisteredPartnerSummary[];
  onSendSupportMessage: (payload: SendSupportMessagePayload) => Promise<void>;
  onDeleteSupportMessage: (id: string) => Promise<void>;
  onMarkSupportReplyRead: (id: string) => Promise<void>;
  onAdminReplySupportMessage: (id: string, reply: string) => Promise<void>;
  onSendAdminMessage: (payload: SendAdminMessagePayload) => Promise<number>;
  onDeleteAdminMessage: (id: string) => Promise<void>;
  onMarkAdminMessageRead: (id: string) => Promise<void>;
  onMarkAllAdminMessagesRead: () => Promise<void>;
}

function formatDateTime(ms: number | undefined, lang: Lang): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

function AttachmentAndLinkChips({
  links,
  attachments,
  lang,
}: {
  links: string[];
  attachments: MessageAttachment[];
  lang: Lang;
}) {
  if (links.length === 0 && attachments.length === 0) return null;
  const isUk = lang === 'uk';
  return (
    <div className="space-y-2 pt-2">
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map((url, idx) => (
            <a
              key={`${url}-${idx}`}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg hover:bg-[#E1EEE5] transition-colors max-w-full"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[260px]">{url}</span>
            </a>
          ))}
        </div>
      )}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map((att, idx) => (
            <button
              key={`${att.name}-${idx}`}
              type="button"
              onClick={() => downloadAttachmentSafely(att)}
              title={isUk ? 'Завантажити файл' : 'Скачать файл'}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#2B4337] bg-[#F4F7F4] border border-[#D7E2D9] rounded-lg hover:bg-[#E6EFE9] transition-colors max-w-full"
            >
              <Paperclip className="w-3.5 h-3.5 shrink-0 text-[#4E6358]" />
              <span className="truncate max-w-[200px]">{att.name}</span>
              <span className="text-[11px] text-[#5A7064] shrink-0">
                ({formatFileSize(att.size)})
              </span>
              <Download className="w-3.5 h-3.5 shrink-0 text-[#1E4D38]" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ComposerAttachmentsAndLinks({
  lang,
  links,
  setLinks,
  attachments,
  setAttachments,
  error,
  setError,
}: {
  lang: Lang;
  links: string[];
  setLinks: React.Dispatch<React.SetStateAction<string[]>>;
  attachments: MessageAttachment[];
  setAttachments: React.Dispatch<React.SetStateAction<MessageAttachment[]>>;
  error: string | null;
  setError: (msg: string | null) => void;
}) {
  const isUk = lang === 'uk';
  const [linkInput, setLinkInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleAddLink = () => {
    setError(null);
    if (links.length >= MESSAGE_LIMITS.maxLinks) {
      setError(
        isUk
          ? `Можна додати щонайбільше ${MESSAGE_LIMITS.maxLinks} посилань.`
          : `Можно добавить максимум ${MESSAGE_LIMITS.maxLinks} ссылок.`,
      );
      return;
    }
    const normalized = normalizeSafeHttpUrl(linkInput);
    if (!normalized) {
      setError(
        isUk
          ? 'Введіть коректне посилання (наприклад, https://example.com).'
          : 'Введите корректную ссылку (например, https://example.com).',
      );
      return;
    }
    if (links.includes(normalized)) {
      setLinkInput('');
      return;
    }
    setLinks((prev) => [...prev, normalized]);
    setLinkInput('');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const chosen = Array.from(e.target.files || []);
    e.target.value = '';
    if (chosen.length === 0) return;

    const remainingSlots = MESSAGE_LIMITS.maxAttachments - attachments.length;
    if (remainingSlots <= 0) {
      setError(
        isUk
          ? `Можна прикріпити щонайбільше ${MESSAGE_LIMITS.maxAttachments} файли.`
          : `Можно прикрепить максимум ${MESSAGE_LIMITS.maxAttachments} файла.`,
      );
      return;
    }

    const currentBytes = attachments.reduce((sum, a) => sum + a.size, 0);
    let runningBytes = currentBytes;
    const added: MessageAttachment[] = [];

    for (const file of chosen.slice(0, remainingSlots)) {
      if (runningBytes + file.size > MESSAGE_LIMITS.maxCombinedBytes) {
        setError(
          isUk
            ? 'Загальний розмір вкладень не має перевищувати 500 КБ.'
            : 'Общий размер вложений не должен превышать 500 КБ.',
        );
        break;
      }
      try {
        const parsed = await readFileAsSafeAttachment(file);
        added.push(parsed);
        runningBytes += parsed.size;
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : isUk
              ? 'Не вдалося додати файл.'
              : 'Не удалось добавить файл.',
        );
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
  };

  return (
    <div className="space-y-3 pt-1">
      {/* Add URL Link */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-[#3B5246]">
          {isUk
            ? `Посилання (до ${MESSAGE_LIMITS.maxLinks})`
            : `Ссылки (до ${MESSAGE_LIMITS.maxLinks})`}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Link2 className="w-4 h-4 text-[#5A7064] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddLink();
                }
              }}
              placeholder="https://drive.google.com/..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
            />
          </div>
          <button
            type="button"
            onClick={handleAddLink}
            disabled={links.length >= MESSAGE_LIMITS.maxLinks}
            className="px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] disabled:opacity-50 whitespace-nowrap"
          >
            {isUk ? 'Додати посилання' : 'Добавить ссылку'}
          </button>
        </div>
        {links.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {links.map((url, idx) => (
              <span
                key={`${url}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg max-w-full"
              >
                <span className="truncate max-w-[240px]">{url}</span>
                <button
                  type="button"
                  onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[#4E6358] hover:text-[#8E2A2A]"
                  aria-label={isUk ? 'Прибрати посилання' : 'Убрать ссылку'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Attach Files */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-medium text-[#3B5246]">
            {isUk
              ? `Файли (до ${MESSAGE_LIMITS.maxAttachments}, кожен до 300 КБ)`
              : `Файлы (до ${MESSAGE_LIMITS.maxAttachments}, каждый до 300 КБ)`}
          </label>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT_ATTR}
            onChange={(e) => void handleFilesSelected(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={attachments.length >= MESSAGE_LIMITS.maxAttachments}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#F0F5F1] disabled:opacity-50"
          >
            <Paperclip className="w-3.5 h-3.5" />
            {isUk ? 'Прикріпити файл' : 'Прикрепить файл'}
          </button>
        </div>
        <p className="text-[11px] text-[#5A7064]">
          {isUk
            ? 'Підтримуються: PDF, зображення (JPG, PNG, WebP, GIF), TXT, Word і Excel.'
            : 'Поддерживаются: PDF, изображения (JPG, PNG, WebP, GIF), TXT, Word и Excel.'}
        </p>
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((att, idx) => (
              <span
                key={`${att.name}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#2B4337] bg-[#F4F7F4] border border-[#D7E2D9] rounded-lg max-w-full"
              >
                <Paperclip className="w-3.5 h-3.5 shrink-0 text-[#4E6358]" />
                <span className="truncate max-w-[200px]">{att.name}</span>
                <span className="text-[11px] text-[#5A7064]">({formatFileSize(att.size)})</span>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-[#4E6358] hover:text-[#8E2A2A]"
                  aria-label={isUk ? 'Прибрати файл' : 'Убрать файл'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-xs text-[#7B1E1E]">{error}</p>}
    </div>
  );
}

export function CabinetMessagesPanel({
  lang,
  isAdmin,
  currentUid,
  supportMessages,
  adminMessages,
  readAdminMessageIds,
  registeredPartners,
  onSendSupportMessage,
  onDeleteSupportMessage,
  onMarkSupportReplyRead,
  onAdminReplySupportMessage,
  onSendAdminMessage,
  onDeleteAdminMessage,
  onMarkAdminMessageRead,
  onMarkAllAdminMessagesRead,
}: CabinetMessagesPanelProps) {
  const isUk = lang === 'uk';

  // Partner compose state
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [pLinks, setPLinks] = useState<string[]>([]);
  const [pAttachments, setPAttachments] = useState<MessageAttachment[]>([]);
  const [pErr, setPErr] = useState<string | null>(null);
  const [pBusy, setPBusy] = useState(false);
  const [pSuccess, setPSuccess] = useState<string | null>(null);

  // Admin compose / broadcast state
  const [sendMode, setSendMode] = useState<'all' | 'selected'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [partnerSearch, setPartnerSearch] = useState('');
  const [aTitle, setATitle] = useState('');
  const [aBody, setABody] = useState('');
  const [aLinks, setALinks] = useState<string[]>([]);
  const [aAttachments, setAAttachments] = useState<MessageAttachment[]>([]);
  const [aErr, setAErr] = useState<string | null>(null);
  const [aBusy, setABusy] = useState(false);
  const [aSuccess, setASuccess] = useState<string | null>(null);

  // Admin inbox state
  const [inboxFilter, setInboxFilter] = useState<'all' | 'open' | 'replied'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  const sortedSupport = useMemo(
    () => [...supportMessages].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [supportMessages],
  );

  const sortedAdminMessages = useMemo(
    () => [...adminMessages].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)),
    [adminMessages],
  );

  const unreadAdminCount = useMemo(
    () => sortedAdminMessages.filter((m) => !readAdminMessageIds.has(m.id)).length,
    [sortedAdminMessages, readAdminMessageIds],
  );

  const selectablePartners = useMemo(
    () => registeredPartners.filter((p) => p.uid !== currentUid),
    [registeredPartners, currentUid],
  );

  const filteredPartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    if (!q) return selectablePartners;
    return selectablePartners.filter(
      (p) =>
        p.displayName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q),
    );
  }, [selectablePartners, partnerSearch]);

  const filteredInbox = useMemo(() => {
    if (inboxFilter === 'all') return sortedSupport;
    return sortedSupport.filter((m) => m.status === inboxFilter);
  }, [sortedSupport, inboxFilter]);

  const handlePartnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPErr(null);
    setPSuccess(null);
    if (!subject.trim() || !body.trim()) {
      setPErr(
        isUk
          ? 'Вкажіть тему та текст повідомлення.'
          : 'Укажите тему и текст сообщения.',
      );
      return;
    }
    setPBusy(true);
    try {
      await onSendSupportMessage({
        subject: subject.trim(),
        message: body.trim(),
        links: pLinks,
        attachments: pAttachments,
      });
      setSubject('');
      setBody('');
      setPLinks([]);
      setPAttachments([]);
      setPSuccess(
        isUk
          ? 'Повідомлення надіслано адміністратору!'
          : 'Сообщение отправлено администратору!',
      );
      setTimeout(() => setPSuccess(null), 3500);
    } catch (err: unknown) {
      setPErr(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Не вдалося надіслати повідомлення.'
            : 'Не удалось отправить сообщение.',
      );
    } finally {
      setPBusy(false);
    }
  };

  const handleAdminBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAErr(null);
    setASuccess(null);
    if (!aTitle.trim() || !aBody.trim()) {
      setAErr(
        isUk
          ? 'Вкажіть заголовок і текст повідомлення.'
          : 'Укажите заголовок и текст сообщения.',
      );
      return;
    }
    const recipients =
      sendMode === 'selected'
        ? selectablePartners.filter((p) => selectedIds.has(p.uid))
        : [];
    if (sendMode === 'selected' && recipients.length === 0) {
      setAErr(
        isUk
          ? 'Оберіть хоча б одного зареєстрованого партнера зі списку.'
          : 'Выберите хотя бы одного зарегистрированного партнёра из списка.',
      );
      return;
    }

    setABusy(true);
    try {
      const sentCount = await onSendAdminMessage({
        title: aTitle.trim(),
        body: aBody.trim(),
        mode: sendMode,
        recipients,
        links: aLinks,
        attachments: aAttachments,
      });
      setATitle('');
      setABody('');
      setALinks([]);
      setAAttachments([]);
      if (sendMode === 'selected') {
        setSelectedIds(new Set());
      }
      setASuccess(
        sendMode === 'all'
          ? isUk
            ? 'Розсилку надіслано всім зареєстрованим партнерам!'
            : 'Рассылка отправлена всем зарегистрированным партнёрам!'
          : isUk
            ? `Особисте повідомлення надіслано партнерам (${sentCount}).`
            : `Личное сообщение отправлено партнёрам (${sentCount}).`,
      );
      setTimeout(() => setASuccess(null), 4000);
    } catch (err: unknown) {
      setAErr(
        err instanceof Error
          ? err.message
          : isUk
            ? 'Не вдалося виконати розсилку.'
            : 'Не удалось выполнить рассылку.',
      );
    } finally {
      setABusy(false);
    }
  };

  // ================= PARTNER VIEW =================
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        {/* Incoming from Admin */}
        <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {isUk ? 'Повідомлення від адміністратора' : 'Сообщения от администратора'}
              </h2>
              <p className="text-xs text-[#4E6358] mt-0.5">
                {isUk
                  ? 'Оголошення для всіх партнерів та особисті повідомлення для вас.'
                  : 'Объявления для всех партнёров и личные сообщения для вас.'}
              </p>
            </div>
            {unreadAdminCount > 1 && (
              <button
                type="button"
                onClick={() => void onMarkAllAdminMessagesRead()}
                className="text-xs font-medium text-[#1E4D38] hover:underline whitespace-nowrap"
              >
                {isUk ? 'Позначити всі прочитаними' : 'Отметить все прочитанными'}
              </button>
            )}
          </div>

          {sortedAdminMessages.length === 0 ? (
            <p className="text-sm text-[#4E6358] py-4 px-4 bg-[#F7F9F7] rounded-xl">
              {isUk
                ? 'Поки що немає повідомлень від адміністратора.'
                : 'Пока нет сообщений от администратора.'}
            </p>
          ) : (
            <div className="divide-y divide-[#E7EFE9] border border-[#E7EFE9] rounded-xl">
              {sortedAdminMessages.map((msg) => {
                const isRead = readAdminMessageIds.has(msg.id);
                return (
                  <article
                    key={msg.id}
                    className={`p-4 sm:p-5 space-y-2 ${isRead ? 'bg-white' : 'bg-[#F3FAF5]'}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-xs text-[#4E6358]">
                          {msg.scope === 'all'
                            ? isUk
                              ? 'Оголошення для всіх партнерів'
                              : 'Объявление для всех партнёров'
                            : isUk
                              ? 'Особисте повідомлення'
                              : 'Личное сообщение'}
                          {msg.createdAtMs ? ` · ${formatDateTime(msg.createdAtMs, lang)}` : ''}
                        </p>
                        <h3 className="text-sm sm:text-base font-semibold text-[#15241D]">
                          {msg.title}
                        </h3>
                      </div>
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => void onMarkAdminMessageRead(msg.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1E4D38] bg-white border border-[#BBD8C5] rounded-lg hover:bg-[#E7F3EB] shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {isUk ? 'Прочитано' : 'Прочитано'}
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-[#2B4337] whitespace-pre-line leading-relaxed">
                      {msg.body}
                    </p>
                    <AttachmentAndLinkChips
                      links={msg.links}
                      attachments={msg.attachments}
                      lang={lang}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Contact Admin Form + My Sent Inquiries */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={(e) => void handlePartnerSubmit(e)}
            className="lg:col-span-6 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4"
          >
            <div>
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {isUk ? 'Зв’язок з адміністратором' : 'Связь с администратором'}
              </h2>
              <p className="text-xs text-[#4E6358] mt-0.5">
                {isUk
                  ? 'Надішліть запитання, документ або посилання — відповідь з’явиться прямо тут.'
                  : 'Отправьте вопрос, документ или ссылку — ответ появится прямо здесь.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Тема звернення' : 'Тема обращения'}
              </label>
              <input
                type="text"
                required
                maxLength={MESSAGE_LIMITS.subject}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  isUk
                    ? 'Наприклад: запитання щодо замовлення або відкриття представництва'
                    : 'Например: вопрос по заказу или открытию представительства'
                }
                className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Повідомлення' : 'Сообщение'}
              </label>
              <textarea
                rows={4}
                required
                maxLength={MESSAGE_LIMITS.body}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  isUk
                    ? 'Опишіть ваше запитання або пропозицію…'
                    : 'Опишите ваш вопрос или предложение…'
                }
                className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
            </div>

            <ComposerAttachmentsAndLinks
              lang={lang}
              links={pLinks}
              setLinks={setPLinks}
              attachments={pAttachments}
              setAttachments={setPAttachments}
              error={pErr}
              setError={setPErr}
            />

            {pSuccess && (
              <p className="text-xs text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg px-3 py-2">
                {pSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={pBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60 transition-colors"
            >
              <Send className="w-4 h-4" />
              {pBusy
                ? isUk
                  ? 'Надсилання…'
                  : 'Отправка…'
                : isUk
                  ? 'Надіслати адміністратору'
                  : 'Отправить администратору'}
            </button>
          </form>

          <section className="lg:col-span-6 bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk ? 'Мої звернення' : 'Мои обращения'}
            </h2>
            {sortedSupport.length === 0 ? (
              <p className="text-sm text-[#4E6358] py-4 px-4 bg-[#F7F9F7] rounded-xl">
                {isUk
                  ? 'Ви ще не надсилали звернень адміністратору.'
                  : 'Вы ещё не отправляли обращений администратору.'}
              </p>
            ) : (
              <div className="space-y-3">
                {sortedSupport.map((item) => (
                  <article
                    key={item.id}
                    className={`p-4 border rounded-xl space-y-2 ${
                      item.status === 'replied' && !item.replyReadByUser
                        ? 'bg-[#F3FAF5] border-[#BBD8C5]'
                        : 'bg-white border-[#E1EBE4]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-[#5A7064]">
                          {item.status === 'replied'
                            ? isUk
                              ? 'Є відповідь адміністратора'
                              : 'Есть ответ администратора'
                            : isUk
                              ? 'Очікує відповіді'
                              : 'Ожидает ответа'}
                          {item.createdAtMs ? ` · ${formatDateTime(item.createdAtMs, lang)}` : ''}
                        </p>
                        <h3 className="text-sm font-semibold text-[#15241D]">{item.subject}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteSupportMessage(item.id)}
                        aria-label={isUk ? 'Видалити звернення' : 'Удалить обращение'}
                        className="p-1 text-[#6B7E74] hover:text-[#8E2A2A] shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-sm text-[#31473B] whitespace-pre-line leading-relaxed">
                      {item.message}
                    </p>
                    <AttachmentAndLinkChips
                      links={item.links}
                      attachments={item.attachments}
                      lang={lang}
                    />
                    {item.status === 'replied' && item.adminReply && (
                      <div className="mt-2 p-3.5 bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#1E4D38]">
                            {isUk ? 'Відповідь адміністратора:' : 'Ответ администратора:'}
                          </p>
                          {!item.replyReadByUser && (
                            <button
                              type="button"
                              onClick={() => void onMarkSupportReplyRead(item.id)}
                              className="text-xs font-medium text-[#1E4D38] hover:underline"
                            >
                              {isUk ? 'Позначити прочитаним' : 'Отметить прочитанным'}
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-[#1F362B] whitespace-pre-line leading-relaxed">
                          {item.adminReply}
                        </p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  // ================= ADMIN VIEW =================
  const openInquiriesCount = sortedSupport.filter((m) => m.status === 'open').length;

  return (
    <div className="space-y-6">
      {/* Broadcast & Direct Message Composer */}
      <form
        onSubmit={(e) => void handleAdminBroadcastSubmit(e)}
        className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk
                ? 'Розсилка та повідомлення зареєстрованим партнерам'
                : 'Рассылка и сообщения зарегистрированным партнёрам'}
            </h2>
            <p className="text-xs text-[#4E6358] mt-0.5">
              {isUk
                ? 'Надішліть одне оголошення всім одразу або виберіть конкретних партнерів для окремої доставки.'
                : 'Отправьте одно объявление всем сразу или выберите конкретных партнёров для отдельной доставки.'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setSendMode('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sendMode === 'all'
                  ? 'bg-white text-[#15241D] shadow-sm'
                  : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {isUk ? 'Усім одночасно' : 'Всем сразу'}
            </button>
            <button
              type="button"
              onClick={() => setSendMode('selected')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sendMode === 'selected'
                  ? 'bg-white text-[#15241D] shadow-sm'
                  : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              {isUk ? 'Окремим партнерам' : 'Отдельным партнёрам'}
            </button>
          </div>
        </div>

        {/* Recipient selection when sending individually */}
        {sendMode === 'selected' && (
          <div className="p-4 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <input
                type="text"
                value={partnerSearch}
                onChange={(e) => setPartnerSearch(e.target.value)}
                placeholder={
                  isUk
                    ? 'Пошук партнера за ім’ям, email або містом…'
                    : 'Поиск партнёра по имени, email или городу…'
                }
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
              <div className="flex items-center gap-3 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(selectablePartners.map((p) => p.uid)))}
                  className="text-[#1E4D38] font-medium hover:underline"
                >
                  {isUk ? 'Обрати всіх' : 'Выбрать всех'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-[#4E6358] hover:underline"
                >
                  {isUk ? 'Зняти вибір' : 'Снять выбор'}
                </button>
                <span className="font-mono text-[#15241D]">
                  {isUk ? 'Обрано:' : 'Выбрано:'} {selectedIds.size}
                </span>
              </div>
            </div>

            {selectablePartners.length === 0 ? (
              <p className="text-xs text-[#4E6358] py-2">
                {isUk
                  ? 'Поки немає інших зареєстрованих партнерів. Можна використати режим «Усім одночасно».'
                  : 'Пока нет других зарегистрированных партнёров. Можно использовать режим «Всем сразу».'}
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-[#E4ECE6] bg-white border border-[#DCE6DE] rounded-lg">
                {filteredPartners.map((partner) => {
                  const checked = selectedIds.has(partner.uid);
                  return (
                    <label
                      key={partner.uid}
                      className="flex items-center gap-3 px-3 py-2.5 text-xs cursor-pointer hover:bg-[#F4F8F5]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(partner.uid)) next.delete(partner.uid);
                            else next.add(partner.uid);
                            return next;
                          })
                        }
                        className="accent-[#1E4D38]"
                      />
                      <span className="font-medium text-[#15241D]">{partner.displayName}</span>
                      <span className="text-[#5A7064] truncate">{partner.email}</span>
                      <span className="text-[#5A7064] ml-auto hidden sm:inline whitespace-nowrap">
                        {getRankLabel(partner.rank, lang)}
                        {partner.city ? ` · ${partner.city}` : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#3B5246] mb-1">
              {isUk ? 'Заголовок повідомлення' : 'Заголовок сообщения'}
            </label>
            <input
              type="text"
              required
              maxLength={MESSAGE_LIMITS.subject}
              value={aTitle}
              onChange={(e) => setATitle(e.target.value)}
              placeholder={
                isUk
                  ? 'Наприклад: Нова акція лютого або запрошення на ефір'
                  : 'Например: Новая акция февраля или приглашение на эфир'
              }
              className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#3B5246] mb-1">
              {isUk ? 'Текст повідомлення' : 'Текст сообщения'}
            </label>
            <textarea
              rows={4}
              required
              maxLength={MESSAGE_LIMITS.body}
              value={aBody}
              onChange={(e) => setABody(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
            />
          </div>

          <ComposerAttachmentsAndLinks
            lang={lang}
            links={aLinks}
            setLinks={setALinks}
            attachments={aAttachments}
            setAttachments={setAAttachments}
            error={aErr}
            setError={setAErr}
          />
        </div>

        {aSuccess && (
          <p className="text-xs text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg px-3.5 py-2">
            {aSuccess}
          </p>
        )}

        <button
          type="submit"
          disabled={aBusy}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60 transition-colors"
        >
          <Send className="w-4 h-4" />
          {aBusy
            ? isUk
              ? 'Надсилання…'
              : 'Отправка…'
            : sendMode === 'all'
              ? isUk
                ? 'Надіслати всім зареєстрованим'
                : 'Отправить всем зарегистрированным'
              : isUk
                ? `Надіслати обраним (${selectedIds.size})`
                : `Отправить выбранным (${selectedIds.size})`}
        </button>
      </form>

      {/* Admin Inbox: Partner inquiries */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk ? 'Вхідні звернення партнерів' : 'Входящие обращения партнёров'}
              {openInquiriesCount > 0 ? ` (${openInquiriesCount})` : ''}
            </h2>
            <p className="text-xs text-[#4E6358] mt-0.5">
              {isUk
                ? 'Файли й посилання, які партнери надіслали через форму зворотного зв’язку.'
                : 'Файлы и ссылки, которые партнёры отправили через форму обратной связи.'}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
            {(
              [
                ['all', isUk ? 'Усі' : 'Все'],
                ['open', isUk ? 'Без відповіді' : 'Без ответа'],
                ['replied', isUk ? 'З відповіддю' : 'С ответом'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setInboxFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  inboxFilter === key
                    ? 'bg-white text-[#15241D] shadow-sm'
                    : 'text-[#4E6358] hover:text-[#15241D]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredInbox.length === 0 ? (
          <p className="text-sm text-[#4E6358] py-4 px-4 bg-[#F7F9F7] rounded-xl text-center">
            {isUk ? 'Звернень у цій категорії немає.' : 'Обращений в этой категории нет.'}
          </p>
        ) : (
          <div className="divide-y divide-[#E7EFE9] border border-[#E7EFE9] rounded-xl">
            {filteredInbox.map((item) => {
              const draft =
                replyDrafts[item.id] !== undefined ? replyDrafts[item.id] : item.adminReply;
              const busy = replyBusyId === item.id;
              return (
                <article key={item.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs text-[#5A7064]">
                        <span className="font-semibold text-[#15241D]">{item.displayName}</span> ·{' '}
                        {item.email}
                        {item.createdAtMs ? ` · ${formatDateTime(item.createdAtMs, lang)}` : ''}
                      </p>
                      <h3 className="text-sm sm:text-base font-semibold text-[#15241D]">
                        {item.subject}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-medium px-2.5 py-1 rounded-md border whitespace-nowrap ${
                          item.status === 'replied'
                            ? 'text-[#1E4D38] bg-[#EFF6F1] border-[#C6DDD0]'
                            : 'text-[#8A5A12] bg-[#FCF7EC] border-[#EAD9B0]'
                        }`}
                      >
                        {item.status === 'replied'
                          ? isUk
                            ? 'Відповіли'
                            : 'Ответили'
                          : isUk
                            ? 'Нове'
                            : 'Новое'}
                      </span>
                      <button
                        type="button"
                        onClick={() => void onDeleteSupportMessage(item.id)}
                        aria-label={isUk ? 'Видалити звернення' : 'Удалить обращение'}
                        className="p-1 text-[#6B7E74] hover:text-[#8E2A2A]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#2B4337] whitespace-pre-line leading-relaxed">
                    {item.message}
                  </p>
                  <AttachmentAndLinkChips
                    links={item.links}
                    attachments={item.attachments}
                    lang={lang}
                  />
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <textarea
                      rows={2}
                      maxLength={MESSAGE_LIMITS.body}
                      value={draft}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder={
                        isUk ? 'Напишіть відповідь партнеру…' : 'Напишите ответ партнёру…'
                      }
                      className="flex-1 px-3 py-2 text-xs sm:text-sm border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                    />
                    <button
                      type="button"
                      disabled={busy || !draft.trim()}
                      onClick={async () => {
                        setReplyBusyId(item.id);
                        try {
                          await onAdminReplySupportMessage(item.id, draft.trim());
                        } finally {
                          setReplyBusyId(null);
                        }
                      }}
                      className="px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-50 self-end sm:self-center whitespace-nowrap"
                    >
                      {busy
                        ? isUk
                          ? 'Збереження…'
                          : 'Сохранение…'
                        : item.status === 'replied'
                          ? isUk
                            ? 'Оновити відповідь'
                            : 'Обновить ответ'
                          : isUk
                            ? 'Надіслати відповідь'
                            : 'Отправить ответ'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Sent Broadcast & Direct History */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
        <h2 className="font-sans text-lg font-semibold text-[#15241D]">
          {isUk ? 'Історія надісланих повідомлень' : 'История отправленных сообщений'}
        </h2>
        {sortedAdminMessages.length === 0 ? (
          <p className="text-sm text-[#4E6358] py-4 px-4 bg-[#F7F9F7] rounded-xl text-center">
            {isUk ? 'Розсилок ще не було.' : 'Рассылок ещё не было.'}
          </p>
        ) : (
          <div className="divide-y divide-[#E7EFE9] border border-[#E7EFE9] rounded-xl">
            {sortedAdminMessages.map((msg) => (
              <article key={msg.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs text-[#5A7064]">
                      {msg.scope === 'all'
                        ? isUk
                          ? 'Усім зареєстрованим'
                          : 'Всем зарегистрированным'
                        : `${isUk ? 'Для:' : 'Для:'} ${msg.recipientName}${
                            msg.recipientEmail ? ` (${msg.recipientEmail})` : ''
                          }`}
                      {msg.createdAtMs ? ` · ${formatDateTime(msg.createdAtMs, lang)}` : ''}
                    </p>
                    <h3 className="text-sm font-semibold text-[#15241D]">{msg.title}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onDeleteAdminMessage(msg.id)}
                    aria-label={isUk ? 'Видалити повідомлення' : 'Удалить сообщение'}
                    className="p-1 text-[#6B7E74] hover:text-[#8E2A2A] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-[#31473B] whitespace-pre-line leading-relaxed">
                  {msg.body}
                </p>
                <AttachmentAndLinkChips
                  links={msg.links}
                  attachments={msg.attachments}
                  lang={lang}
                />
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
