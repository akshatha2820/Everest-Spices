export function HeroSpiceFallback() {
  return (
    <div className="relative h-full w-full overflow-hidden select-none">
      {/* Studio spice photo shifted right so left side remains open for headline */}
      <img
        src="/assets/spices/hero-spices.jpg?v=3"
        alt="Authentic Indian Spices and Masalas"
        className="h-full w-full object-cover object-right"
      />
      {/* Soft warm vignette keeping kitchen bokeh visible on the left while ensuring crisp text contrast */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(90deg, rgba(34,9,3,0.72) 0%, rgba(52,15,5,0.48) 34%, rgba(52,15,5,0.08) 58%, rgba(28,7,2,0.12) 100%)',
        }}
      />
    </div>
  );
}
