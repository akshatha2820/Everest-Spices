import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Quote,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  fetchHomepageData,
  fetchPublicCategories,
  fetchPublicRecipes,
} from '../../features/store/storeService';
import { EVEREST_TESTIMONIALS } from '../../data/everestCatalog';
import { getErrorMessage, supabase } from '../../lib/supabase';
import { env } from '../../config/env';
import { ProductCard } from '../../components/store/ProductCard';
import { HeroSpiceFallback } from '../../components/store/HeroSpiceFallback';
import { ErrorBanner, LoadingSkeleton } from '../../components/ui/StateViews';
import { useToast } from '../../hooks/useToast';

const HeroSpiceScene3D = lazy(() => import('../../components/store/HeroSpiceScene3D'));

function canEnable3DHero() {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
  if (window.innerWidth < 768) return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function HomePage() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [categories, setCategories] = useState([]);
  const [featured, setFeatured] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [recipes, setRecipes] = useState([]);

  const [bestsellerOffset, setBestsellerOffset] = useState(0);
  const [activeShelfTab, setActiveShelfTab] = useState('popular');
  const [enable3D, setEnable3D] = useState(false);
  const [heroParallax, setHeroParallax] = useState({ x: 0, y: 0 });

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const rangeSectionRef = useRef(null);

  useEffect(() => {
    setEnable3D(canEnable3DHero());
  }, []);

  const handleHeroMouseMove = (e) => {
    if (!enable3D) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setHeroParallax({ x: nx * 16, y: ny * 10 });
  };

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, home, recs] = await Promise.all([
        fetchPublicCategories(),
        fetchHomepageData(),
        fetchPublicRecipes(),
      ]);
      setCategories(cats.filter((c) => !c.parent_id).slice(0, 7));
      setFeatured(home.featuredProducts || []);
      setAllProducts(home.allProducts || home.newArrivals || []);
      setRecipes(recs || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [loadHome]);

  const bestsellers = useMemo(() => {
    const list = featured.length >= 5 ? featured : allProducts;
    return list.slice(0, 10);
  }, [featured, allProducts]);

  const visibleBestsellers = useMemo(() => {
    if (bestsellers.length <= 5) return bestsellers;
    const out = [];
    for (let i = 0; i < 5; i++) {
      out.push(bestsellers[(bestsellerOffset + i) % bestsellers.length]);
    }
    return out;
  }, [bestsellers, bestsellerOffset]);

  const curatedShelfProducts = useMemo(() => {
    const bySlug = (slug) => allProducts.filter((p) => p.categories?.slug === slug);
    switch (activeShelfTab) {
      case 'pure':
        return bySlug('pure-spices').slice(0, 4);
      case 'regional':
        return allProducts
          .filter((p) =>
            ['pav-bhaji', 'chhole', 'sambhar', 'hing'].some((k) => p.slug?.includes(k))
          )
          .slice(0, 4);
      case 'tasteeto':
        return bySlug('tasteeto').slice(0, 4);
      case 'eazychef':
        return bySlug('eazy-chef').slice(0, 4);
      default:
        return bySlug('blended-spices').slice(0, 4);
    }
  }, [activeShelfTab, allProducts]);

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    const email = newsletterEmail.trim();
    if (!email || !email.includes('@')) {
      toast.warning('Enter a valid email address.');
      return;
    }
    setSubscribing(true);
    try {
      if (supabase && env.isConfigured) {
        const { error: subErr } = await supabase
          .from('newsletter_subscribers')
          .insert({ email, is_active: true });
        if (subErr) {
          if (subErr.code === '23505' || String(subErr.message || '').toLowerCase().includes('duplicate')) {
            toast.info('Already subscribed!', 'This email is already registered for spice kitchen updates.');
            setNewsletterEmail('');
            return;
          }
          throw subErr;
        }
      }
      toast.success('Subscribed!', 'Thank you for joining the spice kitchen newsletter.');
      setNewsletterEmail('');
    } catch (err) {
      toast.error('Subscription failed', getErrorMessage(err));
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <div className="flex flex-col">
      {error && (
        <div className="mx-auto w-full max-w-[1360px] px-4 pt-4">
          <ErrorBanner message={error} onRetry={loadHome} />
        </div>
      )}

      {/* =====================================================================
          1. CINEMATIC 3D HERO SECTION (Photorealistic Studio + Living 3D Overlay)
         ===================================================================== */}
      <section
        onMouseMove={handleHeroMouseMove}
        className="spice-hero-bg relative overflow-hidden text-[#FFF8EC]"
      >
        {/* Photorealistic Studio Spice Backdrop with subtle 3D parallax */}
        <div
          className="pointer-events-none absolute inset-0 z-0 transition-transform duration-300 ease-out"
          style={{
            transform: `scale(1.04) translate3d(${-heroParallax.x}px, ${-heroParallax.y}px, 0)`,
          }}
        >
          <HeroSpiceFallback />
        </div>

        {/* Living 3D Floating Spices, Rotating Chillies, Leaves, Seeds & Golden Vortex */}
        {enable3D && (
          <div className="pointer-events-none absolute inset-0 z-[1]">
            <Suspense fallback={null}>
              <HeroSpiceScene3D />
            </Suspense>
          </div>
        )}

        {/* Readable Left Editorial Copy + CTA */}
        <div className="relative z-10 mx-auto grid min-h-[410px] max-w-[1360px] grid-cols-1 items-center px-4 py-10 sm:px-6 lg:min-h-[445px] lg:grid-cols-12 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-xl space-y-3.5 lg:col-span-6"
          >
            <h1 className="font-display text-4xl font-bold leading-[1.1] tracking-tight text-[#FFF8EC] sm:text-5xl lg:text-[52px]">
              Authentic Indian
              <span className="mt-1 block text-[#EFAF25]">Spices &amp; Masalas</span>
            </h1>

            <div className="flex items-center gap-3 py-0.5">
              <span className="h-[1px] w-14 bg-[#C58A43]" />
              <span className="h-2 w-2 rotate-45 bg-[#EFAF25]" />
              <span className="h-[1px] w-14 bg-[#C58A43]" />
            </div>

            <p className="font-display text-lg italic text-[#F9E6C5] sm:text-xl">
              Bring home the rich taste of Indian cooking
            </p>

            <div className="pt-2">
              <Link
                to="/shop"
                className="inline-flex items-center gap-2 rounded-full bg-[#E51B23] px-7 py-2.5 text-sm font-semibold text-[#FFF8EC] shadow-lg transition-all hover:scale-[1.02] hover:bg-[#C8141B]"
              >
                <span>Shop Now</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </motion.div>

          {/* Animated 3D floating highlight cards subtly synchronized on right side */}
          <div className="hidden lg:col-span-6 lg:block" />
        </div>

        {/* Scroll down indicator */}
        <button
          type="button"
          onClick={() => rangeSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
          aria-label="Scroll to Explore Our Range"
          className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[#FFF8EC]/60 bg-[#351006]/85 p-1.5 text-[#FFF8EC] shadow-md transition-transform hover:translate-y-0.5"
        >
          <ChevronDown className="h-4 w-4" />
        </button>

        {/* Curved cream wave transition matching reference image */}
        <svg
          viewBox="0 0 1440 36"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none relative z-10 block h-5 w-full sm:h-7"
        >
          <path
            d="M0,18 C360,38 1080,-2 1440,18 L1440,36 L0,36 Z"
            fill="#F9E6C5"
          />
        </svg>
      </section>

      {/* =====================================================================
          2. EXPLORE OUR RANGE (Cream Beige Wave Band — 7 Categories, Seamless Bowls)
         ===================================================================== */}
      <section
        ref={rangeSectionRef}
        className="relative overflow-hidden py-6 sm:py-8"
        style={{
          background: 'radial-gradient(circle at 50% 45%, #FFF2D8 0%, #F9E6C5 62%, #F1D7AC 100%)',
        }}
      >
        {/* Subtle botanical spice leaf accents matching reference band edges */}
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none absolute -left-4 top-6 hidden h-20 w-20 -rotate-12 opacity-60 lg:block"
        >
          <path d="M18,92 C24,42 62,18 106,16 C86,58 58,86 18,92 Z" fill="#638732" />
          <path d="M20,90 C48,64 74,40 104,18" stroke="#9BBF5E" strokeWidth="2.5" fill="none" />
        </svg>
        <svg
          viewBox="0 0 120 120"
          aria-hidden="true"
          className="pointer-events-none absolute -right-4 top-8 hidden h-20 w-20 rotate-[165deg] opacity-60 lg:block"
        >
          <path d="M18,92 C24,42 62,18 106,16 C86,58 58,86 18,92 Z" fill="#638732" />
          <path d="M20,90 C48,64 74,40 104,18" stroke="#9BBF5E" strokeWidth="2.5" fill="none" />
        </svg>

        <div className="relative z-10 mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="mb-4 flex items-center justify-center gap-4">
            <span className="hidden h-[1px] flex-1 bg-[#C58A43]/60 sm:block" />
            <h2 className="font-display text-center text-2xl font-bold text-[#351006] sm:text-[28px]">
              Explore Our Range
            </h2>
            <span className="hidden h-[1px] flex-1 bg-[#C58A43]/60 sm:block" />
          </div>

          {loading ? (
            <LoadingSkeleton rows={2} />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/category/${cat.slug}`}
                  className="group flex flex-col items-center p-1 text-center transition-transform duration-200 hover:-translate-y-1"
                >
                  <div
                    className="flex h-24 w-28 items-center justify-center sm:h-28 sm:w-32"
                    style={{
                      WebkitMaskImage:
                        'radial-gradient(ellipse 64% 62% at 50% 55%, #000 44%, transparent 78%)',
                      maskImage:
                        'radial-gradient(ellipse 64% 62% at 50% 55%, #000 44%, transparent 78%)',
                    }}
                  >
                    <img
                      src={cat.image_url || '/assets/spices/cat-blended.jpg'}
                      alt={cat.name}
                      loading="lazy"
                      className="h-full w-full scale-110 object-cover transition-transform duration-300 group-hover:scale-125"
                    />
                  </div>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#351006] group-hover:text-[#E51B23] sm:text-[13px]">
                    <span>{cat.name}</span>
                    <ArrowRight className="h-3 w-3 opacity-70 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* =====================================================================
          3. OUR BESTSELLERS (Dark Chilli Brown Section + Carousel)
         ===================================================================== */}
      <section className="spice-bestseller-bg relative pb-10 pt-1 text-[#FFF8EC]">
        <svg
          viewBox="0 0 1440 28"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none -mt-2 mb-5 block h-5 w-full"
        >
          <path d="M0,0 L1440,0 L1440,12 C1080,30 360,-4 0,14 Z" fill="#F1D7AC" />
        </svg>
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="mb-6 flex items-center justify-center gap-4">
            <span className="hidden h-[1px] flex-1 bg-[#C58A43]/50 sm:block" />
            <h2 className="font-display text-center text-2xl font-bold text-[#FFF8EC] sm:text-[28px]">
              Our Bestsellers
            </h2>
            <span className="hidden h-[1px] flex-1 bg-[#C58A43]/50 sm:block" />
          </div>

          <div className="relative flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              aria-label="Previous bestsellers"
              onClick={() =>
                setBestsellerOffset((prev) =>
                  bestsellers.length ? (prev - 1 + bestsellers.length) % bestsellers.length : 0
                )
              }
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#FFF8EC]/25 bg-[#6E2712]/80 text-[#FFF8EC] shadow-md transition-colors hover:bg-[#C8141B] sm:h-9 sm:w-9"
            >
              <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>

            <div className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
              {visibleBestsellers.map((prod) => (
                <ProductCard key={prod.id} product={prod} darkSurface />
              ))}
            </div>

            <button
              type="button"
              aria-label="Next bestsellers"
              onClick={() =>
                setBestsellerOffset((prev) =>
                  bestsellers.length ? (prev + 1) % bestsellers.length : 0
                )
              }
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#FFF8EC]/25 bg-[#6E2712]/80 text-[#FFF8EC] shadow-md transition-colors hover:bg-[#C8141B] sm:h-9 sm:w-9"
            >
              <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          4. CURATED SPICE COLLECTIONS (Popular Masalas, Pure, Regional, Tasteeto, Eazy Chef, Combos)
         ===================================================================== */}
      <section className="bg-surface1 py-14 transition-colors duration-200">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-warning">
                Curated Pantry Shelves
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-textPrimary sm:text-3xl">
                Popular Masalas, Pure Spices &amp; Quick Mixes
              </h2>
            </div>
            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
            >
              <span>View Full Catalogue</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            {[
              { id: 'popular', label: 'Popular Masalas' },
              { id: 'pure', label: 'Pure Spices' },
              { id: 'regional', label: 'Regional Cooking' },
              { id: 'tasteeto', label: 'Tasteeto Collection' },
              { id: 'eazychef', label: 'Eazy Chef Collection' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveShelfTab(tab.id)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                  activeShelfTab === tab.id
                    ? 'bg-accent text-accentText shadow-sm'
                    : 'border border-border bg-surface2 text-textSecondary hover:bg-surface3'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {curatedShelfProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          5. BRAND STORY SECTION
         ===================================================================== */}
      <section className="bg-bg py-14 transition-colors duration-200">
        <div className="mx-auto grid max-w-[1360px] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-4 lg:col-span-7">
            <span className="inline-block rounded-full bg-success/15 px-3 py-1 text-xs font-semibold text-success">
              Crafted for Taste &amp; Purity
            </span>
            <h2 className="font-display text-3xl font-bold text-textPrimary sm:text-4xl">
              From Regional Spice Farms to Every Indian Kitchen
            </h2>
            <p className="text-sm leading-relaxed text-textSecondary sm:text-base">
              Indian cooking celebrates nuance — the bright golden warmth of turmeric, the lingering aroma of slow-roasted garam masala, and the punchy character of regional chillies. Our platform models an end-to-end spice pantry with batch-level expiry tracking (FEFO), authentic GST billing, and seamless doorstep delivery.
            </p>
            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-surface1 p-4">
                <ShieldCheck className="h-5 w-5 text-success" />
                <p className="mt-2 text-sm font-bold text-textPrimary">Batch &amp; Expiry Safe</p>
                <p className="mt-1 text-xs text-textMuted">FEFO dispatch &amp; automatic expired-stock blocking.</p>
              </div>
              <div className="rounded-xl border border-border bg-surface1 p-4">
                <Sparkles className="h-5 w-5 text-warning" />
                <p className="mt-2 text-sm font-bold text-textPrimary">7 Signature Ranges</p>
                <p className="mt-1 text-xs text-textMuted">Pure, Blended, Hing, Exotic, Pastes, Tasteeto &amp; Eazy Chef.</p>
              </div>
              <div className="rounded-xl border border-border bg-surface1 p-4">
                <Star className="h-5 w-5 fill-[#EFAF25] text-[#EFAF25]" />
                <p className="mt-2 text-sm font-bold text-textPrimary">Transparent Pricing</p>
                <p className="mt-1 text-xs text-textMuted">HSN-wise CGST/SGST/IGST &amp; instant PDF invoices.</p>
              </div>
            </div>
            <div className="pt-2">
              <Link
                to="/about"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
              >
                <span>Read Our Full Story</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-[#C58A43]/40 bg-[#351006] p-6 text-[#FFF8EC] shadow-xl">
              <div className="grid grid-cols-2 gap-4">
                <img src="/assets/spices/pack-turmeric.jpg" alt="Turmeric Pack" className="aspect-[4/3] w-full rounded-xl object-cover" />
                <img src="/assets/spices/pack-garam.jpg" alt="Garam Masala Pack" className="aspect-[4/3] w-full rounded-xl object-cover" />
              </div>
              <p className="mt-4 text-center text-xs text-[#F9E6C5]/80">
                All weights, ingredients, nutritional details, and batch records are centrally managed in the Admin Console.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          6. RECIPE INSPIRATION SECTION
         ===================================================================== */}
      <section className="bg-surface1 py-14 transition-colors duration-200">
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-warning">
                Cook With Our Spices
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-textPrimary sm:text-3xl">
                Recipe Inspiration
              </h2>
            </div>
            <Link
              to="/recipes"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
            >
              <span>Explore All Recipes</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {recipes.slice(0, 4).map((rec) => (
              <Link
                key={rec.id}
                to={`/recipes?slug=${rec.slug}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-border bg-surface2/50 transition-all hover:-translate-y-0.5 hover:border-borderStrong"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[#351006]">
                  <img
                    src={rec.image_url || '/assets/spices/cat-blended.svg'}
                    alt={rec.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-warning">
                    {rec.category_tag || 'Indian Kitchen'}
                  </span>
                  <h3 className="mt-1 font-display text-base font-bold text-textPrimary group-hover:text-accent">
                    {rec.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs text-textSecondary">{rec.summary}</p>
                  <div className="mt-auto flex items-center gap-3 pt-3 text-[11px] font-medium text-textMuted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {(rec.prep_time_minutes || 15) + (rec.cook_time_minutes || 25)} mins
                    </span>
                    <span>•</span>
                    <span>{rec.difficulty || 'Easy'}</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          7. CUSTOMER TESTIMONIALS & NEWSLETTER
         ===================================================================== */}
      <section className="bg-bg py-14 transition-colors duration-200">
        <div className="mx-auto max-w-[1360px] space-y-12 px-4 sm:px-6 lg:px-8">
          <div>
            <h2 className="text-center font-display text-2xl font-bold text-textPrimary sm:text-3xl">
              Loved by Home Cooks Across India
            </h2>
            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              {EVEREST_TESTIMONIALS.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-border bg-surface1 p-6 shadow-sm"
                >
                  <Quote className="h-6 w-6 text-[#EFAF25]" />
                  <p className="mt-3 text-sm leading-relaxed text-textSecondary">“{t.quote}”</p>
                  <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                    <div>
                      <p className="text-xs font-bold text-textPrimary">{t.name}</p>
                      <p className="text-[11px] text-textMuted">{t.city}</p>
                    </div>
                    <div className="flex gap-0.5 text-[#EFAF25]">
                      {Array.from({ length: t.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Newsletter */}
          <div className="rounded-2xl bg-[#5A1708] px-6 py-8 text-[#FFF8EC] shadow-xl sm:px-10">
            <div className="flex flex-col items-center justify-between gap-6 lg:flex-row">
              <div className="max-w-xl text-center lg:text-left">
                <h3 className="font-display text-2xl font-bold text-[#EFAF25]">
                  Get Fresh Spice Recipes &amp; New Launches
                </h3>
                <p className="mt-1 text-xs text-[#F9E6C5]/90 sm:text-sm">
                  Subscribe for regional masala recipes and fresh Tasteeto &amp; Eazy Chef updates.
                </p>
              </div>
              <form onSubmit={handleNewsletterSubmit} className="flex w-full max-w-md gap-2">
                <input
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Enter your email address"
                  aria-label="Newsletter email"
                  className="h-11 flex-1 rounded-full border border-[#C58A43]/50 bg-[#351006] px-4 text-sm text-[#FFF8EC] placeholder:text-[#F9E6C5]/60 focus:border-[#EFAF25] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={subscribing}
                  className="h-11 rounded-full bg-[#E51B23] px-6 text-sm font-semibold text-[#FFF8EC] hover:bg-[#C8141B] disabled:opacity-50"
                >
                  {subscribing ? 'Joining...' : 'Subscribe'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
