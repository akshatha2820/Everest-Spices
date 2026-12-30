import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChefHat, Clock, Users } from 'lucide-react';
import { fetchPublicRecipes } from '../../features/store/storeService';
import { LoadingSkeleton } from '../../components/ui/StateViews';

export function RecipesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSlug = searchParams.get('slug') || '';
  const [recipes, setRecipes] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPublicRecipes()
      .then((rows) => setRecipes(rows || []))
      .finally(() => setLoading(false));
  }, []);

  const selectedRecipe = recipes.find((r) => r.slug === activeSlug) || recipes[0] || null;

  return (
    <div className="mx-auto max-w-[1360px] space-y-10 px-4 py-10 sm:px-6 lg:px-8">
      <div className="rounded-2xl bg-[#5A1708] p-8 text-[#FFF8EC] shadow-lg">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EFAF25]/20 px-3 py-1 text-xs font-semibold text-[#EFAF25]">
          <ChefHat className="h-3.5 w-3.5" /> Spice Kitchen
        </span>
        <h1 className="mt-3 font-display text-3xl font-bold sm:text-4xl">
          Authentic Indian Recipe Inspiration
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#F9E6C5]/90">
          Step-by-step home-style recipes pairing pure ground powders, aromatic regional blends, and Eazy Chef mixes.
        </p>
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {recipes.map((rec) => {
              const isSelected = selectedRecipe?.slug === rec.slug;
              return (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => setSearchParams({ slug: rec.slug })}
                  className={`flex w-full items-center gap-4 rounded-xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? 'border-[#E51B23] bg-[#FFF8EC] shadow-md'
                      : 'border-[#DFC092] bg-[#FFF8EC]/70 hover:border-[#C58A43]'
                  }`}
                >
                  <img
                    src={rec.image_url || '/assets/spices/cat-blended.svg'}
                    alt={rec.title}
                    className="h-20 w-24 shrink-0 rounded-lg bg-[#351006] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B85A20]">
                      {rec.category_tag || 'Indian Recipe'}
                    </p>
                    <h2 className="truncate font-display text-base font-bold text-[#351006]">
                      {rec.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs text-[#5A1708]">{rec.summary}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {selectedRecipe && (
            <article className="space-y-6 rounded-2xl border border-[#DFC092] bg-[#FFF8EC] p-6 shadow-sm lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DFC092] pb-5">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#B85A20]">
                    {selectedRecipe.category_tag}
                  </span>
                  <h2 className="mt-1 font-display text-2xl font-bold text-[#351006] sm:text-3xl">
                    {selectedRecipe.title}
                  </h2>
                  <p className="mt-2 text-sm text-[#5A1708]">{selectedRecipe.summary}</p>
                </div>
                <div className="flex gap-4 text-xs font-semibold text-[#5A1708]">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#F9E6C5] px-3 py-1.5">
                    <Clock className="h-3.5 w-3.5 text-[#B85A20]" />
                    {(selectedRecipe.prep_time_minutes || 15) + (selectedRecipe.cook_time_minutes || 25)} mins
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[#F9E6C5] px-3 py-1.5">
                    <Users className="h-3.5 w-3.5 text-[#B85A20]" />
                    {selectedRecipe.servings || 4} servings
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#351006]">Key Ingredients</h3>
                  <ul className="mt-3 space-y-2 text-xs text-[#5A1708]">
                    {(selectedRecipe.ingredients || []).map((ing, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E51B23]" />
                        <span>{ing}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="font-display text-lg font-bold text-[#351006]">Method</h3>
                  <ol className="mt-3 space-y-2.5 text-xs text-[#5A1708]">
                    {(selectedRecipe.steps || []).map((step, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#351006] text-[10px] font-bold text-[#EFAF25]">
                          {i + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              {Array.isArray(selectedRecipe.featured_product_slugs) &&
                selectedRecipe.featured_product_slugs.length > 0 && (
                  <div className="border-t border-[#DFC092] pt-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#7C4A2B]">
                      Spices Featured in This Dish
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {selectedRecipe.featured_product_slugs.map((pSlug) => (
                        <Link
                          key={pSlug}
                          to={`/product/${pSlug}`}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#E51B23] px-4 py-1.5 text-xs font-semibold text-[#FFF8EC] hover:bg-[#C8141B]"
                        >
                          <span className="capitalize">{pSlug.replace(/^everest-/, '').replace(/-/g, ' ')}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
            </article>
          )}
        </div>
      )}
    </div>
  );
}
