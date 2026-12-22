import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Search,
  Upload,
  Plus,
  X,
  ArrowRight,
  Trash2,
  BookOpen,
  Pencil,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { type KnowledgeArticleItem } from '../data/roslynaData';
import { UI_STRINGS, type Lang } from '../i18n/translations';

export interface SaveArticlePayload {
  id?: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  source: string;
  isPublished: boolean;
}

interface KnowledgeBaseViewProps {
  lang: Lang;
  articles: KnowledgeArticleItem[];
  baseArticleIds: Set<string>;
  isAdmin: boolean;
  onSaveArticle: (payload: SaveArticlePayload) => Promise<void>;
  onDeleteArticle: (id: string) => Promise<void>;
  onAskMentor: (prompt: string) => void;
}

export function KnowledgeBaseView({
  lang,
  articles,
  baseArticleIds,
  isAdmin,
  onSaveArticle,
  onDeleteArticle,
  onAskMentor,
}: KnowledgeBaseViewProps) {
  const t = UI_STRINGS[lang].knowledge;

  const [selectedCategory, setSelectedCategory] = useState<string>(t.allCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeArticle, setActiveArticle] = useState<KnowledgeArticleItem | null>(null);

  // Admin-only editor / uploader state
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(
    lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база',
  );
  const [summary, setSummary] = useState('');
  const [sourceLabel, setSourceLabel] = useState('Gemini Notebook');
  const [content, setContent] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorSuccess, setEditorSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedCategory(t.allCategory);
    setActiveArticle(null);
  }, [lang, t.allCategory]);

  // Keep activeArticle synchronized if admin edits or deletes it
  useEffect(() => {
    if (!activeArticle) return;
    const match = articles.find((a) => a.id === activeArticle.id);
    if (!match) {
      setActiveArticle(null);
    } else if (match !== activeArticle) {
      setActiveArticle(match);
    }
  }, [articles, activeArticle]);

  const categories = useMemo(() => {
    const set = new Set<string>([t.allCategory]);
    for (const a of articles) set.add(a.category);
    return Array.from(set);
  }, [articles, t.allCategory]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (!isAdmin && a.isPublished === false) return false;
      const catOk = selectedCategory === t.allCategory || a.category === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q)
      );
    });
  }, [articles, selectedCategory, searchQuery, t.allCategory, isAdmin]);

  const resetEditor = () => {
    setEditingId(null);
    setTitle('');
    setCategory(lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база');
    setSummary('');
    setSourceLabel('Gemini Notebook');
    setContent('');
    setIsPublished(true);
    setEditorError(null);
  };

  const openCreateEditor = () => {
    if (!isAdmin) return;
    if (showEditor && editingId === null) {
      setShowEditor(false);
      return;
    }
    resetEditor();
    setEditorSuccess(null);
    setShowEditor(true);
  };

  const openEditEditor = (art: KnowledgeArticleItem) => {
    if (!isAdmin) return;
    setEditingId(art.id);
    setTitle(art.title);
    setCategory(art.category);
    setSummary(art.summary);
    setSourceLabel(art.source);
    setContent(art.content);
    setIsPublished(art.isPublished !== false);
    setEditorError(null);
    setEditorSuccess(null);
    setShowEditor(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) return;
    setEditorError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400 * 1024) {
      setEditorError(
        lang === 'uk'
          ? 'Оберіть текстовий файл розміром до 400 КБ (.txt, .md або .csv).'
          : 'Выберите текстовый файл размером до 400 КБ (.txt, .md или .csv).',
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) {
        setEditorError(lang === 'uk' ? 'Файл порожній.' : 'Файл пустой.');
        return;
      }
      setContent(text.slice(0, 20000));
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(txt|md|csv)$/i, '').slice(0, 120));
      }
      if (!summary.trim()) {
        setSummary(
          text
            .replace(/[#*_`>]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 220),
        );
      }
      setSourceLabel(`Файл: ${file.name.slice(0, 60)}`);
    };
    reader.onerror = () => {
      setEditorError(lang === 'uk' ? 'Не вдалося прочитати файл.' : 'Не удалось прочитать файл.');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setEditorError(null);
    setEditorSuccess(null);

    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    if (!cleanTitle || cleanContent.length < 10) {
      setEditorError(
        lang === 'uk'
          ? 'Вкажіть назву та текст матеріалу (щонайменше 10 символів).'
          : 'Укажите название и текст материала (минимум 10 символов).',
      );
      return;
    }

    const derivedSummary =
      summary.trim() ||
      cleanContent
        .replace(/[#*_`>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240) ||
      cleanTitle;

    setIsSaving(true);
    try {
      await onSaveArticle({
        id: editingId || undefined,
        title: cleanTitle.slice(0, 160),
        category:
          category.trim().slice(0, 60) ||
          (lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база'),
        summary: derivedSummary.slice(0, 400),
        content: cleanContent.slice(0, 20000),
        source: sourceLabel.trim().slice(0, 120) || 'Gemini Notebook',
        isPublished,
      });

      const wasEditing = Boolean(editingId);
      setEditorSuccess(
        wasEditing
          ? lang === 'uk'
            ? isPublished
              ? 'Зміни збережено та одразу враховуються ШІ-наставником.'
              : 'Зміни збережено як чернетку (приховано від партнерів і ШІ).'
            : isPublished
              ? 'Изменения сохранены и сразу учитываются ИИ-наставником.'
              : 'Изменения сохранены как черновик (скрыто от партнёров и ИИ).'
          : lang === 'uk'
            ? isPublished
              ? 'Матеріал опубліковано в Базі знань та підключено до ШІ-наставника.'
              : 'Матеріал збережено як чернетку (видимий лише адміністратору).'
            : isPublished
              ? 'Материал опубликован в Базе знаний и подключён к ИИ-наставнику.'
              : 'Материал сохранён как черновик (виден только администратору).',
      );
      resetEditor();
    } catch (err: unknown) {
      setEditorError(
        err instanceof Error
          ? err.message
          : lang === 'uk'
            ? 'Помилка збереження матеріалу.'
            : 'Ошибка сохранения материала.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16 space-y-8">
      <section className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-xs text-[#4E6358] mb-2">{t.kicker}</p>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#15241D] leading-tight">
            {lang === 'uk' ? 'База знань «Рослина Карпат»' : 'База знаний «Рослина Карпат»'}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#3F5449] leading-relaxed">
            {lang === 'uk'
              ? 'Офіційні та перевірені матеріали для партнерів U’life. Завантаження, редагування та публікація джерел виконуються виключно адміністратором.'
              : 'Официальные и проверенные материалы для партнёров U’life. Загрузка, редактирование и публикация источников выполняются исключительно администратором.'}
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={openCreateEditor}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0"
          >
            {showEditor && editingId === null ? (
              <X className="w-4 h-4" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            {showEditor && editingId === null
              ? lang === 'uk'
                ? 'Сховати редактор'
                : 'Скрыть редактор'
              : lang === 'uk'
                ? 'Додати / завантажити матеріал'
                : 'Добавить / загрузить материал'}
          </button>
        ) : (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 text-xs text-[#4E6358] bg-[#EDF3EE] border border-[#D4E0D7] rounded-lg whitespace-nowrap shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#1E4D38]" />
            <span>
              {lang === 'uk'
                ? 'Керування базою — лише адміністратор'
                : 'Управление базой — только администратор'}
            </span>
          </div>
        )}
      </section>

      {isAdmin && showEditor && (
        <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {editingId
                  ? lang === 'uk'
                    ? 'Редагування матеріалу бази знань'
                    : 'Редактирование материала базы знаний'
                  : lang === 'uk'
                    ? 'Завантаження нового матеріалу в Базу знань'
                    : 'Загрузка нового материала в Базу знаний'}
              </h2>
              <p className="text-xs text-[#4E6358] mt-1">
                {lang === 'uk'
                  ? 'Опубліковані матеріали доступні всім партнерам і автоматично передаються ШІ-наставнику як пріоритетне джерело.'
                  : 'Опубликованные материалы доступны всем партнёрам и автоматически передаются ИИ-наставнику как приоритетный источник.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {lang === 'uk' ? 'Завантажити .txt / .md / .csv' : 'Загрузить .txt / .md / .csv'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetEditor();
                  setShowEditor(false);
                }}
                aria-label={t.remove}
                className="p-2 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                  {t.labelTitle}
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder={t.placeholderTitle}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                  {t.labelCategory}
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  maxLength={60}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                  {t.labelSource}
                </label>
                <input
                  type="text"
                  value={sourceLabel}
                  onChange={(e) => setSourceLabel(e.target.value)}
                  maxLength={120}
                  className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                {lang === 'uk' ? 'Короткий опис (необов’язково)' : 'Краткое описание (необязательно)'}
              </label>
              <input
                type="text"
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                maxLength={400}
                placeholder={
                  lang === 'uk'
                    ? 'Буде сформовано автоматично, якщо залишити порожнім'
                    : 'Будет сформировано автоматически, если оставить пустым'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3B5246] mb-1.5">
                {lang === 'uk'
                  ? 'Текст матеріалу (Markdown, до 20 000 символів)'
                  : 'Текст материала (Markdown, до 20 000 символов)'}
              </label>
              <textarea
                rows={8}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={20000}
                placeholder={t.placeholderContent}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-[#15241D] cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="rounded border-[#CBD8CE] text-[#1E4D38] focus:ring-[#1E4D38]"
              />
              <span>
                {lang === 'uk'
                  ? 'Опубліковано (доступно партнерам і використовується ШІ-наставником)'
                  : 'Опубликовано (доступно партнёрам и используется ИИ-наставником)'}
              </span>
            </label>

            {editorError && (
              <p className="text-sm text-[#7B1E1E] bg-[#FDF2F2] border border-[#F2CACA] rounded-lg px-3.5 py-2">
                {editorError}
              </p>
            )}
            {editorSuccess && (
              <p className="text-sm text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg px-3.5 py-2">
                {editorSuccess}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {isSaving
                  ? t.savingBtn
                  : editingId
                    ? lang === 'uk'
                      ? 'Зберегти зміни'
                      : 'Сохранить изменения'
                    : lang === 'uk'
                      ? 'Зберегти в Базу знань'
                      : 'Сохранить в Базу знаний'}
              </button>
              <button
                type="button"
                onClick={() => {
                  resetEditor();
                  setShowEditor(false);
                }}
                className="px-4 py-2 text-sm text-[#4E6358] hover:text-[#15241D]"
              >
                {lang === 'uk' ? 'Скасувати' : 'Отмена'}
              </button>
              <span className="text-xs text-[#5A7064] tabular-nums">
                {content.length} / 20000 {t.symbols}
              </span>
            </div>
          </form>
        </section>
      )}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EDF2EE] rounded-lg w-fit">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat
                  ? 'bg-white text-[#15241D] shadow-sm'
                  : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#63786C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1DDD3] rounded-lg focus:outline-none focus:border-[#1E4D38]"
          />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div
          className={`${activeArticle ? 'lg:col-span-5' : 'lg:col-span-12'} grid ${
            activeArticle ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'
          } gap-4`}
        >
          {filteredArticles.map((art) => {
            const isSelected = activeArticle?.id === art.id;
            const isBaseOverride = art.isCustom && baseArticleIds.has(art.id);
            const isDraft = art.isPublished === false;
            return (
              <article
                key={art.id}
                className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
                  isSelected
                    ? 'border-[#1E4D38] bg-[#FBFDFB]'
                    : isDraft
                      ? 'border-dashed border-[#B7A47A] bg-[#FFFCF5]'
                      : 'border-[#D7E2D9] hover:border-[#9EB5A5]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5A7064] mb-2">
                    <span>
                      {art.category} · {art.readTime}
                    </span>
                    {isAdmin && isDraft && (
                      <span className="text-[11px] font-medium text-[#8C6A23]">
                        {lang === 'uk' ? 'Чернетка' : 'Черновик'}
                      </span>
                    )}
                    {isAdmin && isBaseOverride && !isDraft && (
                      <span className="text-[11px] font-medium text-[#1E4D38]">
                        {lang === 'uk' ? 'Змінено' : 'Изменено'}
                      </span>
                    )}
                  </div>
                  <h3 className="font-sans text-base font-semibold text-[#15241D] leading-snug">
                    {art.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#4E6358] leading-relaxed">{art.summary}</p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-[#E6EEE8] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveArticle(art)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:text-[#123324] whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    {isSelected ? t.opened : t.read}
                  </button>

                  {isAdmin && (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => openEditEditor(art)}
                        aria-label={lang === 'uk' ? 'Редагувати' : 'Редактировать'}
                        className="inline-flex items-center gap-1 text-xs text-[#4E6358] hover:text-[#1E4D38]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{lang === 'uk' ? 'Ред.' : 'Ред.'}</span>
                      </button>

                      {art.isCustom && (
                        <button
                          type="button"
                          onClick={() => void onDeleteArticle(art.id)}
                          aria-label={
                            isBaseOverride
                              ? lang === 'uk'
                                ? 'Скинути до базового'
                                : 'Сбросить к базовому'
                              : t.remove
                          }
                          title={
                            isBaseOverride
                              ? lang === 'uk'
                                ? 'Скинути до базового варіанту'
                                : 'Сбросить к базовому варианту'
                              : t.remove
                          }
                          className="text-[#6B7E74] hover:text-[#8E2A2A] p-0.5"
                        >
                          {isBaseOverride ? (
                            <RotateCcw className="w-3.5 h-3.5" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {activeArticle && (
          <aside className="lg:col-span-7 bg-white border border-[#D7E2D9] rounded-2xl p-6 sm:p-8 lg:sticky lg:top-24">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E3ECE5]">
              <div>
                <p className="text-xs text-[#5A7064] mb-1.5">
                  {activeArticle.category} · {activeArticle.source}
                  {isAdmin && activeArticle.isPublished === false
                    ? lang === 'uk'
                      ? ' · Чернетка'
                      : ' · Черновик'
                    : ''}
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#15241D] leading-tight">
                  {activeArticle.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label={t.remove}
                className="p-1.5 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rk-prose mt-5">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeArticle.content}</ReactMarkdown>
            </div>

            <div className="mt-6 pt-4 border-t border-[#E3ECE5] flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() =>
                  onAskMentor(
                    lang === 'uk'
                      ? `Розбери зі мною тему «${activeArticle.title}» на практичних прикладах для бізнесу Рослина Карпат U’life.`
                      : `Разбери со мной тему «${activeArticle.title}» на практических примерах для бизнеса Рослина Карпат U’life.`,
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
              >
                {t.discussAI}
                <ArrowRight className="w-4 h-4" />
              </button>

              {isAdmin && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openEditEditor(activeArticle)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {lang === 'uk' ? 'Редагувати' : 'Редактировать'}
                  </button>
                  {activeArticle.isCustom && (
                    <button
                      type="button"
                      onClick={() => void onDeleteArticle(activeArticle.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#8E2A2A] border border-[#ECCACA] rounded-lg hover:bg-[#FDF2F2] transition-colors whitespace-nowrap"
                    >
                      {baseArticleIds.has(activeArticle.id) ? (
                        <>
                          <RotateCcw className="w-3.5 h-3.5" />
                          {lang === 'uk' ? 'Скинути до базового' : 'Сбросить к базовому'}
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-3.5 h-3.5" />
                          {t.remove}
                        </>
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
