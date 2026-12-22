import React, { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Presentation,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { Lang } from '../i18n/translations';
import {
  buildSlidesCopyText,
  compressDataUrlForCover,
  downloadDataUrl,
  exportPresentationPptx,
  formatClubFileSize,
  type ClubAttachment,
  type ClubSlide,
} from '../lib/club';

type StudioTab = 'article' | 'image' | 'presentation' | 'video';

export interface GeneratedArticleDraft {
  title: string;
  summary: string;
  format: string;
  bodyMarkdown: string;
  imagePrompt: string;
  videoPrompt: string;
}

interface GeneratedImageResult {
  assetId: string;
  name: string;
  mimeType: string;
  size: number;
  signedUrl: string;
  previewDataUrl: string;
}

interface GeneratedPresentationResult {
  title: string;
  summary: string;
  slides: ClubSlide[];
}

interface GeneratedVideoResult {
  assetId: string;
  name: string;
  mimeType: string;
  size: number;
  signedUrl: string;
}

interface ClubAIAssistantProps {
  lang: Lang;
  getUserIdToken: () => Promise<string | null>;
  onInsertArticle: (draft: GeneratedArticleDraft) => void;
  onUseCoverImage: (coverDataUrl: string, attachment: ClubAttachment, signedUrl: string) => void;
  onInsertPresentation: (title: string, summary: string, slides: ClubSlide[]) => void;
  onAttachVideo: (videoAssetId: string, signedUrl: string, attachment: ClubAttachment) => void;
}

export function ClubAIAssistant({
  lang,
  getUserIdToken,
  onInsertArticle,
  onUseCoverImage,
  onInsertPresentation,
  onAttachVideo,
}: ClubAIAssistantProps) {
  const isUk = lang === 'uk';
  const [tab, setTab] = useState<StudioTab>('article');
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Article tab state
  const [artTopic, setArtTopic] = useState('');
  const [artAudience, setArtAudience] = useState('');
  const [artTone, setArtTone] = useState('');
  const [artBusy, setArtBusy] = useState(false);
  const [artResult, setArtResult] = useState<GeneratedArticleDraft | null>(null);

  // Image tab state
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgRatio, setImgRatio] = useState<'16:9' | '1:1' | '4:3' | '9:16'>('16:9');
  const [imgBusy, setImgBusy] = useState(false);
  const [imgResult, setImgResult] = useState<GeneratedImageResult | null>(null);
  const [imgApplying, setImgApplying] = useState(false);

  // Presentation tab state
  const [presTopic, setPresTopic] = useState('');
  const [presAudience, setPresAudience] = useState('');
  const [presCount, setPresCount] = useState(7);
  const [presBusy, setPresBusy] = useState(false);
  const [presResult, setPresResult] = useState<GeneratedPresentationResult | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);
  const [pptxBusy, setPptxBusy] = useState(false);

  // Video tab state
  const [vidPrompt, setVidPrompt] = useState('');
  const [vidRatio, setVidRatio] = useState<'16:9' | '9:16'>('16:9');
  const [vidDuration, setVidDuration] = useState<'4s' | '6s' | '8s' | '10s'>('6s');
  const [vidBusy, setVidBusy] = useState(false);
  const [vidResult, setVidResult] = useState<GeneratedVideoResult | null>(null);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const authedPost = async <T,>(url: string, body: Record<string, unknown>): Promise<T> => {
    const token = await getUserIdToken();
    if (!token) {
      throw new Error(
        isUk ? 'Потрібна авторизація адміністратора.' : 'Требуется авторизация администратора.',
      );
    }
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = (await resp.json()) as T & { error?: string };
    if (!resp.ok) {
      throw new Error(
        data.error ||
          (isUk ? 'Помилка виконання запиту до ШІ.' : 'Ошибка выполнения запроса к ИИ.'),
      );
    }
    return data;
  };

  const handleGenerateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artTopic.trim()) return;
    setArtBusy(true);
    setError(null);
    try {
      const data = await authedPost<GeneratedArticleDraft>('/api/club/ai/article', {
        topic: artTopic.trim(),
        audience: artAudience.trim(),
        tone: artTone.trim(),
        lang,
      });
      setArtResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка генерації статті.');
    } finally {
      setArtBusy(false);
    }
  };

  const handleGenerateImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imgPrompt.trim()) return;
    setImgBusy(true);
    setError(null);
    try {
      const data = await authedPost<GeneratedImageResult>('/api/club/ai/image', {
        prompt: imgPrompt.trim(),
        aspectRatio: imgRatio,
        lang,
      });
      setImgResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка генерації картинки.');
    } finally {
      setImgBusy(false);
    }
  };

  const handleApplyImageAsCover = async () => {
    if (!imgResult) return;
    setImgApplying(true);
    setError(null);
    try {
      const compressed = await compressDataUrlForCover(imgResult.previewDataUrl);
      onUseCoverImage(
        compressed,
        {
          name: imgResult.name,
          mimeType: imgResult.mimeType,
          size: imgResult.size,
          assetId: imgResult.assetId,
          dataUrl: '',
        },
        imgResult.signedUrl,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося вставити обкладинку.');
    } finally {
      setImgApplying(false);
    }
  };

  const handleGeneratePresentation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presTopic.trim()) return;
    setPresBusy(true);
    setError(null);
    try {
      const data = await authedPost<GeneratedPresentationResult>('/api/club/ai/presentation', {
        topic: presTopic.trim(),
        audience: presAudience.trim(),
        slideCount: presCount,
        lang,
      });
      setPresResult(data);
      setSlideIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка генерації презентації.');
    } finally {
      setPresBusy(false);
    }
  };

  const handleDownloadPptx = async () => {
    if (!presResult || presResult.slides.length === 0) return;
    setPptxBusy(true);
    try {
      await exportPresentationPptx(presResult.title, presResult.summary, presResult.slides);
    } finally {
      setPptxBusy(false);
    }
  };

  const handleGenerateVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vidPrompt.trim()) return;
    setVidBusy(true);
    setError(null);
    try {
      const data = await authedPost<GeneratedVideoResult>('/api/club/ai/video', {
        prompt: vidPrompt.trim(),
        aspectRatio: vidRatio,
        duration: vidDuration,
        lang,
      });
      setVidResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка генерації відео.');
    } finally {
      setVidBusy(false);
    }
  };

  const tabs: { id: StudioTab; label: string; icon: React.ReactNode }[] = [
    { id: 'article', label: isUk ? 'Стаття' : 'Статья', icon: <FileText className="w-4 h-4" /> },
    { id: 'image', label: isUk ? 'Картинка' : 'Картинка', icon: <ImageIcon className="w-4 h-4" /> },
    {
      id: 'presentation',
      label: isUk ? 'Презентація' : 'Презентация',
      icon: <Presentation className="w-4 h-4" />,
    },
    { id: 'video', label: isUk ? 'Відео' : 'Видео', icon: <Film className="w-4 h-4" /> },
  ];

  const activeSlide = presResult?.slides[slideIdx] || null;

  return (
    <section className="bg-white border border-[#C6DDD0] rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-[#1E4D38]">
            <Sparkles className="w-5 h-5" />
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk ? 'ШІ-помічник для створення контенту' : 'ИИ-помощник для создания контента'}
            </h2>
          </div>
          <p className="text-xs text-[#4E6358]">
            {isUk
              ? 'Доступно лише адміністратору: створюйте статті, обкладинки, презентації PPTX та відео й одразу додавайте в бібліотеку.'
              : 'Доступно только администратору: создавайте статьи, обложки, презентации PPTX и видео и сразу добавляйте в библиотеку.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-[#15241D] shadow-sm'
                  : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 text-xs sm:text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg">
          {error}
        </div>
      )}

      {/* TAB 1: ARTICLE */}
      {tab === 'article' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleGenerateArticle(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Тема статті або матеріалу' : 'Тема статьи или материала'}
              </label>
              <input
                type="text"
                required
                value={artTopic}
                onChange={(e) => setArtTopic(e.target.value)}
                placeholder={
                  isUk
                    ? 'Наприклад: Осіння програма підтримки імунітету для всієї родини'
                    : 'Например: Осенняя программа поддержки иммунитета для всей семьи'
                }
                className="w-full px-3.5 py-2 text-sm border border-[#CBD8CE] rounded-lg"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? 'Аудиторія (необов’язково)' : 'Аудитория (необязательно)'}
                </label>
                <input
                  type="text"
                  value={artAudience}
                  onChange={(e) => setArtAudience(e.target.value)}
                  placeholder={isUk ? 'Партнери-новачки / клієнти' : 'Партнёры-новички / клиенты'}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? 'Стиль подачі (необов’язково)' : 'Стиль подачи (необязательно)'}
                </label>
                <input
                  type="text"
                  value={artTone}
                  onChange={(e) => setArtTone(e.target.value)}
                  placeholder={isUk ? 'Теплий, практичний, покроковий' : 'Тёплый, практичный, пошаговый'}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={artBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
            >
              {artBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {artBusy
                ? isUk
                  ? 'Складаю статтю…'
                  : 'Составляю статью…'
                : isUk
                  ? 'Згенерувати статтю'
                  : 'Сгенерировать статью'}
            </button>
          </form>

          {artResult && (
            <div className="p-4 sm:p-5 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-3">
              <div>
                <p className="text-xs text-[#5A7064]">{artResult.format}</p>
                <h3 className="font-display text-2xl font-semibold text-[#15241D]">
                  {artResult.title}
                </h3>
                <p className="text-sm text-[#3F5449] mt-1">{artResult.summary}</p>
              </div>
              <pre className="p-3 bg-white border border-[#DCE6DE] rounded-lg text-xs text-[#2B4337] whitespace-pre-wrap max-h-64 overflow-y-auto font-sans leading-relaxed">
                {artResult.bodyMarkdown}
              </pre>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onInsertArticle(artResult)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B]"
                >
                  <FileText className="w-4 h-4" />
                  {isUk ? 'Вставити в форму статті' : 'Вставить в форму статьи'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText('article', `${artResult.title}\n\n${artResult.summary}\n\n${artResult.bodyMarkdown}`)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                >
                  {copiedKey === 'article' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'article'
                    ? isUk ? 'Скопійовано' : 'Скопировано'
                    : isUk ? 'Копіювати текст' : 'Копировать текст'}
                </button>
                {artResult.imagePrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      setImgPrompt(artResult.imagePrompt);
                      setTab('image');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    {isUk ? 'Створити обкладинку →' : 'Создать обложку →'}
                  </button>
                )}
                {artResult.videoPrompt && (
                  <button
                    type="button"
                    onClick={() => {
                      setVidPrompt(artResult.videoPrompt);
                      setTab('video');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                  >
                    <Film className="w-3.5 h-3.5" />
                    {isUk ? 'Створити відео →' : 'Создать видео →'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: IMAGE */}
      {tab === 'image' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleGenerateImage(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Опис зображення (українською, російською або англійською)' : 'Описание изображения (на русском, украинском или английском)'}
              </label>
              <textarea
                rows={3}
                required
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder={
                  isUk
                    ? 'Світлий дерев’яний стіл із карпатськими травами, краплями роси, м’яке ранкове сонце, мінімалістичне фото'
                    : 'Светлый деревянный стол с карпатскими травами, каплями росы, мягкое утреннее солнце, минималистичное фото'
                }
                className="w-full px-3.5 py-2 text-sm border border-[#CBD8CE] rounded-lg"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg">
                {(['16:9', '1:1', '4:3', '9:16'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setImgRatio(ratio)}
                    className={`px-3 py-1 text-xs font-mono rounded-md ${
                      imgRatio === ratio ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={imgBusy}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
              >
                {imgBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                {imgBusy
                  ? isUk
                    ? 'Генерую картинку…'
                    : 'Генерирую картинку…'
                  : isUk
                    ? 'Згенерувати картинку'
                    : 'Сгенерировать картинку'}
              </button>
            </div>
          </form>

          {imgResult && (
            <div className="p-4 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-3">
              <img
                src={imgResult.previewDataUrl}
                alt={imgResult.name}
                className="w-full max-h-96 object-contain rounded-lg bg-[#EDF2EE]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={imgApplying}
                  onClick={() => void handleApplyImageAsCover()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
                >
                  {imgApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                  {isUk ? 'Встановити обкладинкою статті' : 'Сделать обложкой статьи'}
                </button>
                <button
                  type="button"
                  onClick={() => downloadDataUrl(imgResult.previewDataUrl, imgResult.name)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isUk ? 'Скачати' : 'Скачать'} ({formatClubFileSize(imgResult.size)})
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRESENTATION */}
      {tab === 'presentation' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleGeneratePresentation(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Тема презентації' : 'Тема презентации'}
              </label>
              <input
                type="text"
                required
                value={presTopic}
                onChange={(e) => setPresTopic(e.target.value)}
                placeholder={
                  isUk
                    ? 'Наприклад: Як запустити перших 10 клієнтів у «Рослина Карпат» за 30 днів'
                    : 'Например: Как запустить первых 10 клиентов в «Рослина Карпат» за 30 дней'
                }
                className="w-full px-3.5 py-2 text-sm border border-[#CBD8CE] rounded-lg"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? 'Аудиторія (необов’язково)' : 'Аудитория (необязательно)'}
                </label>
                <input
                  type="text"
                  value={presAudience}
                  onChange={(e) => setPresAudience(e.target.value)}
                  placeholder={isUk ? 'Команда / гості ефіру' : 'Команда / гости эфира'}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1">
                  {isUk ? `Кількість слайдів: ${presCount}` : `Количество слайдов: ${presCount}`}
                </label>
                <input
                  type="range"
                  min={4}
                  max={12}
                  step={1}
                  value={presCount}
                  onChange={(e) => setPresCount(Number(e.target.value))}
                  className="w-full accent-[#1E4D38]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={presBusy}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
            >
              {presBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Presentation className="w-4 h-4" />}
              {presBusy
                ? isUk
                  ? 'Створюю слайди…'
                  : 'Создаю слайды…'
                : isUk
                  ? 'Згенерувати презентацію'
                  : 'Сгенерировать презентацию'}
            </button>
          </form>

          {presResult && activeSlide && (
            <div className="p-4 sm:p-5 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#15241D]">
                    {presResult.title}
                  </h3>
                  <p className="text-xs text-[#4E6358]">{presResult.summary}</p>
                </div>
                <span className="font-mono text-xs text-[#1E4D38] tabular-nums">
                  {slideIdx + 1} / {presResult.slides.length}
                </span>
              </div>

              <div className="bg-white border border-[#CFE0D4] rounded-xl p-5 sm:p-6 space-y-3 min-h-[190px]">
                <h4 className="font-display text-xl sm:text-2xl font-semibold text-[#15241D]">
                  {activeSlide.title}
                </h4>
                <ul className="space-y-2 text-sm text-[#2B4337] list-disc pl-5">
                  {activeSlide.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
                {activeSlide.speakerNotes && (
                  <p className="text-xs text-[#5A7064] pt-2 border-t border-[#E7EFE9]">
                    <strong>{isUk ? 'Нотатка спікеру:' : 'Заметка спикеру:'}</strong>{' '}
                    {activeSlide.speakerNotes}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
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
                    disabled={slideIdx >= presResult.slides.length - 1}
                    onClick={() => setSlideIdx((i) => Math.min(presResult.slides.length - 1, i + 1))}
                    className="p-2 border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] disabled:opacity-40"
                    aria-label={isUk ? 'Наступний слайд' : 'Следующий слайд'}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onInsertPresentation(presResult.title, presResult.summary, presResult.slides)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B]"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    {isUk ? 'Додати у форму матеріалу' : 'Добавить в форму материала'}
                  </button>
                  <button
                    type="button"
                    disabled={pptxBusy}
                    onClick={() => void handleDownloadPptx()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE] disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {pptxBusy ? 'PPTX…' : isUk ? 'Скачати PPTX' : 'Скачать PPTX'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText('slides', buildSlidesCopyText(presResult.title, presResult.slides))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                  >
                    {copiedKey === 'slides' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'slides'
                      ? isUk ? 'Скопійовано' : 'Скопировано'
                      : isUk ? 'Копіювати' : 'Копировать'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: VIDEO */}
      {tab === 'video' && (
        <div className="space-y-4">
          <form onSubmit={(e) => void handleGenerateVideo(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1">
                {isUk ? 'Сценарій короткого відеоролика' : 'Сценарий короткого видеоролика'}
              </label>
              <textarea
                rows={3}
                required
                value={vidPrompt}
                onChange={(e) => setVidPrompt(e.target.value)}
                placeholder={
                  isUk
                    ? 'Плавний проліт камери над зеленими схилами Карпат на світанку, легкий туман, теплі сонячні промені, кінематографічно'
                    : 'Плавный пролёт камеры над зелёными склонами Карпат на рассвете, лёгкий туман, тёплые солнечные лучи, кинематографично'
                }
                className="w-full px-3.5 py-2 text-sm border border-[#CBD8CE] rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg">
                {(['16:9', '9:16'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setVidRatio(ratio)}
                    className={`px-3 py-1 text-xs font-mono rounded-md ${
                      vidRatio === ratio ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358]'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg">
                {(['4s', '6s', '8s', '10s'] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setVidDuration(dur)}
                    className={`px-3 py-1 text-xs font-mono rounded-md ${
                      vidDuration === dur ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358]'
                    }`}
                  >
                    {dur}
                  </button>
                ))}
              </div>
              <button
                type="submit"
                disabled={vidBusy}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] disabled:opacity-60"
              >
                {vidBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
                {vidBusy
                  ? isUk
                    ? 'Генерую відео (1–3 хв)…'
                    : 'Генерирую видео (1–3 мин)…'
                  : isUk
                    ? 'Згенерувати відео'
                    : 'Сгенерировать видео'}
              </button>
            </div>

            {vidBusy && (
              <p className="text-xs text-[#4E6358]">
                {isUk
                  ? 'Створення відео займає трохи більше часу, будь ласка, не закривайте сторінку.'
                  : 'Создание видео занимает немного больше времени, пожалуйста, не закрывайте страницу.'}
              </p>
            )}
          </form>

          {vidResult && (
            <div className="p-4 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-3">
              <video
                src={vidResult.signedUrl}
                controls
                playsInline
                className="w-full max-h-96 rounded-lg bg-black"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onAttachVideo(vidResult.assetId, vidResult.signedUrl, {
                      name: vidResult.name,
                      mimeType: vidResult.mimeType,
                      size: vidResult.size,
                      assetId: vidResult.assetId,
                      dataUrl: '',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B]"
                >
                  <Film className="w-4 h-4" />
                  {isUk ? 'Прикріпити відео до матеріалу' : 'Прикрепить видео к материалу'}
                </button>
                <a
                  href={`${vidResult.signedUrl}&download=1`}
                  download={vidResult.name}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] border border-[#CFE0D4] rounded-lg hover:bg-[#EDF3EE]"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isUk ? 'Скачати MP4' : 'Скачать MP4'} ({formatClubFileSize(vidResult.size)})
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
