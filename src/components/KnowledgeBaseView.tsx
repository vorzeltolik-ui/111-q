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
  Globe,
  Loader2,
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
  getAdminIdToken?: () => Promise<string | null>;
  onSaveArticle: (payload: SaveArticlePayload) => Promise<void>;
  onDeleteArticle: (id: string) => Promise<void>;
  onAskMentor: (prompt: string) => void;
}

export function KnowledgeBaseView({
  lang,
  articles,
  baseArticleIds,
  isAdmin,
  getAdminIdToken,
  onSaveArticle,
  onDeleteArticle,
  onAskMentor,
}: KnowledgeBaseViewProps) {
  const t = UI_STRINGS[lang].knowledge;

  const [selectedCategory, setSelectedCategory] = useState<string>(t.allCategory);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeArticle, setActiveArticle] = useState<KnowledgeArticleItem | null>(null);

  // Admin-only editor / uploader / URL parser state
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(
    lang === 'uk' ? 'Корпоративна база' : 'Корпоративная база',
  );
  const [summary, setSummary] = useState('');
  const [sourceLabel, setSourceLabel] = useState('Офіційний довідник 2026–2027');
  const [content, setContent] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorSuccess, setEditorSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Official website parser state
  const [parseUrl, setParseUrl] = useState('');
  const [isParsingUrl, setIsParsingUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedCategory(t.allCategory);
    setActiveArticle(null);
  }, [lang, t.allCategory]);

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
    setSourceLabel('Офіційний довідник 2026–2027');
    setContent('');
    setParseUrl('');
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

  const handleParseOfficialSite = async () => {
    if (!isAdmin || !parseUrl.trim() || isParsingUrl) return;
    setEditorError(null);
    setEditorSuccess(null);
    setIsParsingUrl(true);

    try {
      const token = getAdminIdToken ? await getAdminIdToken() : null;
      if (!token) {
        throw new Error(
          lang === 'uk'
            ? 'Потрібна повторна авторизація адміністратора.'
            : 'Требуется повторная авторизация администратора.',
        );
      }

      const resp = await fetch('/api/admin/parse-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Id-Token': token,
        },
        body: JSON.stringify({ url: parseUrl.trim() }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(
          data?.error ||
            (lang === 'uk'
              ? 'Не вдалося розпарсити сторінку.'
              : 'Не удалось распарсить страницу.'),
        );
      }

      if (data.title) setTitle(String(data.title).slice(0, 160));
      if (data.category) setCategory(String(data.category).slice(0, 60));
      if (data.content) {
        const cleanBody = String(data.content).slice(0, 20000);
        setContent(cleanBody);
        setSummary(
          cleanBody
            .replace(/[#*_`>]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 220),
        );
      }
      setSourceLabel(`Сайт: ${parseUrl.trim().slice(0, 100)}`);
      setEditorSuccess(
        lang === 'uk'
          ? 'Сторінку успішно завантажено та структуровано! Перевірте поля та натисніть «Зберегти в Базу знань».'
          : 'Страница успешно загружена и структурирована! Проверьте поля и нажмите «Сохранить в Базу знаний».',
      );
    } catch (err: unknown) {
      setEditorError(
        err instanceof Error
          ? err.message
          : lang === 'uk'
            ? 'Помилка парсингу сайту.'
            : 'Ошибка парсинга сайта.',
      );
    } finally {
      setIsParsingUrl(false);
    }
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
        source: sourceLabel.trim().slice(0, 120) || 'Офіційний довідник 2026–2027',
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
Используйте код с осторожностью.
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
{t.kicker}
{lang === 'uk' ? 'База знань «Рослина Карпат»' : 'База знаний «Рослина Карпат»'}
{lang === 'uk'
? 'Офіційні та перевірені матеріали для партнерів U’life. Завантаження, парсинг з офіційного сайту та публікація джерел виконуються адміністратором.'
: 'Официальные и проверенные материалы для партнёров U’life. Загрузка, парсинг с официального сайта и публикация источников выполняются администратором.'}
{isAdmin ? (

{showEditor && editingId === null ? (

) : (

)}
{showEditor && editingId === null
? lang === 'uk'
? 'Сховати редактор'
: 'Скрыть редактор'
: lang === 'uk'
? 'Додати / спарсити матеріал'
: 'Добавить / спарсить материал'}

) : (



{lang === 'uk'
? 'Керування базою — лише адміністратор'
: 'Управление базой — только администратор'}


)}
{isAdmin && showEditor && (
{editingId
? lang === 'uk'
? 'Редагування матеріалу бази знань'
: 'Редактирование материала базы знаний'
: lang === 'uk'
? 'Завантаження або парсинг матеріалу в Базу знань'
: 'Загрузка или парсинг материала в Базу знаний'}
{lang === 'uk'
? 'Опубліковані матеріали доступні всім партнерам і автоматично передаються ШІ-наставнику.'
: 'Опубликованные материалы доступны всем партнёрам и автоматически передаются ИИ-наставнику.'}
<button
type="button"
onClick={() => fileInputRef.current?.click()}
className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
>

{lang === 'uk' ? 'Завантажити .txt / .md / .csv' : 'Загрузить .txt / .md / .csv'}

<button
type="button"
onClick={() => {
resetEditor();
setShowEditor(false);
}}
aria-label={t.remove}
className="p-2 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
>



{/* Built-in Parser for Official Website roslynakarpat.com.ua */}
<input
type="url"
value={parseUrl}
onChange={(e) => setParseUrl(e.target.value)}
placeholder="roslynakarpat.com.ua..."
className="flex-1 px-3.5 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
<button
type="button"
onClick={() => void handleParseOfficialSite()}
disabled={isParsingUrl || !parseUrl.trim()}
className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
>
{isParsingUrl ? (
<>

{lang === 'uk' ? 'Парсинг сторінки…' : 'Парсинг страницы…'}
</>
) : (
<>

{lang === 'uk' ? 'Завантажити із сайту' : 'Загрузить с сайта'}
</>
)}

{lang === 'uk'
? 'Вставте посилання на будь-який товар, акцію або статтю з roslynakarpat.com.ua — парсер очистить текст, перекладе/структурує українською та заповнить картку.'
: 'Вставьте ссылку на любой товар, акцию или статью с roslynakarpat.com.ua — парсер очистит текст, структурирует на украинском и заполнит карточку.'}
<form onSubmit={(e) => void handleSave(e)} className="space-y-4">

{t.labelTitle}
<input
type="text"
required
value={title}
onChange={(e) => setTitle(e.target.value)}
maxLength={160}
placeholder={t.placeholderTitle}
className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{t.labelCategory}
<input
type="text"
value={category}
onChange={(e) => setCategory(e.target.value)}
maxLength={60}
className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{t.labelSource}
<input
type="text"
value={sourceLabel}
onChange={(e) => setSourceLabel(e.target.value)}
maxLength={120}
className="w-full px-3 py-2 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

{lang === 'uk' ? 'Короткий опис (необов’язково)' : 'Краткое описание (необязательно)'}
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
{lang === 'uk'
? 'Текст матеріалу (Markdown, до 20 000 символів)'
: 'Текст материала (Markdown, до 20 000 символов)'}
<textarea
rows={8}
required
value={content}
onChange={(e) => setContent(e.target.value)}
maxLength={20000}
placeholder={t.placeholderContent}
className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CBD8CE] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>
{editorError && (
{editorError}
)}
{editorSuccess && (
{editorSuccess}
)}
{isSaving
? t.savingBtn
: editingId
? lang === 'uk'
? 'Зберегти зміни'
: 'Сохранить изменения'
: lang === 'uk'
? 'Зберегти в Базу знань'
: 'Сохранить в Базу знаний'}

<button
type="button"
onClick={() => {
resetEditor();
setShowEditor(false);
}}
className="px-4 py-2 text-sm text-[#4E6358] hover:text-[#15241D]"
>
{lang === 'uk' ? 'Скасувати' : 'Отмена'}


{content.length} / 20000 {t.symbols}



)}
{categories.map((cat) => (
<button
key={cat}
type="button"
onClick={() => setSelectedCategory(cat)}
className={px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${ selectedCategory === cat ? 'bg-white text-[#15241D] shadow-sm' : 'text-[#4E6358] hover:text-[#15241D]' }}
>
{cat}

))}
<input
type="search"
value={searchQuery}
onChange={(e) => setSearchQuery(e.target.value)}
placeholder={t.searchPlaceholder}
className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1DDD3] rounded-lg focus:outline-none focus:border-[#1E4D38]"
/>

<div
className={${activeArticle ? 'lg:col-span-5' : 'lg:col-span-12'} grid ${ activeArticle ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3' } gap-4}
>
{filteredArticles.map((art) => {
const isSelected = activeArticle?.id === art.id;
const isBaseOverride = art.isCustom && baseArticleIds.has(art.id);
const isDraft = art.isPublished === false;
return (
<article
key={art.id}
className={bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${ isSelected ? 'border-[#1E4D38] bg-[#FBFDFB]' : isDraft ? 'border-dashed border-[#B7A47A] bg-[#FFFCF5]' : 'border-[#D7E2D9] hover:border-[#9EB5A5]' }}
>



{art.category} · {art.readTime}

{isAdmin && isDraft && (

{lang === 'uk' ? 'Чернетка' : 'Черновик'}

)}
{isAdmin && isBaseOverride && !isDraft && (

{lang === 'uk' ? 'Змінено' : 'Изменено'}

)}


{art.title}
{art.summary}
<button
type="button"
onClick={() => setActiveArticle(art)}
className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:text-[#123324] whitespace-nowrap"
>

{isSelected ? t.opened : t.read}
{isAdmin && (

<button
type="button"
onClick={() => openEditEditor(art)}
aria-label={lang === 'uk' ? 'Редагувати' : 'Редактировать'}
className="inline-flex items-center gap-1 text-xs text-[#4E6358] hover:text-[#1E4D38]"
>

{lang === 'uk' ? 'Ред.' : 'Ред.'}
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

) : (

)}

)}

)}


);
})}
{activeArticle && (


{activeArticle.category} · {activeArticle.source}
{isAdmin && activeArticle.isPublished === false
? lang === 'uk'
? ' · Чернетка'
: ' · Черновик'
: ''}
{activeArticle.title}


<button
type="button"
onClick={() => setActiveArticle(null)}
aria-label={t.remove}
className="p-1.5 text-[#5A7064] hover:text-[#15241D] rounded-lg hover:bg-[#F0F5F1]"
>


{activeArticle.content}
<button
type="button"
onClick={() =>
onAskMentor(
lang === 'uk'
? Розбери зі мною тему «${activeArticle.title}» на практичних прикладах для бізнесу Рослина Карпат U’life.
: Разбери со мной тему «${activeArticle.title}» на практических примерах для бизнеса Рослина Карпат U’life.,
)
}
className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap"
>
{t.discussAI}

{isAdmin && (

<button
type="button"
onClick={() => openEditEditor(activeArticle)}
className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] transition-colors whitespace-nowrap"
>

{lang === 'uk' ? 'Редагувати' : 'Редактировать'}

{activeArticle.isCustom && (
<button
type="button"
onClick={() => void onDeleteArticle(activeArticle.id)}
className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#8E2A2A] border border-[#ECCACA] rounded-lg hover:bg-[#FDF2F2] transition-colors whitespace-nowrap"
>
{baseArticleIds.has(activeArticle.id) ? (
<>

{lang === 'uk' ? 'Скинути до базового' : 'Сбросить к базовому'}
</>
) : (
<>

{t.remove}
</>
)}

)}

)}


)}


);
}
