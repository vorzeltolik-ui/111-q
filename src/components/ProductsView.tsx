import { useMemo, useState } from 'react';
import { Search, ArrowRight } from 'lucide-react';
import { HERO_IMAGES, type ProductCategory } from '../data/roslynaData';
import { getLocalizedCatalog, UI_STRINGS, type Lang } from '../i18n/translations';

interface ProductsViewProps {
  lang: Lang;
  onAskMentor: (prompt: string, mode: 'products' | 'business') => void;
}

export function ProductsView({ lang, onAskMentor }: ProductsViewProps) {
  const t = UI_STRINGS[lang].products;
  const { categories, products, incomeStreams } = getLocalizedCatalog(lang);

  const [category, setCategory] = useState<ProductCategory>('all');
  const [queryText, setQueryText] = useState('');
  const [imgErrProducts, setImgErrProducts] = useState(false);
  const [imgErrLab, setImgErrLab] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return products.filter((item) => {
      const matchesCat = category === 'all' || item.category === category;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q) ||
        item.keyBenefits.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [products, category, queryText]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16 space-y-12">
      <section className="grid lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between py-2">
          <div>
            <p className="text-xs text-[#4E6358] mb-2">{t.kicker}</p>
            <h1 className="font-display text-3xl sm:text-5xl font-semibold text-[#15241D] leading-tight text-balance">
              {t.heroTitle}
            </h1>
            <p className="mt-4 text-sm sm:text-base text-[#3D5247] leading-relaxed max-w-xl">
              {t.heroSub}
            </p>
          </div>
          <div className="mt-8 pt-6 border-t border-[#D7E2D9] grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono text-2xl font-medium text-[#1E4D38] tabular-nums">17+</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.stat1Label}</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-[#1E4D38] tabular-nums">6</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.stat2Label}</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-medium text-[#1E4D38] tabular-nums">ISO</p>
              <p className="text-xs text-[#4E6358] mt-1">{t.stat3Label}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 grid grid-cols-2 gap-4 items-stretch">
          <div className="rounded-xl overflow-hidden bg-[#E5EDE7] min-h-[240px]">
            {!imgErrProducts ? (
              <img
                src={HERO_IMAGES.products}
                alt={t.imgFallback1}
                referrerPolicy="no-referrer"
                onError={() => setImgErrProducts(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-end p-5 bg-gradient-to-br from-[#234C39] to-[#142B20] text-white text-sm">
                {t.imgFallback1}
              </div>
            )}
          </div>
          <div className="rounded-xl overflow-hidden bg-[#E5EDE7] min-h-[240px]">
            {!imgErrLab ? (
              <img
                src={HERO_IMAGES.lab}
                alt={t.imgFallback2}
                referrerPolicy="no-referrer"
                onError={() => setImgErrLab(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-end p-5 bg-gradient-to-br from-[#2C5945] to-[#162E23] text-white text-sm">
                {t.imgFallback2}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#15241D]">
              {t.catalogTitle}
            </h2>
            <p className="text-sm text-[#4E6358] mt-1">{t.catalogSub}</p>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#63786C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D1DDD3] rounded-lg focus:outline-none focus:border-[#1E4D38]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#EDF2EE] rounded-lg w-fit">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                category === cat.id
                  ? 'bg-white text-[#15241D] shadow-sm'
                  : 'text-[#4E6358] hover:text-[#15241D]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {filteredProducts.length === 0 ? (
          <div className="p-10 text-center bg-white border border-[#D7E2D9] rounded-xl">
            <p className="text-sm text-[#4E6358]">{t.noResults}</p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProducts.map((item) => (
              <article
                key={item.id}
                className="bg-white border border-[#D7E2D9] rounded-xl p-5 flex flex-col justify-between hover:border-[#9EB5A5] transition-colors"
              >
                <div>
                  <p className="text-xs text-[#556B5F] mb-2">
                    {item.categoryLabel} · {item.form}
                  </p>
                  <h3 className="font-sans text-base font-semibold text-[#15241D] leading-snug">
                    {item.name}
                  </h3>
                  <p className="mt-2 text-sm text-[#3F5449] leading-relaxed">{item.purpose}</p>
                  <ul className="mt-3 space-y-1 text-xs text-[#4E6358] list-disc list-inside">
                    {item.keyBenefits.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E6EEE8] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onAskMentor(
                        lang === 'uk'
                          ? `Розкажи докладно про продукт «${item.name}» від Рослина Карпат: для чого підходить, з чим краще поєднувати та як м’яко презентувати клієнту.`
                          : `Расскажи подробно о продукте «${item.name}» от Рослина Карпат: для чего подходит, с чем лучше сочетать и как мягко презентовать клиенту.`,
                        'products',
                      )
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E4D38] hover:text-[#123324] transition-colors whitespace-nowrap"
                  >
                    {t.askMentor}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#15241D]">
              {t.programTitle}
            </h2>
            <p className="text-sm text-[#4E6358] mt-1">{t.programSub}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              onAskMentor(
                lang === 'uk'
                  ? 'Розбери докладно всі джерела доходу партнерської програми U’life та підкажи, з якого кроку краще стартувати.'
                  : 'Разбери подробно все источники дохода партнёрской программы U’life и подскажи, с какого шага лучше стартовать.',
                'business',
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#1E4D38] rounded-lg hover:bg-[#163B2B] transition-colors whitespace-nowrap shrink-0"
          >
            {t.discussBtn}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white border border-[#D7E2D9] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F0F5F1] border-b border-[#D7E2D9] text-xs font-medium text-[#3B5246]">
                <th className="py-3 px-4">{t.colSource}</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">{t.colRate}</th>
                <th className="py-3 px-4">{t.colBasis}</th>
                <th className="py-3 px-4">{t.colNote}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7EFE9] text-sm">
              {incomeStreams.map((row) => (
                <tr key={row.id} className="hover:bg-[#F9FBF9] transition-colors">
                  <td className="py-3.5 px-4 font-medium text-[#15241D] whitespace-nowrap">
                    {row.name}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-medium text-[#1E4D38] tabular-nums whitespace-nowrap">
                    {row.rate}
                  </td>
                  <td className="py-3.5 px-4 text-[#3F5449]">{row.basis}</td>
                  <td className="py-3.5 px-4 text-[#556B5F]">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
