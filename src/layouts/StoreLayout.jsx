import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Heart,
  LogOut,
  Menu,
  Moon,
  PackageCheck,
  Search,
  ShoppingCart,
  Sun,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useCart } from '../hooks/useCart';
import { useTheme } from '../hooks/useTheme';
import { useWishlist } from '../hooks/useWishlist';
import {
  fetchPublicCategories,
  fetchStorefrontSettings,
  searchSuggestions,
} from '../features/store/storeService';
import { formatINR } from '../lib/formatters';
import { EverestLogo } from '../components/ui/EverestLogo';

export function StoreLayout() {
  const { user, profile, signOut } = useAuth();
  const { summary } = useCart();
  const { count: wishlistCount } = useWishlist();
  const { theme, toggleTheme } = useTheme({
    storageKey: 'everest_store_theme',
    defaultTheme: 'light',
  });
  const navigate = useNavigate();
  const location = useLocation();

  const [settings, setSettings] = useState(null);
  const [categories, setCategories] = useState([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [productsMenuOpen, setProductsMenuOpen] = useState(false);
  const [supportMenuOpen, setSupportMenuOpen] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef(null);

  useEffect(() => {
    setMobileOpen(false);
    setSearchFocused(false);
    setProductsMenuOpen(false);
    setSupportMenuOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    let active = true;
    Promise.all([fetchStorefrontSettings(), fetchPublicCategories()])
      .then(([s, cats]) => {
        if (!active) return;
        setSettings(s);
        setCategories(cats);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const q = searchTerm.trim();
    if (q.length < 2) {
      setSuggestions(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await searchSuggestions(q);
        if (!cancelled) setSuggestions(res);
      } catch {
        if (!cancelled) setSuggestions(null);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSearchFocused(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setSearchFocused(false);
        setProductsMenuOpen(false);
        setSupportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parent_id).slice(0, 7),
    [categories]
  );

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = searchTerm.trim();
    setSearchFocused(false);
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`);
    else navigate('/shop');
  };

  const hasAnySuggestions =
    suggestions &&
    (suggestions.products.length > 0 ||
      suggestions.categories.length > 0 ||
      suggestions.brands.length > 0);

  return (
    <div
      data-theme={theme}
      className="flex min-h-screen flex-col bg-bg text-textPrimary transition-colors duration-200"
    >
      {/* Deep Spice Brown Header matching Reference Image */}
      <header className="sticky top-0 z-40 border-b border-[#5A1708]/70 bg-[#351006] text-[#FFF8EC] shadow-md">
        <div className="mx-auto flex h-[68px] max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-2 text-[#F9E6C5] hover:bg-[#5A1708] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" aria-label="Everest Spices Home">
              <EverestLogo />
            </Link>
          </div>

          {/* Primary Navigation Links */}
          <nav aria-label="Store navigation" className="hidden items-center gap-6 lg:flex">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `border-b-2 py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#EFAF25] text-[#EFAF25]'
                    : 'border-transparent text-[#FFF8EC]/90 hover:text-[#EFAF25]'
                }`
              }
            >
              Home
            </NavLink>

            <div
              className="relative"
              onMouseEnter={() => setProductsMenuOpen(true)}
              onMouseLeave={() => setProductsMenuOpen(false)}
              onFocus={() => setProductsMenuOpen(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setProductsMenuOpen(false);
                }
              }}
            >
              <Link
                to="/shop"
                aria-expanded={productsMenuOpen}
                className="inline-flex items-center gap-1 py-1 text-sm font-medium text-[#FFF8EC]/90 hover:text-[#EFAF25]"
              >
                <span>Products</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Link>
              {productsMenuOpen && (
                <div className="absolute left-0 top-full z-50 w-60 rounded-xl border border-[#C58A43]/40 bg-[#351006] p-2 shadow-2xl">
                  <Link
                    to="/shop"
                    className="block rounded-lg px-3 py-2 text-xs font-semibold text-[#EFAF25] hover:bg-[#5A1708]"
                  >
                    All Spices & Masalas
                  </Link>
                  {rootCategories.map((cat) => (
                    <Link
                      key={cat.id}
                      to={`/category/${cat.slug}`}
                      className="block rounded-lg px-3 py-2 text-xs text-[#FFF8EC] hover:bg-[#5A1708] hover:text-[#EFAF25]"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <NavLink
              to="/recipes"
              className={({ isActive }) =>
                `border-b-2 py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#EFAF25] text-[#EFAF25]'
                    : 'border-transparent text-[#FFF8EC]/90 hover:text-[#EFAF25]'
                }`
              }
            >
              Recipes
            </NavLink>

            <NavLink
              to="/about"
              className={({ isActive }) =>
                `border-b-2 py-1 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#EFAF25] text-[#EFAF25]'
                    : 'border-transparent text-[#FFF8EC]/90 hover:text-[#EFAF25]'
                }`
              }
            >
              About Us
            </NavLink>

            <div
              className="relative"
              onMouseEnter={() => setSupportMenuOpen(true)}
              onMouseLeave={() => setSupportMenuOpen(false)}
              onFocus={() => setSupportMenuOpen(true)}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) {
                  setSupportMenuOpen(false);
                }
              }}
            >
              <Link
                to="/contact"
                aria-expanded={supportMenuOpen}
                className="inline-flex items-center gap-1 py-1 text-sm font-medium text-[#FFF8EC]/90 hover:text-[#EFAF25]"
              >
                <span>Support</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </Link>
              {supportMenuOpen && (
                <div className="absolute left-0 top-full z-50 w-52 rounded-xl border border-[#C58A43]/40 bg-[#351006] p-2 shadow-2xl">
                  <Link to="/track-order" className="block rounded-lg px-3 py-2 text-xs text-[#FFF8EC] hover:bg-[#5A1708]">
                    Track Order
                  </Link>
                  <Link to="/contact" className="block rounded-lg px-3 py-2 text-xs text-[#FFF8EC] hover:bg-[#5A1708]">
                    Contact Us & Support
                  </Link>
                  <Link to="/faq" className="block rounded-lg px-3 py-2 text-xs text-[#FFF8EC] hover:bg-[#5A1708]">
                    FAQs
                  </Link>
                  <Link to="/shipping-policy" className="block rounded-lg px-3 py-2 text-xs text-[#FFF8EC] hover:bg-[#5A1708]">
                    Shipping Policy
                  </Link>
                </div>
              )}
            </div>
          </nav>

          {/* Search Bar matching Reference Image */}
          <div ref={searchBoxRef} className="relative hidden max-w-sm flex-1 md:block">
            <form onSubmit={handleSearchSubmit}>
              <input
                type="search"
                value={searchTerm}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search for spices..."
                aria-label="Search for spices"
                className="h-10 w-full rounded-full border border-[#C58A43]/40 bg-[#5A1708]/75 pl-4 pr-10 text-sm text-[#FFF8EC] placeholder:text-[#F9E6C5]/70 focus:border-[#EFAF25] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#F9E6C5] hover:text-[#EFAF25]"
              >
                <Search className="h-4 w-4" />
              </button>
            </form>

            {searchFocused && searchTerm.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-border bg-surface1 text-textPrimary shadow-2xl">
                {!hasAnySuggestions ? (
                  <div className="p-4 text-xs text-textMuted">
                    No quick matches. Press Enter to browse all spices.
                  </div>
                ) : (
                  <div className="max-h-96 divide-y divide-border overflow-y-auto">
                    {suggestions.products.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-textMuted">
                          Spices & Masalas
                        </p>
                        {suggestions.products.map((p) => (
                          <Link
                            key={p.id}
                            to={`/product/${p.slug}`}
                            onClick={() => setSearchFocused(false)}
                            className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-surface2"
                          >
                            <span className="truncate text-xs font-semibold text-textPrimary">{p.title}</span>
                            <span className="shrink-0 text-xs font-bold text-warning tabular-nums">
                              {formatINR(p.selling_price)}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    {suggestions.categories.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-textMuted">
                          Categories
                        </p>
                        {suggestions.categories.map((c) => (
                          <Link
                            key={c.id}
                            to={`/category/${c.slug}`}
                            onClick={() => setSearchFocused(false)}
                            className="block rounded-lg px-2 py-1.5 text-xs text-textSecondary hover:bg-surface2"
                          >
                            {c.name}
                          </Link>
                        ))}
                      </div>
                    )}
                    {suggestions.brands?.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-textMuted">
                          Brands
                        </p>
                        {suggestions.brands.map((b) => (
                          <Link
                            key={b.id}
                            to={`/brands/${b.slug}`}
                            onClick={() => setSearchFocused(false)}
                            className="block rounded-lg px-2 py-1.5 text-xs text-textSecondary hover:bg-surface2"
                          >
                            {b.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Utility Icons matching Reference Image */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
              title={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#FFF8EC] transition-colors hover:bg-[#5A1708]"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-[#EFAF25]" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/account"
                  aria-label="My Account"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-2 text-xs font-medium text-[#FFF8EC] hover:bg-[#5A1708]"
                >
                  <User className="h-5 w-5" />
                  <span className="hidden max-w-[90px] truncate xl:inline">
                    {profile?.full_name || 'Account'}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={signOut}
                  aria-label="Sign out"
                  className="hidden h-9 w-9 items-center justify-center rounded-full text-[#F9E6C5] hover:bg-[#5A1708] sm:inline-flex"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                aria-label="Sign in"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#FFF8EC] hover:bg-[#5A1708]"
              >
                <User className="h-5 w-5" />
              </Link>
            )}

            <Link
              to="/wishlist"
              aria-label={`Wishlist (${wishlistCount} items)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-[#FFF8EC] hover:bg-[#5A1708]"
            >
              <Heart className="h-5 w-5" />
              {wishlistCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E51B23] px-1 text-[10px] font-bold text-[#FFF8EC] tabular-nums">
                  {wishlistCount}
                </span>
              )}
            </Link>

            <Link
              to="/cart"
              aria-label={`Shopping cart (${summary.itemCount} items)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-full text-[#FFF8EC] hover:bg-[#5A1708]"
            >
              <ShoppingCart className="h-5 w-5" />
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#E51B23] px-1 text-[10px] font-bold text-[#FFF8EC] tabular-nums">
                {summary.itemCount}
              </span>
            </Link>
          </div>
        </div>

        {/* Mobile Search Bar */}
        <div className="border-t border-[#5A1708] px-4 py-2 md:hidden">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#F9E6C5]/70" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search for spices..."
              aria-label="Mobile spice search"
              className="h-9 w-full rounded-full border border-[#C58A43]/40 bg-[#5A1708]/75 pl-9 pr-3 text-sm text-[#FFF8EC] placeholder:text-[#F9E6C5]/70 focus:border-[#EFAF25] focus:outline-none"
            />
          </form>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#351006] p-4 text-[#FFF8EC]">
            <div className="flex items-center justify-between border-b border-[#5A1708] pb-3">
              <EverestLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-lg p-1.5 text-[#F9E6C5] hover:bg-[#5A1708]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex-1 space-y-5 overflow-y-auto text-sm">
              <div className="space-y-1">
                <Link to="/" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Home</Link>
                <Link to="/shop" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">All Products</Link>
                <Link to="/recipes" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Recipes</Link>
                <Link to="/about" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">About Us</Link>
                <Link to="/track-order" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Track Order</Link>
                <Link to="/contact" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Contact & Support</Link>
                <Link to="/wishlist" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Wishlist ({wishlistCount})</Link>
                <Link to="/cart" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">Cart ({summary.itemCount})</Link>
                {user ? (
                  <>
                    <Link to="/account" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">My Account</Link>
                    <Link to="/account/orders" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#5A1708]">My Orders</Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        signOut();
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left font-medium text-[#FF9B9E] hover:bg-[#5A1708]"
                    >
                      Sign Out
                    </button>
                  </>
                ) : (
                  <Link to="/login" className="block rounded-lg px-3 py-2 font-semibold text-[#EFAF25] hover:bg-[#5A1708]">Sign In / Register</Link>
                )}
              </div>

              {rootCategories.length > 0 && (
                <div>
                  <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[#EFAF25]">
                    Explore Range
                  </p>
                  <div className="mt-1.5 space-y-1">
                    {rootCategories.map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/category/${cat.slug}`}
                        className="block rounded-lg px-3 py-1.5 text-sm text-[#F9E6C5] hover:bg-[#5A1708]"
                      >
                        {cat.name}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Store Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Deep Spice Brown Footer */}
      <footer className="border-t border-[#5A1708] bg-[#351006] text-[#F9E6C5]">
        <div className="mx-auto grid max-w-[1360px] grid-cols-1 gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
          <div>
            <EverestLogo />
            <p className="mt-3 text-xs leading-relaxed text-[#F9E6C5]/85">
              {settings?.tagline || 'Bring home the rich taste of authentic Indian spices, pure powders, and regional masalas.'}
            </p>
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#C58A43]/40 bg-[#5A1708]/70 px-3 py-1.5 text-xs text-[#FFF8EC]">
              <PackageCheck className="h-4 w-4 text-[#EFAF25]" />
              <span>FEFO Freshness & Batch Tracked</span>
            </div>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-[#EFAF25]">Explore Range</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#F9E6C5]/85">
              <li><Link to="/shop" className="hover:text-[#EFAF25]">All Products</Link></li>
              {rootCategories.map((c) => (
                <li key={c.id}>
                  <Link to={`/category/${c.slug}`} className="hover:text-[#EFAF25]">{c.name}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-[#EFAF25]">Customer Care</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#F9E6C5]/85">
              <li><Link to="/account" className="hover:text-[#EFAF25]">My Account</Link></li>
              <li><Link to="/account/orders" className="hover:text-[#EFAF25]">Order History</Link></li>
              <li><Link to="/track-order" className="hover:text-[#EFAF25]">Track Order</Link></li>
              <li><Link to="/recipes" className="hover:text-[#EFAF25]">Recipe Inspiration</Link></li>
              <li><Link to="/return-policy" className="hover:text-[#EFAF25]">Return &amp; Refund Policy</Link></li>
              <li><Link to="/contact" className="hover:text-[#EFAF25]">Contact Support</Link></li>
              <li><Link to="/faq" className="hover:text-[#EFAF25]">FAQs</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-[#EFAF25]">Policies &amp; Info</h3>
            <ul className="mt-3 space-y-2 text-xs text-[#F9E6C5]/85">
              <li><Link to="/about" className="hover:text-[#EFAF25]">About Us</Link></li>
              <li><Link to="/return-policy" className="hover:text-[#EFAF25]">Return &amp; Refund Policy</Link></li>
              <li><Link to="/privacy-policy" className="hover:text-[#EFAF25]">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-[#EFAF25]">Terms &amp; Conditions</Link></li>
              <li><Link to="/shipping-policy" className="hover:text-[#EFAF25]">Shipping Policy</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[#5A1708] bg-[#240903] px-4 py-4 text-center text-[11px] text-[#F9E6C5]/75">
          <p>
            © {new Date().getFullYear()} {settings?.site_name || 'Everest Spices (Demo)'}. Demonstration &amp; educational reference implementation inspired by Everest Spices unless official trademark authorization is configured by the project owner.
          </p>
        </div>
      </footer>
    </div>
  );
}
