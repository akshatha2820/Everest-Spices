import { afterEach, describe, expect, it } from 'vitest';
import {
  calculateEstimatedDays,
  lookupIndiaPostPincode,
  parsePincodeCsvText,
  setPincodeDirectoryForTests,
} from '../pincodeDirectory';

describe('pincodeDirectory & ETA day calculations', () => {
  afterEach(() => {
    setPincodeDirectoryForTests(null);
  });

  it('calculates distance-tiered delivery windows from Mumbai hub and remote state SLAs', () => {
    const mumbai = calculateEstimatedDays({
      pincode: '400001',
      state: 'Maharashtra',
      lat: 18.94,
      lng: 72.84,
    });
    expect(mumbai.minDays).toBe(1);
    expect(mumbai.maxDays).toBe(2);

    const bengaluru = calculateEstimatedDays({
      pincode: '560001',
      state: 'Karnataka',
      lat: 12.98,
      lng: 77.6,
    });
    expect(bengaluru.minDays).toBe(3);
    expect(bengaluru.maxDays).toBe(4);

    const andaman = calculateEstimatedDays({
      pincode: '744101',
      state: 'Andaman And Nicobar Islands',
      lat: 11.67,
      lng: 92.74,
    });
    expect(andaman.minDays).toBe(6);
    expect(andaman.maxDays).toBe(8);
  });

  it('parses official India Post pincode.csv format, deduplicates pincodes, and sets COD', () => {
    const sampleCsv = [
      'circlename,regionname,divisionname,officename,pincode,officetype,delivery,district,statename,latitude,longitude',
      '"Telangana Circle","Hyderabad Region","Adilabad","Old Town B.O",504296,BO,"Non Delivery","KUMURAM BHEEM ASIFABAD",TELANGANA,19.34,79.47',
      '"Telangana Circle","Hyderabad Region","Adilabad","Bareguda B.O",504296,BO,Delivery,"KUMURAM BHEEM ASIFABAD",TELANGANA,19.33,79.48',
      '"Telangana Circle","Hyderabad Region","Hanamkonda","Narmetta B.O",506175,BO,"Non Delivery",JANGOAN,TELANGANA,17.93,79.15',
    ].join('\n');

    const res = parsePincodeCsvText(sampleCsv);
    expect(res.totalParsed).toBe(3);
    expect(res.rows).toHaveLength(2);

    const mixedPin = res.rows.find((r) => r.pincode === '504296');
    expect(mixedPin).toMatchObject({
      pincode: '504296',
      city: 'Kumuram Bheem Asifabad',
      state: 'Telangana',
      is_serviceable: true,
      is_cod_available: true,
    });
    expect(mixedPin.estimated_days).toBeGreaterThanOrEqual(3);

    const nonDeliveryPin = res.rows.find((r) => r.pincode === '506175');
    expect(nonDeliveryPin).toMatchObject({
      pincode: '506175',
      is_serviceable: false,
      is_cod_available: false,
    });
  });

  it('looks up a pincode from the cached India Post directory', async () => {
    setPincodeDirectoryForTests({
      '560001': ['Bengaluru Urban', 'Karnataka', 12.98, 77.6, 1],
      '506999': ['Jangoan', 'Telangana', 17.9, 79.1, 0],
    });

    const blr = await lookupIndiaPostPincode('560001');
    expect(blr).toMatchObject({
      pincode: '560001',
      city: 'Bengaluru Urban',
      state: 'Karnataka',
      isDeliveryOffice: true,
      estimatedDaysMin: 3,
      estimatedDaysMax: 4,
    });

    const nonDeliv = await lookupIndiaPostPincode('506999');
    expect(nonDeliv.isDeliveryOffice).toBe(false);
    expect(await lookupIndiaPostPincode('123')).toBeNull();
  });
});
