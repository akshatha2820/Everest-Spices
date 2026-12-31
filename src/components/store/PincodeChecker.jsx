import { useCallback, useEffect, useState } from 'react';
import { Banknote, CalendarClock, CheckCircle2, MapPin, Truck, XCircle } from 'lucide-react';
import { checkPincodeDelivery, computeDeliveryEstimate } from '../../features/store/storeService';
import { formatINR } from '../../lib/formatters';
import { validatePincode } from '../../lib/validators';
import { Button } from '../ui/Button';

const STORAGE_KEY = 'everest_checked_pincode';

export function PincodeChecker({ orderSubtotal = null, compact = false }) {
  const [pincode, setPincode] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || '';
      return /^\d{6}$/.test(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [rawResult, setRawResult] = useState(null);

  const runCheck = useCallback(async (pinValue) => {
    const clean = String(pinValue || '').trim();
    if (!validatePincode(clean)) {
      setError('Enter a valid 6-digit Indian pincode.');
      setRawResult(null);
      return;
    }

    setError('');
    setChecking(true);
    try {
      const res = await checkPincodeDelivery(clean);
      setRawResult({ pincode: clean, ...res });
      try {
        localStorage.setItem(STORAGE_KEY, clean);
      } catch {
        // Ignore storage errors
      }
    } catch (err) {
      setError(err?.message || 'Unable to check pincode right now.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (validatePincode(pincode)) {
      runCheck(pincode);
    }
    // Check saved pincode once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const estimate = rawResult
    ? computeDeliveryEstimate({
        pincodeRecord: rawResult.pincodeRecord,
        activeRules: rawResult.activeRules,
        orderSubtotal,
      })
    : null;

  const handleSubmit = (e) => {
    e.preventDefault();
    runCheck(pincode);
  };

  return (
    <div
      className={`rounded-xl border border-border bg-surface1 ${
        compact ? 'p-3.5' : 'p-4'
      } space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-textPrimary">
          <MapPin className="h-3.5 w-3.5 text-accent" /> Delivery &amp; COD Availability
        </p>
        <span className="text-[11px] text-textMuted">All-India Pincode Check</span>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={pincode}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            setPincode(digits);
            if (error) setError('');
          }}
          placeholder="Enter 6-digit pincode (e.g. 560001)"
          aria-label="Enter 6-digit delivery pincode"
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-surface2 px-3 font-mono text-sm text-textPrimary placeholder:font-sans placeholder:text-xs placeholder:text-textMuted focus:border-accent focus:outline-none"
        />
        <Button type="submit" size="sm" variant="secondary" loading={checking}>
          Check
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}

      {estimate && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            estimate.serviceable
              ? 'border-success/35 bg-success/10'
              : 'border-danger/35 bg-danger/10'
          }`}
        >
          {estimate.serviceable ? (
            <div className="space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-success">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Delivery available to {rawResult.pincode}
                  {estimate.city || estimate.state
                    ? ` (${[estimate.city, estimate.state].filter(Boolean).join(', ')})`
                    : ''}
                </span>
              </p>

              <div className="space-y-1 pl-5 text-textSecondary">
                {estimate.estimatedDateLabel && (
                  <p className="flex items-center gap-1.5 text-textPrimary">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span>
                      Expected by <strong>{estimate.estimatedDateLabel}</strong> ({estimate.daysLabel}
                      {estimate.distanceKm != null ? ` · ~${estimate.distanceKm} km from Mumbai hub` : ''})
                    </span>
                  </p>
                )}

                <p className="flex items-center gap-1.5">
                  <Truck className="h-3.5 w-3.5 shrink-0 text-info" />
                  <span>
                    Shipping:{' '}
                    <strong className="text-textPrimary">
                      {estimate.chargeAmount > 0 ? `${formatINR(estimate.chargeAmount)} (Free over ₹499)` : 'FREE Delivery'}
                    </strong>
                  </span>
                </p>

                <p className="flex items-center gap-1.5">
                  <Banknote className="h-3.5 w-3.5 shrink-0 text-success" />
                  <span>
                    Cash on Delivery (COD):{' '}
                    <strong className={estimate.codAvailable ? 'text-success' : 'text-danger'}>
                      {estimate.codAvailable ? 'Available' : 'Not Available for this pincode'}
                    </strong>
                  </span>
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-danger">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {estimate.notFoundInDirectory
                    ? `Pincode ${rawResult.pincode} was not found in our Indian delivery directory.`
                    : `Delivery is currently unavailable for pincode ${rawResult.pincode}${
                        estimate.city || estimate.state
                          ? ` (${[estimate.city, estimate.state].filter(Boolean).join(', ')})`
                          : ''
                      }.`}
                </p>
                <p className="mt-0.5 text-textSecondary">
                  Try another nearby delivery pincode or contact support for bulk/regional dispatch.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
