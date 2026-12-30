import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGeocodeQueries,
  extractHouseNumber,
  isShortMapUrl,
  normalizeAndRankCandidates,
  parseMapLocationInput,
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
