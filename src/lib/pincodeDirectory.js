const DEFAULT_HUB_LAT = 19.076;
const DEFAULT_HUB_LNG = 72.8777;

const REMOTE_OR_ISLAND_STATES = new Set([
  'andaman and nicobar islands',
  'lakshadweep',
  'ladakh',
  'arunachal pradesh',
  'manipur',
  'mizoram',
  'nagaland',
  'sikkim',
  'tripura',
  'meghalaya',
]);

const EXTENDED_HILL_NORTHEAST_STATES = new Set([
  'assam',
  'jammu and kashmir',
  'himachal pradesh',
]);

const REGIONAL_HUB_STATES = new Set([
  'maharashtra',
  'goa',
  'gujarat',
  'dadra and nagar haveli and daman and diu',
  'the dadra and nagar haveli and daman and diu',
]);

let cachedDirectory = null;
let directoryPromise = null;

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return null;
  }
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Calculates realistic Indian delivery day window from warehouse hub (Mumbai by default)
 * using Haversine distance, remote/island state SLA rules, or postal prefix fallback.
 */
export function calculateEstimatedDays({
  pincode = '',
  state = '',
  lat = null,
  lng = null,
  originLat = DEFAULT_HUB_LAT,
  originLng = DEFAULT_HUB_LNG,
} = {}) {
  const normState = String(state || '')
    .trim()
    .toLowerCase();

  const distanceKm =
    lat != null && lng != null
      ? haversineDistanceKm(originLat, originLng, Number(lat), Number(lng))
      : null;

  if (REMOTE_OR_ISLAND_STATES.has(normState)) {
    return { minDays: 6, maxDays: 8, distanceKm, tier: 'Remote & Island SLA' };
  }

  if (EXTENDED_HILL_NORTHEAST_STATES.has(normState)) {
    return { minDays: 5, maxDays: 7, distanceKm, tier: 'Hill & Northeast SLA' };
  }

  if (distanceKm != null) {
    if (distanceKm <= 55) {
      return { minDays: 1, maxDays: 2, distanceKm, tier: 'Local Metro Dispatch' };
    }
    if (distanceKm <= 350) {
      return { minDays: 2, maxDays: 3, distanceKm, tier: 'Regional Express' };
    }
    if (distanceKm <= 950) {
      return { minDays: 3, maxDays: 4, distanceKm, tier: 'Inter-City Express' };
    }
    if (distanceKm <= 1650) {
      return { minDays: 4, maxDays: 5, distanceKm, tier: 'National Surface / Air' };
    }
    return { minDays: 5, maxDays: 6, distanceKm, tier: 'Pan-India Long Haul' };
  }

  if (REGIONAL_HUB_STATES.has(normState)) {
    return { minDays: 2, maxDays: 3, distanceKm: null, tier: 'Regional Hub Zone' };
  }

  const cleanPin = String(pincode || '').trim();
  const firstDigit = cleanPin[0];
  if (cleanPin.startsWith('400') || cleanPin.startsWith('401')) {
    return { minDays: 1, maxDays: 2, distanceKm: null, tier: 'Mumbai Metro Zone' };
  }
  if (firstDigit === '4') {
    return { minDays: 2, maxDays: 3, distanceKm: null, tier: 'West Postal Zone' };
  }
  if (['3', '5', '6'].includes(firstDigit)) {
    return { minDays: 3, maxDays: 4, distanceKm: null, tier: 'West / South Postal Zone' };
  }
  if (['1', '2'].includes(firstDigit)) {
    return { minDays: 4, maxDays: 5, distanceKm: null, tier: 'North Postal Zone' };
  }
  if (cleanPin.startsWith('79')) {
    return { minDays: 6, maxDays: 8, distanceKm: null, tier: 'Northeast Postal Zone' };
  }
  if (['7', '8'].includes(firstDigit)) {
    return { minDays: 5, maxDays: 6, distanceKm: null, tier: 'East Postal Zone' };
  }

  return { minDays: 3, maxDays: 5, distanceKm: null, tier: 'Standard Pan-India' };
}

function titleCase(text) {
  return String(text || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function cleanLocationName(val) {
  const s = String(val || '').trim();
  return !s || s.toUpperCase() === 'NA' ? '' : s;
}

function normalizeDirectoryEntry(pincode, raw) {
  if (!raw) return null;
  const [rawCity, rawState, lat, lng, deliveryFlag] = raw;
  const city = cleanLocationName(rawCity);
  const state = cleanLocationName(rawState);
  const eta = calculateEstimatedDays({ pincode, state, lat, lng });
  return {
    pincode,
    city,
    state,
    lat: lat ?? null,
    lng: lng ?? null,
    distanceKm: eta.distanceKm,
    estimatedDaysMin: eta.minDays,
    estimatedDaysMax: eta.maxDays,
    estimatedDays: eta.maxDays,
    tier: eta.tier,
    isDeliveryOffice: Number(deliveryFlag) === 1,
    source: 'india_post_directory',
  };
}

export function setPincodeDirectoryForTests(mockMap) {
  cachedDirectory = mockMap;
  directoryPromise = mockMap ? Promise.resolve(mockMap) : null;
}

export async function loadIndiaPostDirectory() {
  if (cachedDirectory) return cachedDirectory;
  if (typeof fetch !== 'function') return null;

  if (!directoryPromise) {
    directoryPromise = fetch('/data/pincodes.json')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load pincodes directory (${res.status})`);
        return res.json();
      })
      .then((json) => {
        cachedDirectory = json || {};
        return cachedDirectory;
      })
      .catch(() => {
        directoryPromise = null;
        return null;
      });
  }

  return directoryPromise;
}

export async function lookupIndiaPostPincode(pincode) {
  const clean = String(pincode || '').trim();
  if (!/^\d{6}$/.test(clean)) return null;
  const dir = await loadIndiaPostDirectory();
  if (!dir) return null;
  return normalizeDirectoryEntry(clean, dir[clean]);
}

function parseCsvLine(line) {
  const values = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      values.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  values.push(cur.trim());
  return values;
}

function parseBooleanCell(raw, defaultValue = true) {
  if (raw == null || raw === '') return defaultValue;
  const v = String(raw).trim().toLowerCase();
  if (['false', '0', 'no', 'n', 'blocked', 'non delivery', 'non-delivery'].includes(v)) {
    return false;
  }
  if (['true', '1', 'yes', 'y', 'delivery', 'serviceable'].includes(v)) {
    return true;
  }
  return defaultValue;
}

/**
 * Parses either official India Post pincode.csv or simple Admin pincode CSVs
 * into deduplicated serviceable_pincodes rows with COD enabled on delivery offices
 * and calculated estimated_days.
 */
export function parsePincodeCsvText(csvText, { codEnabledByDefault = true } = {}) {
  const lines = String(csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return { rows: [], totalParsed: 0, deliveryCount: 0, nonDeliveryCount: 0 };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = {
    pincode: headers.indexOf('pincode'),
    city: headers.findIndex((h) => ['city', 'district'].includes(h)),
    state: headers.findIndex((h) => ['state', 'statename'].includes(h)),
    delivery: headers.indexOf('delivery'),
    serviceable: headers.indexOf('is_serviceable'),
    cod: headers.indexOf('is_cod_available'),
    estimatedDays: headers.indexOf('estimated_days'),
    lat: headers.indexOf('latitude'),
    lng: headers.indexOf('longitude'),
  };

  if (idx.pincode === -1) {
    throw new Error('CSV must include a "pincode" column.');
  }

  const map = new Map();
  let totalParsed = 0;

  for (let r = 1; r < lines.length; r += 1) {
    const cols = parseCsvLine(lines[r]);
    const pin = String(cols[idx.pincode] || '').trim();
    if (!/^\d{6}$/.test(pin)) continue;
    totalParsed += 1;

    const city = idx.city >= 0 ? titleCase(cols[idx.city]) : '';
    const state = idx.state >= 0 ? titleCase(cols[idx.state]) : '';
    const delivCell = idx.delivery >= 0 ? cols[idx.delivery] : '';
    const isDelivery =
      idx.serviceable >= 0
        ? parseBooleanCell(cols[idx.serviceable], true)
        : delivCell
        ? parseBooleanCell(delivCell, true)
        : true;
    const isCod =
      idx.cod >= 0
        ? parseBooleanCell(cols[idx.cod], codEnabledByDefault && isDelivery)
        : Boolean(codEnabledByDefault && isDelivery);

    const rawLat = idx.lat >= 0 ? Number(cols[idx.lat]) : NaN;
    const rawLng = idx.lng >= 0 ? Number(cols[idx.lng]) : NaN;
    const lat = Number.isFinite(rawLat) && rawLat >= 5 && rawLat <= 38 ? rawLat : null;
    const lng = Number.isFinite(rawLng) && rawLng >= 67 && rawLng <= 98 ? rawLng : null;

    const explicitDays =
      idx.estimatedDays >= 0 && cols[idx.estimatedDays] !== '' && Number.isFinite(Number(cols[idx.estimatedDays]))
        ? Math.max(1, Math.round(Number(cols[idx.estimatedDays])))
        : null;

    const existing = map.get(pin);
    if (!existing) {
      map.set(pin, {
        pincode: pin,
        city: city || null,
        state: state || null,
        lat,
        lng,
        is_serviceable: isDelivery,
        is_cod_available: isCod,
        explicitDays,
      });
    } else {
      if (isDelivery) existing.is_serviceable = true;
      if (isCod && existing.is_serviceable) existing.is_cod_available = true;
      if (!existing.city && city) existing.city = city;
      if (!existing.state && state) existing.state = state;
      if (existing.lat == null && lat != null) {
        existing.lat = lat;
        existing.lng = lng;
      }
      if (existing.explicitDays == null && explicitDays != null) {
        existing.explicitDays = explicitDays;
      }
    }
  }

  let deliveryCount = 0;
  let nonDeliveryCount = 0;
  const rows = [];

  for (const item of map.values()) {
    const eta = calculateEstimatedDays({
      pincode: item.pincode,
      state: item.state || '',
      lat: item.lat,
      lng: item.lng,
    });
    if (item.is_serviceable) deliveryCount += 1;
    else nonDeliveryCount += 1;

    rows.push({
      pincode: item.pincode,
      city: item.city,
      state: item.state,
      is_serviceable: item.is_serviceable,
      is_cod_available: item.is_serviceable ? item.is_cod_available : false,
      estimated_days: item.explicitDays ?? eta.maxDays,
    });
  }

  return { rows, totalParsed, deliveryCount, nonDeliveryCount };
}
