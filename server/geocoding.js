const HUE_VIEWBOX = '107.48,16.55,107.70,16.39';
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
      candidateHouse &&
      (candidateHouse === houseNumber || candidateHouse.startsWith(`${houseNumber}/`)),
    );
    const centralHue = isInCentralHue(lat, lng);
    const inHueArea = isInHue(lat, lng);

    let score = 0;
    if (centralHue) score += 50;
    else if (inHueArea) score += 25;
    if (exactHouseNumber) score += 40;
    if (!mentionsOtherWard && displayNorm.includes('phu xuan')) score += 20;
    if (addr.road && normQuery.includes(stripAccents(addr.road))) score += 15;
    if (item.name && normQuery.includes(stripAccents(item.name))) score += 15;
    if (item.category === 'amenity' || item.category === 'building' || item.category === 'shop') score += 5;

    scored.push({
      score,
      lat,
      lng,
      title: formatCandidateTitle(item),
      displayName: formatCandidateSubtitle(item),
      rawDisplayName: String(item.display_name || '').slice(0, 500),
      exactHouseNumber,
      inHue: inHueArea,
      type: item.type || item.category || '',
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6).map(({ score: _score, ...rest }) => rest);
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
    return { query, hasHouseNumber, fallbackUsed: false, results: [] };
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
    results,
  };
}

export function isShortMapUrl(rawInput) {
  const text = String(rawInput || '').trim();
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    return host === 'maps.app.goo.gl' || (host === 'goo.gl' && url.pathname.startsWith('/maps'));
  } catch {
    return false;
  }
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
  return displayName ? { displayName: String(displayName).slice(0, 500) } : null;
}
