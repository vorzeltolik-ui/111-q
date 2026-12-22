import { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Share,
  Smartphone,
  Sun,
} from 'lucide-react';
import type { Lang } from '../i18n/translations';
import { usePWAInstall } from '../hooks/usePWAInstall';

export type ThemeMode = 'light' | 'dark';
export type FontFamilyId = 'manrope' | 'inter' | 'open-sans' | 'roboto' | 'pt-serif' | 'system';

export const FONT_FAMILY_DEFAULT: FontFamilyId = 'manrope';

export interface FontOption {
  id: FontFamilyId;
  label: { uk: string; ru: string };
  description: { uk: string; ru: string };
  cssFamily: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'manrope',
    label: { uk: 'Manrope', ru: 'Manrope' },
    description: {
      uk: 'Фірмовий, м’який і сучасний (за замовчуванням)',
      ru: 'Фирменный, мягкий и современный (по умолчанию)',
    },
    cssFamily: '"Manrope", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'inter',
    label: { uk: 'Inter', ru: 'Inter' },
    description: {
      uk: 'Максимальна чіткість тексту та цифр на екрані',
      ru: 'Максимальная чёткость текста и цифр на экране',
    },
    cssFamily: '"Inter", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'open-sans',
    label: { uk: 'Open Sans', ru: 'Open Sans' },
    description: {
      uk: 'Відкритий гуманістичний, легкий для довгого читання',
      ru: 'Открытый гуманистический, лёгкий для долгого чтения',
    },
    cssFamily: '"Open Sans", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'roboto',
    label: { uk: 'Roboto', ru: 'Roboto' },
    description: {
      uk: 'Звичний та універсальний, добре читається на телефоні',
      ru: 'Привычный и универсальный, хорошо читается на телефоне',
    },
    cssFamily: '"Roboto", system-ui, -apple-system, sans-serif',
  },
  {
    id: 'pt-serif',
    label: { uk: 'PT Serif', ru: 'PT Serif' },
    description: {
      uk: 'Книжковий із засічками для спокійного читання статей',
      ru: 'Книжный с засечками для спокойного чтения статей',
    },
    cssFamily: '"PT Serif", Georgia, serif',
  },
  {
    id: 'system',
    label: { uk: 'Системний', ru: 'Системный' },
    description: {
      uk: 'Стандартний шрифт вашого пристрою, працює миттєво',
      ru: 'Стандартный шрифт вашего устройства, работает мгновенно',
    },
    cssFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif',
  },
];

export const FONT_SCALE_MIN = 85;
export const FONT_SCALE_MAX = 130;
export const FONT_SCALE_STEP = 5;
export const FONT_SCALE_DEFAULT = 100;

interface SettingsViewProps {
  lang: Lang;
  theme: ThemeMode;
  fontScale: number;
  fontFamily: FontFamilyId;
  onChangeLang: (lang: Lang) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeFontScale: (scale: number) => void;
  onChangeFontFamily: (font: FontFamilyId) => void;
}

export function SettingsView({
  lang,
  theme,
  fontScale,
  fontFamily,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
  onChangeFontFamily,
}: SettingsViewProps) {
  const isUk = lang === 'uk';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  const clampScale = (value: number) =>
    Math.max(FONT_SCALE_MIN, Math.min(FONT_SCALE_MAX, value));

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowInstallHelp((v) => !v);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 pb-16 space-y-8">
      {/* Header */}
      <div className="max-w-2xl space-y-2">
        <p className="text-xs text-[#4E6358]">
          {isUk ? 'Персональні параметри інтерфейсу' : 'Персональные параметры интерфейса'}
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#15241D] leading-tight">
          {isUk ? 'Налаштування додатка' : 'Настройки приложения'}
        </h1>
        <p className="text-sm sm:text-base text-[#3F5449] leading-relaxed">
          {isUk
            ? 'Оберіть зручну тему оформлення, розмір шрифту та збережіть портал на головний екран телефона як додаток.'
            : 'Выберите удобную тему оформления, размер шрифта и сохраните портал на главный экран телефона как приложение.'}
        </p>
      </div>

      {/* Theme Selection */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-sans text-lg font-semibold text-[#15241D]">
            {isUk ? 'Тема оформлення' : 'Тема оформления'}
          </h2>
          <p className="text-xs sm:text-sm text-[#4E6358]">
            {isUk
              ? 'Вибір автоматично зберігається для всіх розділів на цьому пристрої.'
              : 'Выбор автоматически сохраняется для всех разделов на этом устройстве.'}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            className={`text-left p-5 rounded-xl border transition-all flex items-start gap-4 ${
              theme === 'light'
                ? 'border-[#1E4D38] bg-[#EFF6F1] ring-1 ring-[#1E4D38]'
                : 'border-[#D7E2D9] bg-[#F7F9F7] hover:bg-[#EDF3EE]'
            }`}
          >
            <div className="p-2.5 rounded-lg bg-white border border-[#D7E2D9] text-[#1E4D38] shrink-0">
              <Sun className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#15241D]">
                  {isUk ? 'Світла тема' : 'Светлая тема'}
                </p>
                {theme === 'light' && (
                  <CheckCircle2 className="w-4 h-4 text-[#1E4D38] shrink-0" />
                )}
              </div>
              <p className="text-xs text-[#4E6358] mt-1 leading-relaxed">
                {isUk
                  ? 'Світлий трав’яний фон і чіткий контраст для денної роботи.'
                  : 'Светлый травяной фон и чёткий контраст для дневной работы.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            className={`text-left p-5 rounded-xl border transition-all flex items-start gap-4 ${
              theme === 'dark'
                ? 'border-[#1E4D38] bg-[#EFF6F1] ring-1 ring-[#1E4D38]'
                : 'border-[#D7E2D9] bg-[#F7F9F7] hover:bg-[#EDF3EE]'
            }`}
          >
            <div className="p-2.5 rounded-lg bg-white border border-[#D7E2D9] text-[#1E4D38] shrink-0">
              <Moon className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#15241D]">
                  {isUk ? 'Темна тема' : 'Тёмная тема'}
                </p>
                {theme === 'dark' && (
                  <CheckCircle2 className="w-4 h-4 text-[#1E4D38] shrink-0" />
                )}
              </div>
              <p className="text-xs text-[#4E6358] mt-1 leading-relaxed">
                {isUk
                  ? 'Спокійний темно-хвойний режим для вечірнього читання й чату.'
                  : 'Спокойный тёмно-хвойный режим для вечернего чтения и чата.'}
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Font Family & Size */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-6">
        {/* Font Family Picker */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {isUk ? 'Шрифт інтерфейсу' : 'Шрифт интерфейса'}
              </h2>
              <p className="text-xs sm:text-sm text-[#4E6358]">
                {isUk
                  ? 'Оберіть добре читабельний шрифт для чату, статей бази знань та кабінету.'
                  : 'Выберите хорошо читаемый шрифт для чата, статей базы знаний и кабинета.'}
              </p>
            </div>
            {fontFamily !== FONT_FAMILY_DEFAULT && (
              <button
                type="button"
                onClick={() => onChangeFontFamily(FONT_FAMILY_DEFAULT)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D] hover:bg-[#EDF3EE] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isUk ? 'За замовчуванням' : 'По умолчанию'}
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FONT_OPTIONS.map((option) => {
              const active = fontFamily === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => onChangeFontFamily(option.id)}
                  style={{ fontFamily: option.cssFamily }}
                  className={`text-left p-4 rounded-xl border transition-all flex flex-col gap-1.5 ${
                    active
                      ? 'border-[#1E4D38] bg-[#EFF6F1] ring-1 ring-[#1E4D38]'
                      : 'border-[#D7E2D9] bg-[#F7F9F7] hover:bg-[#EDF3EE]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-base font-semibold text-[#15241D]">
                      {option.label[lang]}
                    </span>
                    {active && (
                      <CheckCircle2 className="w-4 h-4 text-[#1E4D38] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[#4E6358] leading-snug">
                    {option.description[lang]}
                  </p>
                  <p className="text-xs text-[#2B4337] pt-1 border-t border-[#DCE6DE] mt-auto">
                    {isUk ? 'Аа Бб Ґґ Її Єє · 12345' : 'Аа Бб Вв Дд Яя · 12345'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[#DCE6DE] pt-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk ? 'Розмір шрифтів' : 'Размер шрифтов'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E6358]">
              {isUk
                ? 'Зручно збільшуйте або зменшуйте текст у чаті, базі знань і кабінеті.'
                : 'Удобно увеличивайте или уменьшайте текст в чате, базе знаний и кабинете.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-medium text-[#1E4D38] tabular-nums">
              {fontScale}%
            </span>
            {fontScale !== FONT_SCALE_DEFAULT && (
              <button
                type="button"
                onClick={() => onChangeFontScale(FONT_SCALE_DEFAULT)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-[#4E6358] border border-[#D7E2D9] rounded-lg hover:text-[#15241D] hover:bg-[#EDF3EE] transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isUk ? 'Скинути' : 'Сбросить'}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            disabled={fontScale <= FONT_SCALE_MIN}
            onClick={() => onChangeFontScale(clampScale(fontScale - FONT_SCALE_STEP))}
            aria-label={isUk ? 'Зменшити шрифт' : 'Уменьшить шрифт'}
            className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-sm font-medium text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] disabled:opacity-45 transition-colors shrink-0"
          >
            <Minus className="w-4 h-4" />
            <span>A</span>
          </button>

          <input
            type="range"
            min={FONT_SCALE_MIN}
            max={FONT_SCALE_MAX}
            step={FONT_SCALE_STEP}
            value={fontScale}
            onChange={(e) => onChangeFontScale(clampScale(Number(e.target.value)))}
            aria-label={isUk ? 'Масштаб шрифту' : 'Масштаб шрифта'}
            className="flex-1 accent-[#1E4D38] cursor-pointer"
          />

          <button
            type="button"
            disabled={fontScale >= FONT_SCALE_MAX}
            onClick={() => onChangeFontScale(clampScale(fontScale + FONT_SCALE_STEP))}
            aria-label={isUk ? 'Збільшити шрифт' : 'Увеличить шрифт'}
            className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-sm font-semibold text-[#1E4D38] bg-[#F0F5F1] border border-[#CFE0D4] rounded-lg hover:bg-[#E4EEE6] disabled:opacity-45 transition-colors shrink-0"
          >
            <span>A</span>
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* Live preview */}
        <div className="p-4 sm:p-5 bg-[#F7F9F7] border border-[#DCE6DE] rounded-xl space-y-1.5">
          <p className="text-xs text-[#5A7064]">
            {isUk ? 'Попередній перегляд тексту:' : 'Предварительный просмотр текста:'}
          </p>
          <p className="font-display text-2xl font-semibold text-[#15241D]">
            {isUk ? 'Особистий ШІ-наставник «Рослина Карпат»' : 'Личный ИИ-наставник «Рослина Карпат»'}
          </p>
          <p className="text-sm text-[#3F5449] leading-relaxed">
            {isUk
              ? 'Ось так виглядатимуть поради наставника, статті бази знань та нотатки у вашому особистому кабінеті.'
              : 'Вот так будут выглядеть советы наставника, статьи базы знаний и заметки в вашем личном кабинете.'}
          </p>
        </div>
        </div>
      </section>

      {/* Install as App (PWA) */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <img
              src="/pwa-192x192.png"
              alt="Рослина Карпат"
              className="w-12 h-12 rounded-xl border border-[#DCE6DE] shrink-0"
            />
            <div className="space-y-1">
              <h2 className="font-sans text-lg font-semibold text-[#15241D]">
                {isUk
                  ? 'Зберегти як додаток на головний екран'
                  : 'Сохранить как приложение на главный экран'}
              </h2>
              <p className="text-xs sm:text-sm text-[#4E6358] leading-relaxed">
                {isInstalled
                  ? isUk
                    ? 'Додаток уже встановлено на цьому пристрої та відкривається як окрема програма.'
                    : 'Приложение уже установлено на этом устройстве и открывается как отдельная программа.'
                  : isUk
                    ? 'Встановіть портал на телефон або комп’ютер для миттєвого запуску без панелі браузера.'
                    : 'Установите портал на телефон или компьютер для мгновенного запуска без панели браузера.'}
              </p>
            </div>
          </div>

          {isInstalled ? (
            <div className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-[#1E4D38] bg-[#EFF6F1] border border-[#C6DDD0] rounded-lg shrink-0 self-start sm:self-center">
              <CheckCircle2 className="w-4 h-4" />
              {isUk ? 'Встановлено' : 'Установлено'}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              {isIOS ? <Share className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              {isUk ? 'Зберегти на головний екран' : 'Сохранить на главный экран'}
            </button>
          )}
        </div>

        {!isInstalled && showInstallHelp && (
          <div className="p-4 rounded-xl bg-[#EFF6F1] border border-[#C6DDD0] text-sm text-[#1E3B2C] space-y-2 leading-relaxed">
            {isIOS ? (
              <div className="flex items-start gap-2.5">
                <Share className="w-4 h-4 mt-0.5 text-[#1E4D38] shrink-0" />
                <p>
                  {isUk
                    ? 'Натисніть «Поділитися» внизу екрана та оберіть «На початковий екран».'
                    : 'Нажмите «Поделиться» внизу экрана и выберите «На экран Домой».'}
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 mt-0.5 text-[#1E4D38] shrink-0" />
                <div className="space-y-1 text-xs sm:text-sm">
                  <p>
                    <strong>Android (Chrome):</strong>{' '}
                    {isUk
                      ? 'відкрийте меню (⋮) у верхньому правому куті та оберіть «Додати на головний екран» або «Встановити додаток».'
                      : 'откройте меню (⋮) в правом верхнем углу и выберите «Добавить на главный экран» или «Установить приложение».'}
                  </p>
                  <p>
                    <strong>iPhone / iPad (Safari):</strong>{' '}
                    {isUk
                      ? 'натисніть «Поділитися» внизу екрана та оберіть «На початковий екран».'
                      : 'нажмите «Поделиться» внизу экрана и выберите «На экран Домой».'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Interface Language */}
      <section className="bg-white border border-[#D7E2D9] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#F0F5F1] border border-[#CFE0D4] text-[#1E4D38] shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-sans text-lg font-semibold text-[#15241D]">
              {isUk ? 'Мова інтерфейсу' : 'Язык интерфейса'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4E6358] mt-0.5">
              {isUk
                ? 'Застосовується миттєво до меню, матеріалів та ШІ-наставника.'
                : 'Применяется мгновенно к меню, материалам и ИИ-наставнику.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#EDF2EE] rounded-lg w-fit shrink-0">
          <button
            type="button"
            onClick={() => onChangeLang('uk')}
            className={`px-4 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              lang === 'uk'
                ? 'bg-white text-[#15241D] shadow-sm'
                : 'text-[#4E6358] hover:text-[#15241D]'
            }`}
          >
            Українська
          </button>
          <button
            type="button"
            onClick={() => onChangeLang('ru')}
            className={`px-4 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              lang === 'ru'
                ? 'bg-white text-[#15241D] shadow-sm'
                : 'text-[#4E6358] hover:text-[#15241D]'
            }`}
          >
            Русский
          </button>
        </div>
      </section>
    </div>
  );
}
