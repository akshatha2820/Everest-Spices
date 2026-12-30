export function EverestLogo({ compact = false, subtitle = '', lightText = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="inline-flex items-center justify-center rounded-md border-[1.5px] border-[#FFF8EC]/85 bg-[#E51B23] px-3 py-1 shadow-md">
        <span className="font-display text-lg font-extrabold tracking-[0.06em] text-[#FFF8EC] sm:text-xl">
          EVEREST
        </span>
      </div>
      {!compact && subtitle && (
        <span
          className={`hidden text-[10px] font-semibold uppercase tracking-[0.14em] sm:inline-block ${
            lightText ? 'text-[#EFAF25]' : 'text-accent'
          }`}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
}
