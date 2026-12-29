import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEVICE_COOKIE_NAME,
  extractDeviceTokens,
  findDeviceLockConflict,
  findIpLockConflict,
  formatProxyAttendanceMessage,
  generateDeviceToken,
  hashActivityIp,
  hashDeviceToken,
  isValidDeviceToken,
  parseCookies,
} from './antiCheat.js';

test('device token generation and validation work reliably', () => {
  const token = generateDeviceToken();
  assert.equal(isValidDeviceToken(token), true);
  assert.equal(isValidDeviceToken('short'), false);
  assert.equal(isValidDeviceToken('invalid spaces!'.repeat(5)), false);
});

test('parseCookies and extractDeviceTokens deduplicate cookie, header, and body tokens', () => {
  const tokA = generateDeviceToken();
  const tokB = generateDeviceToken();
  const parsed = parseCookies(`foo=bar; ${DEVICE_COOKIE_NAME}=${encodeURIComponent(tokA)}`);
  assert.equal(parsed[DEVICE_COOKIE_NAME], tokA);

  const tokens = extractDeviceTokens({
    headers: {
      cookie: `${DEVICE_COOKIE_NAME}=${tokA}`,
      'x-device-id': tokA,
    },
    body: { deviceId: tokB },
  });
  assert.deepEqual(tokens, [tokA, tokB]);
});

test('hashes are deterministic and scoped per activity and namespace', () => {
  const tok = generateDeviceToken();
  const h1 = hashDeviceToken('secret', 10, tok);
  const h2 = hashDeviceToken('secret', 11, tok);
  const ip1 = hashActivityIp('secret', 10, '203.0.113.1');
  const ip2 = hashActivityIp('secret', 10, tok);
  assert.equal(h1.length, 64);
  assert.notEqual(h1, h2);
  assert.notEqual(h1, ip2);
  assert.equal(ip1.length, 64);
});

test('formatProxyAttendanceMessage explicitly names source and target branches', () => {
  const devMsg = formatProxyAttendanceMessage({
    sourceBranchName: 'Phường 1',
    targetBranchName: 'Phường 2',
    reason: 'trung_thiet_bi',
  });
  assert.match(devMsg, /Chi đoàn Phường 1 điểm danh dùm Chi đoàn Phường 2/);
  assert.match(devMsg, /Thiết bị này/);

  const ipMsg = formatProxyAttendanceMessage({
    sourceBranchName: 'Phường 1',
    targetBranchName: 'Phường 2',
    reason: 'trung_ip',
  });
  assert.match(ipMsg, /Chi đoàn Phường 1/);
  assert.match(ipMsg, /vẫn đã được ghi nhận/);
  assert.match(ipMsg, /Wi-Fi\/hotspot 4G/);
});

test('lock conflict helpers ignore same branch and report different branch', async () => {
  const db = {
    async execute() {
      return [[{ chiDoanId: 5, chiDoanTen: 'Khu vực 1' }]];
    },
  };
  assert.equal(await findDeviceLockConflict(db, 1, ['abc'], 5), null);
  assert.deepEqual(await findDeviceLockConflict(db, 1, ['abc'], 6), {
    chiDoanId: 5,
    ten: 'Khu vực 1',
    reason: 'trung_thiet_bi',
  });
  assert.equal(await findIpLockConflict(db, 1, 'xyz', 5), null);
  assert.deepEqual(await findIpLockConflict(db, 1, 'xyz', 6), {
    chiDoanId: 5,
    ten: 'Khu vực 1',
    reason: 'trung_ip',
  });
});
