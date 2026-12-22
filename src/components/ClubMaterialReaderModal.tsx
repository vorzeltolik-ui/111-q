import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Link2,
  Pencil,
  Presentation,
  Trash2,
  X,
} from 'lucide-react';
import type { Lang } from '../i18n/translations';
import {
  buildMaterialCopyText,
  buildSlidesCopyText,
  downloadClubAttachmentInline,
  downloadDataUrl,
  exportPresentationPptx,
  formatClubFileSize,
  isDirectVideoUrl,
  parseVimeoEmbedUrl,
  parseYouTubeEmbedUrl,
  type ClubAttachment,
  type ClubMaterialItem,
} from '../lib/club';

interface ClubMaterialReaderModalProps {
  lang: Lang;
  item: ClubMaterialItem;
  typeLabel: string;
  speakerPrefix: string;
  planWithAILabel: string;
  isAdmin: boolean;
  signedUrls: Record<string, string>;
  onClose: () => void;
  onEdit?: (item: ClubMaterialItem) => void;
  onDelete?: (id: string) => void;
  onAskMentor: (prompt: string) => void;
}

export function ClubMaterialReaderModal({
  lang,
  item,
  typeLabel,
  speakerPrefix,
  planWithAILabel,
  isAdmin,
  signedUrls,
  onClose,
  onEdit,
  onDelete,
  onAskMentor,
}: ClubMaterialReaderModalProps) {
  const isUk = lang === 'uk';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [pptxBusy, setPptxBusy] = useState(false);

  const ytEmbed = parseYouTubeEmbedUrl(item.videoUrl);
  const vimeoEmbed = parseVimeoEmbedUrl(item.videoUrl);
  const signedVideoUrl = item.videoAssetId ? signedUrls[item.videoAssetId] : '';
  const directVideo = !ytEmbed && !vimeoEmbed && isDirectVideoUrl(item.videoUrl);

  const slides = item.slides || [];
  const activeSlide = slides[slideIdx] || null;
  const links = item.links || [];
  const attachments = item.attachments || [];

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadAttachment = (att: ClubAttachment) => {
    if (att.dataUrl) {
      downloadClubAttachmentInline(att);
      return;
    }
    const url = att.assetId ? signedUrls[att.assetId] : '';
    if (!url) return;
    const a = document.createElement('a');
    a.href = `${url}&download=1`;
    a.download = att.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadCover = () => {
    if (!item.coverImage) return;
    if (item.coverImage.startsWith('data:')) {
      downloadDataUrl(item.coverImage, `${item.title.slice(0, 40)}.jpg`);
    } else {
      const a = document.createElement('a');
      a.href = item.coverImage;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.download = `${item.title.slice(0, 40)}.jpg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleDownloadPptx = async () => {
    if (slides.length === 0) return;
    setPptxBusy(true);
    try {
      await exportPresentationPptx(item.title, item.summary, slides);
    } finally {
      setPptxBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-start justify-center overflow-y-auto p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white border border-[#D7E2D9] rounded-2xl shadow-xl my-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-[#DCE6DE] px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="text-xs text-[#4E6358] truncate">
            {typeLabel} · {item.dateLabel}
            {item.format ? ` · ${item.format}` : ''}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void copyValue('all', buildMaterialCopyText(item))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
            >
              {copiedId === 'all' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">
                {copiedId === 'all'
                  ? isUk ? 'Скопійовано' : 'Скопировано'
                  : isUk ? 'Копіювати' : 'Копировать'}
              </span>
            </button>
            {isAdmin && item.isCustom && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(item)}
                aria-label={isUk ? 'Редагувати' : 'Редактировать'}
                className="p-1.5 text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {isAdmin && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                aria-label={isUk ? 'Видалити' : 'Удалить'}
                className="p-1.5 text-[#8E2A2A] border border-[#EBCACA] rounded-lg hover:bg-[#FDF4F4]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isUk ? 'Закрити' : 'Закрыть'}
              className="p-1.5 text-[#4E6358] hover:text-[#15241D] rounded-lg hover:bg-[#EDF3EE]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 sm:p-8 space-y-6">
          {/* Title & summary */}
          <div className="space-y-2">
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#15241D] leading-tight">
              {item.title}
            </h2>
            {item.speaker && (
              <p className="text-xs text-[#5A7064]">
                {speakerPrefix} {item.speaker}
              </p>
            )}
            <p className="text-sm sm:text-base text-[#3F5449] leading-relaxed">{item.summary}</p>
          </div>

          {/* Cover Image */}
          {item.coverImage && (
            <div className="space-y-2">
              <img
                src={item.coverImage}
                alt={item.title}
                className="w-full max-h-[420px] object-cover rounded-xl border border-[#DCE6DE]"
              />
              <button
                type="button"
                onClick={handleDownloadCover}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:text-[#123324]"
              >
                <Download className="w-3.5 h-3.5" />
                {isUk ? 'Скачати зображення' : 'Скачать изображение'}
              </button>
            </div>
          )}

          {/* Video Player */}
          {(signedVideoUrl || ytEmbed || vimeoEmbed || directVideo) && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#15241D]">
                  <Film className="w-4 h-4 text-[#1E4D38]" />
                  {isUk ? 'Відеоматеріал' : 'Видеоматериал'}
                </div>
                {signedVideoUrl && (
                  <a
                    href={`${signedVideoUrl}&download=1`}
                    download
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:text-[#123324]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isUk ? 'Скачати відео' : 'Скачать видео'}
                  </a>
                )}
              </div>

              {signedVideoUrl ? (
                <video
                  src={signedVideoUrl}
                  controls
                  playsInline
                  className="w-full rounded-xl bg-black max-h-[460px]"
                />
              ) : ytEmbed || vimeoEmbed ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-[#DCE6DE] bg-black">
                  <iframe
                    src={ytEmbed || vimeoEmbed || ''}
                    title={item.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full"
                  />
                </div>
              ) : (
                <video
                  src={item.videoUrl}
                  controls
                  playsInline
                  className="w-full rounded-xl bg-black max-h-[460px]"
                />
              )}
            </div>
          )}

          {/* External Video Link (if non-embeddable) */}
          {item.videoUrl && !ytEmbed && !vimeoEmbed && !directVideo && !signedVideoUrl && (
            <a
              href={item.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-3 p-4 bg-[#EFF6F1] border border-[#C6DDD0] rounded-xl text-sm font-medium text-[#1E4D38] hover:bg-[#E4EEE6]"
            >
              <span className="inline-flex items-center gap-2">
                <Film className="w-4 h-4 shrink-0" />
                {isUk ? 'Відкрити відео за посиланням' : 'Открыть видео по ссылке'}
              </span>
              <ExternalLink className="w-4 h-4 shrink-0" />
            </a>
          )}

          {/* Presentation Slides Viewer */}
          {slides.length > 0 && activeSlide && (
            <div className="space-y-3 p-4 sm:p-5 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#15241D]">
                  <Presentation className="w-4 h-4 text-[#1E4D38]" />
                  {isUk ? 'Презентація' : 'Презентация'} ({slideIdx + 1} / {slides.length})
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={pptxBusy}
                    onClick={() => void handleDownloadPptx()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {pptxBusy ? 'PPTX…' : isUk ? 'Скачати PPTX' : 'Скачать PPTX'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyValue('slides', buildSlidesCopyText(item.title, slides))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                  >
                    {copiedId === 'slides' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'slides'
                      ? isUk ? 'Скопійовано' : 'Скопировано'
                      : isUk ? 'Копіювати слайди' : 'Копировать слайды'}
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#CFE0D4] rounded-xl p-5 sm:p-6 space-y-3 min-h-[180px]">
                <h3 className="font-display text-2xl font-semibold text-[#15241D]">
                  {activeSlide.title}
                </h3>
                <ul className="space-y-2 text-sm text-[#2B4337] list-disc pl-5">
                  {activeSlide.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                {activeSlide.speakerNotes && showNotes && (
                  <div className="pt-3 border-t border-[#E7EFE9] text-xs text-[#4E6358]">
                    <strong>{isUk ? 'Нотатки спікера:' : 'Заметки спикера:'}</strong>{' '}
                    {activeSlide.speakerNotes}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={slideIdx <= 0}
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="p-2 border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] disabled:opacity-40"
                    aria-label={isUk ? 'Попередній слайд' : 'Предыдущий слайд'}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={slideIdx >= slides.length - 1}
                    onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    className="p-2 border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] disabled:opacity-40"
                    aria-label={isUk ? 'Наступний слайд' : 'Следующий слайд'}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                {activeSlide.speakerNotes && (
                  <button
                    type="button"
                    onClick={() => setShowNotes((v) => !v)}
                    className="text-xs font-medium text-[#1E4D38] hover:underline"
                  >
                    {showNotes
                      ? isUk ? 'Сховати нотатки' : 'Скрыть заметки'
                      : isUk ? 'Показати нотатки спікера' : 'Показать заметки спикера'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Markdown Article Body */}
          <div className="rk-prose pt-2 border-t border-[#E7EFE9]">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#1E4D38] underline hover:opacity-80"
                  >
                    {children}
                  </a>
                ),
              }}
            >
              {item.details}
            </ReactMarkdown>
          </div>

          {/* Active Links */}
          {links.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[#E7EFE9]">
              <h3 className="text-sm font-semibold text-[#15241D] flex items-center gap-2">
                <Link2 className="w-4 h-4 text-[#1E4D38]" />
                {isUk ? 'Корисні посилання' : 'Полезные ссылки'}
              </h3>
              <div className="space-y-2">
                {links.map((link, idx) => (
                  <div
                    key={`${link.url}-${idx}`}
                    className="flex items-center justify-between gap-3 p-3 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl"
                  >
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-sm font-medium text-[#1E4D38] hover:underline min-w-0"
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span className="truncate">{link.label || link.url}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void copyValue(`link-${idx}`, link.url)}
                      className="p-1.5 text-[#4E6358] hover:text-[#15241D] rounded-lg hover:bg-[#EDF3EE] shrink-0"
                      aria-label={isUk ? 'Копіювати посилання' : 'Копировать ссылку'}
                    >
                      {copiedId === `link-${idx}` ? (
                        <Check className="w-4 h-4 text-[#1E4D38]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Downloadable Files & Documents */}
          {attachments.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[#E7EFE9]">
              <h3 className="text-sm font-semibold text-[#15241D] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#1E4D38]" />
                {isUk ? 'Файли та документи для завантаження' : 'Файлы и документы для скачивания'}
              </h3>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {attachments.map((att, idx) => {
                  const canDownload = Boolean(att.dataUrl || (att.assetId && signedUrls[att.assetId]));
                  return (
                    <button
                      key={`${att.name}-${idx}`}
                      type="button"
                      disabled={!canDownload}
                      onClick={() => handleDownloadAttachment(att)}
                      className="flex items-center justify-between gap-3 p-3.5 text-left bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl hover:bg-[#EDF3EE] disabled:opacity-50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#15241D] truncate">{att.name}</p>
                        <p className="text-xs text-[#5A7064]">
                          {formatClubFileSize(att.size)}
                        </p>
                      </div>
                      <Download className="w-4 h-4 text-[#1E4D38] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer CTA */}
          <div className="pt-4 border-t border-[#E7EFE9] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onAskMentor(
                  isUk
                    ? `Склади план дій за матеріалом Клубу «${item.title}» (${item.summary}).`
                    : `Составь план действий по материалу Клуба «${item.title}» (${item.summary}).`,
                );
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B]"
            >
              {planWithAILabel}
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-[#4E6358] hover:text-[#15241D]"
            >
              {isUk ? 'Закрити' : 'Закрыть'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
