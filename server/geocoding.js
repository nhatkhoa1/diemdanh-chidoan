const HUE_VIEWBOX = '107.48,16.55,107.70,16.39';
const GOOGLE_HUE_BOUNDS = '16.39,107.48|16.55,107.70';
const HUE_BOUNDS = {
  minLat: 16.0,
  maxLat: 16.75,
  minLng: 107.0,
  maxLng: 108.25,
};
const CENTRAL_HUE_BOUNDS = {
  minLat: 16.39,
  maxLat: 16.55,
  minLng: 107.48,
  maxLng: 107.70,
};

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function extractHouseNumber(rawAddress) {
  const cleaned = String(rawAddress || '').trim();
  const match = cleaned.match(/^(?:số\s*nhà|số|sn)?\s*(\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)*)\s+(?!tháng\b)/i);
  return match ? match[1].toLowerCase() : null;
}

export function isInHue(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= HUE_BOUNDS.minLat &&
    lat <= HUE_BOUNDS.maxLat &&
    lng >= HUE_BOUNDS.minLng &&
    lng <= HUE_BOUNDS.maxLng
  );
}

export function isInCentralHue(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= CENTRAL_HUE_BOUNDS.minLat &&
    lat <= CENTRAL_HUE_BOUNDS.maxLat &&
    lng >= CENTRAL_HUE_BOUNDS.minLng &&
    lng <= CENTRAL_HUE_BOUNDS.maxLng
  );
}

function appendHueContext(query) {
  const norm = stripAccents(query);
  if (/\bhue\b/.test(norm)) return query;
  return `${query}, Thành phố Huế, Việt Nam`;
}

export function buildGeocodeQueries(rawAddress) {
  const cleaned = String(rawAddress || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^(?:địa\s*chỉ|dc)\s*[:\-]\s*/i, '')
    .replace(/^(?:số\s*nhà|sn|số)\s+(?=\d)/i, '')
    .replace(/\bđ\.\s*/gi, 'đường ');
  if (!cleaned) return [];

  const variants = [];
  const pushUnique = (q, isFallback = false) => {
    const val = q.replace(/\s*,\s*,+/g, ', ').replace(/^,\s*|,\s*$/g, '').trim();
    if (val.length < 3) return;
    if (!variants.some(item => stripAccents(item.q) === stripAccents(val))) {
      variants.push({ q: val, isFallback });
    }
  };

  pushUnique(appendHueContext(cleaned), false);

  const withoutPhuXuan = cleaned
    .replace(/,?\s*(?:phường|p\.?)\s*phú\s*xuân\b/gi, '')
    .trim();
  if (withoutPhuXuan && withoutPhuXuan !== cleaned) {
    pushUnique(appendHueContext(withoutPhuXuan), true);
  }

  const houseNumber = extractHouseNumber(cleaned);
  if (houseNumber) {
    const withoutHouseNum = cleaned
      .replace(/^\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)*\s+/, '')
      .trim();
    if (withoutHouseNum.length >= 3) {
      pushUnique(appendHueContext(withoutHouseNum), true);
      const withoutNumAndWard = withoutHouseNum
        .replace(/,?\s*(?:phường|p\.?)\s*phú\s*xuân\b/gi, '')
        .trim();
      if (withoutNumAndWard && withoutNumAndWard !== withoutHouseNum) {
        pushUnique(appendHueContext(withoutNumAndWard), true);
      }
    }
  }

  return variants.slice(0, 3);
}

function formatCandidateTitle(item) {
  const addr = item.address || {};
  const primary = item.name || [addr.house_number, addr.road].filter(Boolean).join(' ') || '';
  const area = addr.quarter || addr.neighbourhood || addr.suburb || addr.city_district || addr.town || addr.village || '';
  if (primary && area && !stripAccents(primary).includes(stripAccents(area))) {
    return `${primary} — ${area}`;
  }
  return primary || area || String(item.display_name || '').split(',').slice(0, 2).join(', ').trim();
}

function formatCandidateSubtitle(item) {
  const addr = item.address || {};
  const parts = [
    [addr.house_number, addr.road].filter(Boolean).join(' '),
    addr.quarter,
    addr.neighbourhood,
    addr.city_district,
    addr.suburb,
    addr.county,
    addr.municipality,
    addr.city || addr.town || addr.village,
    addr.state,
  ].filter(Boolean);
  const deduped = [];
  for (const p of parts) {
    if (!deduped.some(x => stripAccents(x) === stripAccents(p))) {
      deduped.push(p);
    }
  }
  return deduped.join(', ') || String(item.display_name || '');
}

export function normalizeAndRankCandidates(rawItems, rawAddress) {
  const houseNumber = extractHouseNumber(rawAddress);
  const normQuery = stripAccents(rawAddress);
  const mentionsOtherWard = /\b(thuan hoa|vy da|an cuu|phu hoi|phu nhuan|xuan phu|thuy xuan|thuy bieu|huong so|phuong duc)\b/.test(normQuery);

  const seen = new Set();
  const seenLabels = new Set();
  const scored = [];

  for (const item of rawItems || []) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const coordKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (seen.has(coordKey)) continue;
    seen.add(coordKey);

    const addr = item.address || {};
    const displayNorm = stripAccents(item.display_name || '');
    const candidateHouse = String(addr.house_number || '').trim().toLowerCase();
    const exactHouseNumber = Boolean(
      houseNumber &&
      (candidateHouse && (candidateHouse === houseNumber || candidateHouse.startsWith(`${houseNumber}/`))),
    );
    const centralHue = isInCentralHue(lat, lng);
    const inHueArea = isInHue(lat, lng);

    let score = 0;
    if (centralHue) score += 100;
    else if (inHueArea) score += 60;
    if (exactHouseNumber) score += 40;
    if (!mentionsOtherWard && displayNorm.includes('phu xuan')) score += 20;
    if (addr.road && normQuery.includes(stripAccents(addr.road))) score += 15;
    if (item.name && normQuery.includes(stripAccents(item.name))) score += 15;
    if (item.category === 'amenity' || item.category === 'building' || item.category === 'shop') score += 5;

    const title = formatCandidateTitle(item);
    const displayName = formatCandidateSubtitle(item);
    const labelKey = `${stripAccents(title)}|${stripAccents(displayName)}`;

    scored.push({
      score,
      labelKey,
      lat,
      lng,
      title,
      displayName,
      rawDisplayName: String(item.display_name || '').slice(0, 500),
      exactHouseNumber,
      inHue: inHueArea,
      type: item.type || item.category || '',
      source: 'osm',
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const deduped = [];
  for (const row of scored) {
    if (seenLabels.has(row.labelKey)) continue;
    seenLabels.add(row.labelKey);
    const { score: _score, labelKey: _labelKey, ...rest } = row;
    deduped.push(rest);
    if (deduped.length >= 6) break;
  }
  return deduped;
}

export function isGoogleGeocodingEnabled() {
  return Boolean(String(process.env.GOOGLE_MAPS_API_KEY || '').trim());
}

function getGoogleComponent(components, types) {
  if (!Array.isArray(components)) return '';
  for (const type of types) {
    const found = components.find(c => Array.isArray(c.types) && c.types.includes(type));
    if (found?.long_name) return String(found.long_name).trim();
  }
  return '';
}

function cleanFormattedAddress(address) {
  return String(address || '')
    .trim()
    .replace(/,\s*(?:Việt Nam|Vietnam)\s*$/i, '')
    .trim();
}

export function normalizeGoogleResults(rawResults, rawAddress) {
  const houseNumber = extractHouseNumber(rawAddress);
  const normQuery = stripAccents(rawAddress);
  const mentionsOtherWard = /\b(thuan hoa|vy da|an cuu|phu hoi|phu nhuan|xuan phu|thuy xuan|thuy bieu|huong so|phuong duc)\b/.test(normQuery);

  const seen = new Set();
  const scored = [];

  for (const item of rawResults || []) {
    const lat = Number(item.geometry?.location?.lat);
    const lng = Number(item.geometry?.location?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const coordKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
    if (seen.has(coordKey)) continue;
    seen.add(coordKey);

    const comps = item.address_components || [];
    const streetNumber = getGoogleComponent(comps, ['street_number']);
    const route = getGoogleComponent(comps, ['route']);
    const area = getGoogleComponent(comps, [
      'neighborhood',
      'sublocality_level_1',
      'sublocality',
      'administrative_area_level_3',
      'administrative_area_level_2',
    ]);
    const formatted = cleanFormattedAddress(item.formatted_address);
    const displayNorm = stripAccents(formatted);
    const locationType = String(item.geometry?.location_type || '');
    const candidateHouse = streetNumber.toLowerCase();
    const exactHouseNumber = Boolean(
      houseNumber &&
      (
        (candidateHouse && (candidateHouse === houseNumber || candidateHouse.startsWith(`${houseNumber}/`))) ||
        (locationType === 'ROOFTOP' && displayNorm.includes(stripAccents(houseNumber)))
      ),
    );
    const centralHue = isInCentralHue(lat, lng);
    const inHueArea = isInHue(lat, lng);

    const primary = [streetNumber, route].filter(Boolean).join(' ')
      || formatted.split(',')[0]?.trim()
      || '';
    const title = primary && area && !stripAccents(primary).includes(stripAccents(area))
      ? `${primary} — ${area}`
      : primary || area || formatted;

    let score = 0;
    if (centralHue) score += 100;
    else if (inHueArea) score += 60;
    if (exactHouseNumber) score += 40;
    if (locationType === 'ROOFTOP') score += 12;
    else if (locationType === 'RANGE_INTERPOLATED') score += 6;
    if (!mentionsOtherWard && displayNorm.includes('phu xuan')) score += 20;
    if (route && normQuery.includes(stripAccents(route))) score += 15;
    if (item.types?.includes('street_address') || item.types?.includes('premise')) score += 6;

    scored.push({
      score,
      lat,
      lng,
      title,
      displayName: formatted,
      rawDisplayName: String(item.formatted_address || '').slice(0, 500),
      exactHouseNumber,
      inHue: inHueArea,
      type: (item.types && item.types[0]) || '',
      locationType,
      source: 'google',
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map(({ score: _score, ...rest }) => rest);
}

export function pickGoogleReverseAddress(rawResults) {
  if (!Array.isArray(rawResults) || rawResults.length === 0) return null;
  const preferredTypes = [
    'street_address',
    'premise',
    'subpremise',
    'establishment',
    'point_of_interest',
    'route',
    'neighborhood',
    'sublocality',
  ];
  const nonPlus = rawResults.filter(item => {
    const types = Array.isArray(item.types) ? item.types : [];
    const addr = String(item.formatted_address || '');
    return !types.includes('plus_code') && !/^[A-Z0-9]{4}\+[A-Z0-9]{2,}/.test(addr);
  });
  const pool = nonPlus.length > 0 ? nonPlus : rawResults;
  for (const type of preferredTypes) {
    const hit = pool.find(item => Array.isArray(item.types) && item.types.includes(type) && item.formatted_address);
    if (hit) {
      return cleanFormattedAddress(hit.formatted_address).slice(0, 500);
    }
  }
  const first = pool.find(item => item.formatted_address);
  return first ? cleanFormattedAddress(first.formatted_address).slice(0, 500) : null;
}

async function fetchGoogleGeocode(params) {
  const apiKey = String(process.env.GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) return { ok: false, status: 'NO_KEY' };
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.search = new URLSearchParams({
    ...params,
    language: 'vi',
    key: apiKey,
  }).toString();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) {
      console.warn(`Google Geocoding HTTP ${r.status}`);
      return { ok: false, status: `HTTP_${r.status}` };
    }
    const data = await r.json().catch(() => null);
    if (!data || !data.status) return { ok: false, status: 'INVALID_RESPONSE' };
    if (data.status === 'OK') {
      return { ok: true, status: 'OK', results: Array.isArray(data.results) ? data.results : [] };
    }
    if (data.status === 'ZERO_RESULTS') {
      return { ok: true, status: 'ZERO_RESULTS', results: [] };
    }
    const safeMsg = String(data.error_message || '').replaceAll(apiKey, '[REDACTED]').slice(0, 200);
    console.warn(`Google Geocoding status=${data.status}${safeMsg ? `: ${safeMsg}` : ''}`);
    return { ok: false, status: data.status };
  } catch (err) {
    console.warn('Google Geocoding network error:', err?.name || 'Error');
    return { ok: false, status: 'NETWORK_ERROR' };
  }
}

async function fetchNominatimSearch(q) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    limit: '6',
    countrycodes: 'vn',
    'accept-language': 'vi',
    addressdetails: '1',
    viewbox: HUE_VIEWBOX,
    bounded: '0',
    q,
  }).toString();
  const r = await fetch(url, {
    headers: { 'User-Agent': 'DiemDanhDoanPhuXuan/1.0 (admin address lookup)' },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) return [];
  const arr = await r.json().catch(() => []);
  return Array.isArray(arr) ? arr : [];
}

export async function searchAddressCandidates(rawAddress) {
  const query = String(rawAddress || '').trim();
  const hasHouseNumber = Boolean(extractHouseNumber(query));
  const queries = buildGeocodeQueries(query);
  if (queries.length === 0) {
    return { query, hasHouseNumber, fallbackUsed: false, source: 'osm', results: [] };
  }

  let providerNote = '';

  if (isGoogleGeocodingEnabled()) {
    const primaryQuery = queries[0].q;
    const googleRes = await fetchGoogleGeocode({
      address: primaryQuery,
      region: 'vn',
      components: 'country:VN',
      bounds: GOOGLE_HUE_BOUNDS,
    });
    if (googleRes.ok && googleRes.results.length > 0) {
      const results = normalizeGoogleResults(googleRes.results, query);
      if (results.length > 0) {
        return {
          query,
          hasHouseNumber,
          fallbackUsed: hasHouseNumber && !results.some(r => r.exactHouseNumber),
          source: 'google',
          results,
        };
      }
    } else if (googleRes.ok && googleRes.status === 'ZERO_RESULTS' && queries[1]) {
      const retryRes = await fetchGoogleGeocode({
        address: queries[1].q,
        region: 'vn',
        components: 'country:VN',
        bounds: GOOGLE_HUE_BOUNDS,
      });
      if (retryRes.ok && retryRes.results.length > 0) {
        const results = normalizeGoogleResults(retryRes.results, query);
        if (results.length > 0) {
          return {
            query,
            hasHouseNumber,
            fallbackUsed: true,
            source: 'google',
            results,
          };
        }
      }
      providerNote = 'Google Maps chưa có kết quả khớp, đã tìm dự phòng bằng OpenStreetMap.';
    } else if (!googleRes.ok) {
      providerNote = 'Google Geocoding API chưa sẵn sàng (kiểm tra API key / Billing / hạn mức) — tạm dùng OpenStreetMap.';
    }
  }

  const collected = [];
  let fallbackUsed = false;

  for (let i = 0; i < queries.length; i += 1) {
    const entry = queries[i];
    const items = await fetchNominatimSearch(entry.q);
    if (items.length > 0) {
      collected.push(...items);
      if (entry.isFallback) fallbackUsed = true;
      const ranked = normalizeAndRankCandidates(collected, query);
      // Stop early once we have an exact house-number match or good primary results
      if (!hasHouseNumber && !entry.isFallback && ranked.length > 0) break;
      if (hasHouseNumber && ranked.some(r => r.exactHouseNumber)) break;
    }
  }

  const results = normalizeAndRankCandidates(collected, query);
  return {
    query,
    hasHouseNumber,
    fallbackUsed: fallbackUsed || (hasHouseNumber && results.length > 0 && !results.some(r => r.exactHouseNumber)),
    source: 'osm',
    ...(providerNote ? { providerNote } : {}),
    results,
  };
}

const ALLOWED_SHORT_MAP_HOSTS = new Set(['maps.app.goo.gl', 'goo.gl']);
const ALLOWED_GOOGLE_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'google.com',
  'www.google.com',
  'maps.google.com',
  'www.google.com.vn',
  'maps.google.com.vn',
]);

export function isShortMapUrl(rawInput) {
  const text = String(rawInput || '').trim();
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return host === 'maps.app.goo.gl' || (host === 'goo.gl' && url.pathname.startsWith('/maps'));
  } catch {
    return false;
  }
}

export function extractGoogleMapsPlaceLabel(rawInput) {
  const text = String(rawInput || '').trim();
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    if (!ALLOWED_GOOGLE_MAP_HOSTS.has(host)) return '';
    const match = url.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (!match) return '';
    const decoded = decodeURIComponent(match[1].replace(/\+/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!decoded) return '';
    // Skip raw coordinate labels like "16.4689, 107.5647" or "16°28'08.3\"N 107°33'53.0\"E"
    if (/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(decoded)) return '';
    if (/\d+°\d+'/.test(decoded)) return '';
    return cleanFormattedAddress(decoded).slice(0, 500);
  } catch {
    return '';
  }
}

export async function resolveShortMapUrl(rawInput, fetchImpl = fetch) {
  const initial = String(rawInput || '').trim();
  if (!isShortMapUrl(initial)) return null;

  let current = initial;
  for (let hop = 0; hop < 4; hop += 1) {
    let parsed;
    try {
      parsed = new URL(current);
    } catch {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    if (hop === 0 ? !ALLOWED_SHORT_MAP_HOSTS.has(host) : !ALLOWED_GOOGLE_MAP_HOSTS.has(host)) {
      return null;
    }
    if (host === 'goo.gl' && !parsed.pathname.startsWith('/maps')) return null;

    const response = await fetchImpl(parsed.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': 'DiemDanhDoanPhuXuan/1.0' },
      signal: AbortSignal.timeout(5000),
    });
    const loc = response.headers?.get?.('location') || '';
    try {
      await response.body?.cancel?.();
    } catch {
      // ignore stream cancel errors
    }
    if (!loc) return null;

    let nextUrl;
    try {
      nextUrl = new URL(loc, parsed);
    } catch {
      return null;
    }
    const nextHost = nextUrl.hostname.toLowerCase();
    if (
      nextUrl.protocol !== 'https:' ||
      nextUrl.username ||
      nextUrl.password ||
      !ALLOWED_GOOGLE_MAP_HOSTS.has(nextHost)
    ) {
      return null;
    }
    if (nextHost === 'goo.gl' && !nextUrl.pathname.startsWith('/maps')) return null;

    const nextStr = nextUrl.toString();
    const coords = parseMapLocationInput(nextStr);
    if (coords) {
      return {
        url: nextStr,
        coords,
        placeLabel: extractGoogleMapsPlaceLabel(nextStr),
      };
    }
    current = nextStr;
  }
  return null;
}

export function parseMapLocationInput(rawInput) {
  const text = String(rawInput || '').trim();
  if (!text) return null;

  const toValidPair = (latStr, lngStr) => {
    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
  };

  // Direct coordinates: "16.4724, 107.5886" or "16.4724 107.5886"
  const plain = text.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (plain) return toValidPair(plain[1], plain[2]);

  // Google Maps exact pin format: !3dLAT!4dLNG
  const pinMatch = text.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (pinMatch) return toValidPair(pinMatch[1], pinMatch[2]);

  // Google Maps URL query parameter: ?q=LAT,LNG or ?ll=LAT,LNG or &query=LAT,LNG
  try {
    const url = new URL(text);
    for (const param of ['q', 'll', 'query', 'destination', 'center']) {
      const val = url.searchParams.get(param);
      if (!val) continue;
      const m = val.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
      if (m) return toValidPair(m[1], m[2]);
    }
  } catch {
    // not a full URL, try viewport match below
  }

  // Google Maps viewport format: @LAT,LNG
  const atMatch = text.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) return toValidPair(atMatch[1], atMatch[2]);

  return null;
}

export async function reverseGeocode(lat, lng) {
  if (isGoogleGeocodingEnabled()) {
    const googleRes = await fetchGoogleGeocode({ latlng: `${lat},${lng}` });
    if (googleRes.ok && googleRes.results.length > 0) {
      const displayName = pickGoogleReverseAddress(googleRes.results);
      if (displayName) return { displayName, source: 'google' };
    }
  }

  const url = new URL('https://nominatim.openstreetmap.org/reverse');
  url.search = new URLSearchParams({
    format: 'jsonv2',
    lat: String(lat),
    lon: String(lng),
    zoom: '18',
    'accept-language': 'vi',
    addressdetails: '1',
  }).toString();
  const response = await fetch(url, {
    headers: { 'User-Agent': 'DiemDanhDoanPhuXuan/1.0 (address lookup)' },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error(`Dịch vụ tra địa chỉ trả về HTTP ${response.status}`);
  const result = await response.json();
  if (!result?.address) return null;
  const address = result.address;
  const road = [address.house_number, address.road].filter(Boolean).join(' ');
  const displayName = [...new Set([
    road,
    address.quarter || address.neighbourhood,
    address.city_district || address.suburb,
    address.county || address.municipality,
    address.city || address.town || address.village,
    address.state,
  ].filter(Boolean))].join(', ') || result.display_name;
  return displayName ? { displayName: String(displayName).slice(0, 500), source: 'osm' } : null;
}
