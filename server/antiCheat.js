import crypto from 'crypto';
import { VN_NOW } from './time.js';

export const DEVICE_COOKIE_NAME = 'dd_device_id';
const DEVICE_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

export function isValidDeviceToken(value) {
  return typeof value === 'string' && DEVICE_TOKEN_RE.test(value);
}

export function generateDeviceToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function extractDeviceTokens(req) {
  const cookies = parseCookies(req.headers?.cookie);
  const candidates = [
    cookies[DEVICE_COOKIE_NAME],
    req.get?.('X-Device-Id') ?? req.headers?.['x-device-id'],
    req.body?.deviceId,
  ];
  const unique = [];
  for (const raw of candidates) {
    const val = typeof raw === 'string' ? raw.trim() : '';
    if (isValidDeviceToken(val) && !unique.includes(val)) {
      unique.push(val);
    }
  }
  return unique;
}

export function setDeviceCookie(res, req, token) {
  if (!isValidDeviceToken(token)) return;
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const isSecure = Boolean(req.secure || proto === 'https');
  const attrs = [
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=31536000',
  ];
  if (isSecure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function hashDeviceToken(secret, activityId, token) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${activityId}:dev:${token}`)
    .digest('hex');
}

export function hashActivityIp(secret, activityId, clientIp) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${activityId}:ip:${clientIp}`)
    .digest('hex');
}

export function formatProxyAttendanceMessage({
  sourceBranchName,
  targetBranchName,
  reason = 'trung_thiet_bi',
}) {
  if (reason === 'trung_ip') {
    return `Chi đoàn ${sourceBranchName} điểm danh dùm Chi đoàn ${targetBranchName}. Địa chỉ mạng này đã được Chi đoàn ${sourceBranchName} dùng để điểm danh trong hoạt động này. Nếu đang dùng Wi-Fi chung, vui lòng liên hệ Ban Chấp hành.`;
  }
  return `Chi đoàn ${sourceBranchName} điểm danh dùm Chi đoàn ${targetBranchName}. Thiết bị này đã được Chi đoàn ${sourceBranchName} điểm danh trong hoạt động này nên không được phép điểm danh hộ.`;
}

export async function findDeviceLockConflict(conn, activityId, deviceHashes, targetBranchId = null) {
  if (!Array.isArray(deviceHashes) || deviceHashes.length === 0) return null;
  const placeholders = deviceHashes.map(() => '?').join(',');
  const [rows] = await conn.execute(
    `SELECT l.chi_doan_id AS chiDoanId, c.ten AS chiDoanTen
     FROM diem_danh_thiet_bi_lock l
     JOIN chi_doan c ON c.id = l.chi_doan_id
     WHERE l.hoat_dong_id = ? AND l.device_hash IN (${placeholders})
     LIMIT 1`,
    [activityId, ...deviceHashes],
  );
  const hit = rows[0];
  if (!hit) return null;
  if (targetBranchId != null && Number(hit.chiDoanId) === Number(targetBranchId)) return null;
  return { chiDoanId: Number(hit.chiDoanId), ten: hit.chiDoanTen, reason: 'trung_thiet_bi' };
}

export async function findIpLockConflict(conn, activityId, ipHash, targetBranchId = null) {
  if (!ipHash) return null;
  const [rows] = await conn.execute(
    `SELECT l.chi_doan_id AS chiDoanId, c.ten AS chiDoanTen
     FROM diem_danh_ip_lock l
     JOIN chi_doan c ON c.id = l.chi_doan_id
     WHERE l.hoat_dong_id = ? AND l.ip_hash = ?
     LIMIT 1`,
    [activityId, ipHash],
  );
  const hit = rows[0];
  if (!hit) return null;
  if (targetBranchId != null && Number(hit.chiDoanId) === Number(targetBranchId)) return null;
  return { chiDoanId: Number(hit.chiDoanId), ten: hit.chiDoanTen, reason: 'trung_ip' };
}

export async function recordCheatAlert(db, { activityId, sourceBranchId, targetBranchId, reason }) {
  if (
    !Number.isInteger(activityId) || activityId <= 0 ||
    !Number.isInteger(sourceBranchId) || sourceBranchId <= 0 ||
    !Number.isInteger(targetBranchId) || targetBranchId <= 0 ||
    sourceBranchId === targetBranchId ||
    !['trung_thiet_bi', 'trung_ip'].includes(reason)
  ) {
    return;
  }
  await db.execute(
    `INSERT INTO diem_danh_canh_bao
       (hoat_dong_id, chi_doan_nguon_id, chi_doan_dich_id, loai, so_lan, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ${VN_NOW}, ${VN_NOW})
     ON DUPLICATE KEY UPDATE
       so_lan = so_lan + 1,
       updated_at = ${VN_NOW}`,
    [activityId, sourceBranchId, targetBranchId, reason],
  );
}
