import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGeocodeQueries,
  extractGoogleMapsPlaceLabel,
  extractHouseNumber,
  isShortMapUrl,
  normalizeAndRankCandidates,
  normalizeGoogleResults,
  parseMapLocationInput,
  pickGoogleReverseAddress,
  resolveShortMapUrl,
} from './geocoding.js';

test('extractHouseNumber parses Vietnamese house numbers cleanly', () => {
  assert.equal(extractHouseNumber('25 Lê Lợi, Huế'), '25');
  assert.equal(extractHouseNumber('Số 12/4 Đặng Thái Thân'), '12/4');
  assert.equal(extractHouseNumber('Chợ Đông Ba, Huế'), null);
});

test('buildGeocodeQueries appends Hue context and falls back without ward/house number', () => {
  const queries = buildGeocodeQueries('12 Đặng Thái Thân, Phường Phú Xuân');
  assert.equal(queries[0].isFallback, false);
  assert.match(queries[0].q, /Thành phố Huế/);
  assert.ok(queries.some(item => item.isFallback && !/Phú Xuân/i.test(item.q)));
  assert.ok(queries.some(item => item.isFallback && !/^12\b/.test(item.q)));
});

test('normalizeAndRankCandidates prioritizes Hue and exact house number over other cities', () => {
  const raw = [
    {
      lat: '21.0285',
      lon: '105.8542',
      display_name: '25 Lê Lợi, Hoàn Kiếm, Hà Nội, Việt Nam',
      address: { house_number: '25', road: 'Lê Lợi', city: 'Hà Nội' },
    },
    {
      lat: '16.4724',
      lon: '107.5755',
      display_name: 'Đặng Thái Thân, Phường Phú Xuân, Thành phố Huế, Việt Nam',
      address: { road: 'Đặng Thái Thân', suburb: 'Phường Phú Xuân', state: 'Thành phố Huế' },
    },
    {
      lat: '16.4665',
      lon: '107.5891',
      name: 'Café Gem',
      display_name: 'Café Gem, 25, Lê Lợi, Thành phố Huế, Việt Nam',
      address: { house_number: '25', road: 'Lê Lợi', state: 'Thành phố Huế' },
    },
  ];
  const ranked = normalizeAndRankCandidates(raw, '25 Lê Lợi, Huế');
  assert.equal(ranked[0].inHue, true);
  assert.equal(ranked[0].exactHouseNumber, true);
  assert.equal(ranked[0].lat, 16.4665);
  assert.equal(ranked[2].inHue, false);
});

test('parseMapLocationInput parses raw coordinates and Google Maps URLs safely', () => {
  assert.deepEqual(parseMapLocationInput('16.47244, 107.58864'), { lat: 16.47244, lng: 107.58864 });
  assert.deepEqual(parseMapLocationInput('16.47244 107.58864'), { lat: 16.47244, lng: 107.58864 });
  assert.deepEqual(
    parseMapLocationInput('https://www.google.com/maps?q=16.47244,107.58864'),
    { lat: 16.47244, lng: 107.58864 },
  );
  assert.deepEqual(
    parseMapLocationInput('https://www.google.com/maps/place/Test/@16.47000,107.58000,17z/data=!3d16.47244!4d107.58864'),
    { lat: 16.47244, lng: 107.58864 },
  );
  assert.deepEqual(
    parseMapLocationInput('https://www.google.com/maps/@16.47244,107.58864,17z'),
    { lat: 16.47244, lng: 107.58864 },
  );
  assert.equal(parseMapLocationInput('999, 107.58864'), null);
  assert.equal(parseMapLocationInput('not a coordinate'), null);
  assert.equal(isShortMapUrl('https://maps.app.goo.gl/abc123'), true);
  assert.equal(isShortMapUrl('https://goo.gl/maps/abc123'), true);
  assert.equal(isShortMapUrl('https://www.google.com/maps?q=16.47,107.58'), false);
});

test('normalizeAndRankCandidates keeps Hue ward (county) and TDP (city_district) in subtitle', () => {
  const ranked = normalizeAndRankCandidates([
    {
      lat: '16.4819282',
      lon: '107.5833612',
      name: 'Bạch Đằng',
      display_name: 'Bạch Đằng, Tổ dân phố An Mỹ, Phường Phú Xuân, Thành phố Huế, 54000, Việt Nam',
      address: {
        road: 'Bạch Đằng',
        city_district: 'Tổ dân phố An Mỹ',
        county: 'Phường Phú Xuân',
        state: 'Thành phố Huế',
      },
    },
  ], 'Bạch Đằng');
  assert.equal(ranked[0].displayName, 'Bạch Đằng, Tổ dân phố An Mỹ, Phường Phú Xuân, Thành phố Huế');
});

test('normalizeAndRankCandidates deduplicates road segments with identical title and address', () => {
  const ranked = normalizeAndRankCandidates([
    {
      lat: '16.46597',
      lon: '107.56654',
      name: 'Lê Duẩn',
      display_name: 'Lê Duẩn, Tổ dân phố Phú Thạnh, Phường Phú Xuân, Thành phố Huế, Việt Nam',
      address: { road: 'Lê Duẩn', city_district: 'Tổ dân phố Phú Thạnh', county: 'Phường Phú Xuân', state: 'Thành phố Huế' },
    },
    {
      lat: '16.46620',
      lon: '107.56680',
      name: 'Lê Duẩn',
      display_name: 'Lê Duẩn, Tổ dân phố Phú Thạnh, Phường Phú Xuân, Thành phố Huế, Việt Nam',
      address: { road: 'Lê Duẩn', city_district: 'Tổ dân phố Phú Thạnh', county: 'Phường Phú Xuân', state: 'Thành phố Huế' },
    },
  ], '434 Lê Duẩn');
  assert.equal(ranked.length, 1);
});

test('normalizeGoogleResults prioritizes Hue and ROOFTOP exact house matches', () => {
  const ranked = normalizeGoogleResults([
    {
      formatted_address: '25 Lê Lợi, Hoàn Kiếm, Hà Nội, Việt Nam',
      types: ['street_address'],
      geometry: { location: { lat: 21.0285, lng: 105.8542 }, location_type: 'ROOFTOP' },
      address_components: [
        { long_name: '25', types: ['street_number'] },
        { long_name: 'Lê Lợi', types: ['route'] },
      ],
    },
    {
      formatted_address: '25 Lê Lợi, Vĩnh Ninh, Huế, Thành phố Huế, Việt Nam',
      types: ['street_address'],
      geometry: { location: { lat: 16.4665, lng: 107.5891 }, location_type: 'ROOFTOP' },
      address_components: [
        { long_name: '25', types: ['street_number'] },
        { long_name: 'Lê Lợi', types: ['route'] },
        { long_name: 'Vĩnh Ninh', types: ['neighborhood'] },
      ],
    },
    {
      formatted_address: 'Lê Lợi, Phú Hội, Huế, Thành phố Huế, Việt Nam',
      types: ['route'],
      geometry: { location: { lat: 16.4650, lng: 107.5920 }, location_type: 'GEOMETRIC_CENTER' },
      address_components: [
        { long_name: 'Lê Lợi', types: ['route'] },
        { long_name: 'Phú Hội', types: ['sublocality_level_1'] },
      ],
    },
  ], '25 Lê Lợi, Huế');

  assert.equal(ranked[0].source, 'google');
  assert.equal(ranked[0].exactHouseNumber, true);
  assert.equal(ranked[0].inHue, true);
  assert.equal(ranked[0].displayName, '25 Lê Lợi, Vĩnh Ninh, Huế, Thành phố Huế');
  assert.equal(ranked[1].exactHouseNumber, false);
  assert.equal(ranked[2].inHue, false);
});

test('pickGoogleReverseAddress skips plus_code and prefers street_address', () => {
  const picked = pickGoogleReverseAddress([
    { types: ['plus_code'], formatted_address: 'FHFQ+X8 Huế, Việt Nam' },
    { types: ['route'], formatted_address: 'Bạch Đằng, Phú Xuân, Thành phố Huế, Việt Nam' },
    { types: ['street_address'], formatted_address: '12 Bạch Đằng, Phú Xuân, Thành phố Huế, Việt Nam' },
  ]);
  assert.equal(picked, '12 Bạch Đằng, Phú Xuân, Thành phố Huế');
});

test('extractGoogleMapsPlaceLabel extracts readable Vietnamese address and skips raw coords', () => {
  const url = 'https://www.google.com/maps/place/348+L%C3%AA+Du%E1%BA%A9n,+Ph%C3%BA+Xu%C3%A2n,+Hu%E1%BA%BF,+Vi%E1%BB%87t+Nam/@16.4689777,107.5621431,781m/data=!3d16.4689726!4d107.564718';
  assert.equal(extractGoogleMapsPlaceLabel(url), '348 Lê Duẩn, Phú Xuân, Huế');
  assert.equal(extractGoogleMapsPlaceLabel('https://www.google.com/maps/place/16.4689,107.5647/@16.4689,107.5647'), '');
});

test('resolveShortMapUrl resolves Google Maps redirect and rejects untrusted hosts', async () => {
  const fakeFetch = async () => ({
    headers: new Map([
      ['location', 'https://www.google.com/maps/place/348+L%C3%AA+Du%E1%BA%A9n,+Ph%C3%BA+Xu%C3%A2n,+Hu%E1%BA%BF,+Vi%E1%BB%87t+Nam/@16.4689777,107.5621431,781m/data=!3d16.4689726!4d107.564718'],
    ]),
    body: { cancel: async () => {} },
  });
  const ok = await resolveShortMapUrl('https://maps.app.goo.gl/7ZTwPTq3kGDPYiu4A', fakeFetch);
  assert.deepEqual(ok.coords, { lat: 16.4689726, lng: 107.564718 });
  assert.equal(ok.placeLabel, '348 Lê Duẩn, Phú Xuân, Huế');

  const evilFetch = async () => ({
    headers: new Map([['location', 'https://evil.example/maps/@16.46,107.56']]),
    body: { cancel: async () => {} },
  });
  assert.equal(await resolveShortMapUrl('https://maps.app.goo.gl/evil', evilFetch), null);
  assert.equal(await resolveShortMapUrl('http://maps.app.goo.gl/insecure', fakeFetch), null);
  assert.equal(await resolveShortMapUrl('https://127.0.0.1/ssrf', fakeFetch), null);
});
