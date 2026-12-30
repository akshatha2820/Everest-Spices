import { describe, expect, it } from 'vitest';
import { getVariantAvailableStock, getVariantEarliestValidBatch } from '../../features/store/storeService';

describe('Batch-wise FEFO & Expiry Stock Enforcement', () => {
  const refNow = new Date('2026-12-30T10:00:00Z');

  it('excludes expired and quarantined batches from sellable stock', () => {
    const variant = {
      id: 'var-1',
      inventory_batches: [
        {
          id: 'b-exp',
          batch_number: 'BAT-EXP',
          expiry_date: '2026-12-25',
          quantity_on_hand: 50,
          reserved_quantity: 0,
          status: 'active',
        },
        {
          id: 'b-quar',
          batch_number: 'BAT-QUAR',
          expiry_date: '2027-06-01',
          quantity_on_hand: 30,
          reserved_quantity: 0,
          status: 'quarantined',
        },
        {
          id: 'b-ok-1',
          batch_number: 'BAT-FEB',
          expiry_date: '2027-02-15',
          quantity_on_hand: 20,
          reserved_quantity: 5,
          status: 'active',
        },
        {
          id: 'b-ok-2',
          batch_number: 'BAT-AUG',
          expiry_date: '2027-08-10',
          quantity_on_hand: 40,
          reserved_quantity: 0,
          status: 'active',
        },
      ],
    };

    expect(getVariantAvailableStock(variant, refNow)).toBe(55);
    const fefo = getVariantEarliestValidBatch(variant, refNow);
    expect(fefo?.batch_number).toBe('BAT-FEB');
  });

  it('returns 0 sellable stock when all batches are expired', () => {
    const variant = {
      id: 'var-2',
      inventory_batches: [
        {
          id: 'b-only-exp',
          batch_number: 'BAT-OLD',
          expiry_date: '2026-12-30',
          quantity_on_hand: 25,
          reserved_quantity: 0,
          status: 'active',
        },
      ],
    };

    expect(getVariantAvailableStock(variant, refNow)).toBe(0);
    expect(getVariantEarliestValidBatch(variant, refNow)).toBeNull();
  });
});
