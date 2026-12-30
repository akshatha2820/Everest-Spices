import { Minus, Plus } from 'lucide-react';

/**
 * Shared accessible, high-contrast quantity stepper used across Product Detail and Cart.
 */
export function QuantitySelector({
  value = 1,
  min = 1,
  max = 50,
  disabled = false,
  onChange,
  size = 'md',
}) {
  const heightClass = size === 'sm' ? 'h-9' : 'h-11';
  const btnPad = size === 'sm' ? 'px-2.5' : 'px-3';

  return (
    <div
      className={`inline-flex ${heightClass} items-center rounded-[10px] border border-borderStrong bg-surface1 text-textPrimary shadow-sm`}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        disabled={disabled || value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className={`flex h-full items-center justify-center ${btnPad} text-textSecondary transition-colors hover:text-accent disabled:cursor-not-allowed disabled:opacity-35`}
      >
        <Minus className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </button>
      <span
        data-testid="quantity-value"
        className={`${size === 'sm' ? 'w-8 text-xs' : 'w-10 text-sm'} select-none text-center font-bold text-textPrimary tabular-nums`}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        disabled={disabled || value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className={`flex h-full items-center justify-center ${btnPad} text-textSecondary transition-colors hover:text-accent disabled:cursor-not-allowed disabled:opacity-35`}
      >
        <Plus className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
      </button>
    </div>
  );
}
