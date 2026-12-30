import { describe, expect, it } from 'vitest';
import {
  formatDeliveryAddress,
  formatShipmentStatus,
  generateTrackingCode,
  resolveCodEligibility,
} from '../delivery';

describe('delivery utility helpers', () => {
  it('formats shipment enum statuses cleanly for badges and timelines', () => {
    expect(formatShipmentStatus('out_for_delivery')).toBe('out for delivery');
    expect(formatShipmentStatus('failed_attempt')).toBe('failed attempt');
    expect(formatShipmentStatus('')).toBe('pending');
  });

  it('formats structured delivery address snapshots', () => {
    expect(
      formatDeliveryAddress({
        address_line1: '24 MG Road',
        address_line2: 'Near Metro',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      })
    ).toBe('24 MG Road, Near Metro, Bengaluru, Karnataka, 560001');
    expect(formatDeliveryAddress(null)).toBe('—');
    expect(formatDeliveryAddress({})).toBe('—');
  });

  it('generates prefixed uppercase TRENZO tracking codes', () => {
    const code = generateTrackingCode();
    expect(code).toMatch(/^TRZ-SHP-[0-9]{8,}$/);
  });

  it('resolves COD eligibility correctly for storewide toggles, blocked pincodes, and unlisted pincodes', () => {
    expect(
      resolveCodEligibility({ codEnabled: false, pincodeRecord: { is_serviceable: true, is_cod_available: true } })
    ).toMatchObject({ allowed: false });

    expect(
      resolveCodEligibility({
        codEnabled: true,
        pincodeRecord: { pincode: '400001', is_serviceable: false, is_cod_available: true },
      })
    ).toMatchObject({ allowed: false });

    expect(
      resolveCodEligibility({
        codEnabled: true,
        pincodeRecord: { pincode: '400099', is_serviceable: true, is_cod_available: false },
      })
    ).toMatchObject({ allowed: false });

    expect(
      resolveCodEligibility({
        codEnabled: true,
        pincodeRecord: null,
        pincode: '411001',
        serverPricing: { cod_allowed: false },
      })
    ).toMatchObject({ allowed: true, blockedByLegacyRpc: true });

    expect(
      resolveCodEligibility({
        codEnabled: true,
        pincodeRecord: { pincode: '400001', is_serviceable: true, is_cod_available: true },
      })
    ).toMatchObject({ allowed: true, blockedByLegacyRpc: false });
  });
});
