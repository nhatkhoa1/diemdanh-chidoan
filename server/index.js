import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';
import createAdminRouter from './admin.js';
import { reverseGeocode } from './geocoding.js';
import { computeLeaderboard } from './ranking.js';
import { isDataBlock } from './blocks.js';
import {
  fmt,
  isClosedExpr,
  isNotClosedExpr,
  isOpenExpr,
  ms,
  phaExpr,
  VN_NOW,
} from './time.js';
import {
  deletePhoto,
  ensureStorageReady,
  savePhotoBuffer,
  sendStoredPhoto,
} from './storage.js';
import { createDbRateLimiter } from './rateLimit.js';
import {
  extractDeviceTokens,
  findDeviceLockConflict,
  findIpLockConflict,
  formatProxyAttendanceMessage,
  generateDeviceToken,
  hashActivityIp,
  hashDeviceToken,
  recordCheatAlert,
  setDeviceCookie,
} from './antiCheat.js';

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error('Thiếu JWT_SECRET trong biến môi trường');
  return process.env.JWT_SECRET;
};

await ensureStorageReady();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
});

const loi = (res, status, msg) => res.status(status).json({ loi: msg });
const loginLimiter = createDbRateLimiter({ db, loi, scope: 'login', windowSec: 60, maxFails: 10 });
const pwLimiter = createDbRateLimiter({ db, loi, scope: 'pw', windowSec: 60, maxFails: 10 });
const getPublicBlock = (req, res) => {
  const khoi = String(req.query.khoi ?? req.body?.khoi ?? 'dan_cu');
  if (!isDataBlock(khoi)) {
    loi(res, 400, 'Khối dữ liệu không hợp lệ');
    return null;
  }
  return khoi;
};

const auth = async (req, res, next) => {
  let payload;
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new Error('Missing token');
    payload = jwt.verify(header.slice(7), getJwtSecret());
  } catch {
    return loi(res, 401, 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
  }
  const tk = await taiKhoan(payload.id);
  if (!tk || tk.chi_doan_id != null) {
    return loi(res, 401, 'Tài khoản này không còn quyền đăng nhập');
  }
  req.user = payload;
  next();
};

const taiKhoan = async id => (await db.execute('SELECT * FROM tai_khoan WHERE id=?', [id]))[0][0];

const met = (a, b, c, d) => {
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
};

app.post('/api/login', async (req, res) => {
  if (!(await loginLimiter.check(req, res))) return;
  const ten = String(req.body?.ten ?? '').trim();
  const matKhau = String(req.body?.matKhau ?? '');
  if (!ten || !matKhau) return loi(res, 400, 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu');
  const [[tk]] = await db.execute('SELECT * FROM tai_khoan WHERE ten_dang_nhap=?', [ten]);
  if (
    !tk ||
    tk.chi_doan_id != null ||
    !(await bcrypt.compare(matKhau, tk.mat_khau_hash))
  ) {
    await loginLimiter.fail(req);
    return loi(res, 401, 'Sai tên đăng nhập hoặc mật khẩu');
  }
  await loginLimiter.reset(req);
  const token = jwt.sign({ id: tk.id }, getJwtSecret(), { expiresIn: '8h' });
  res.json({ token });
});

function verifyAttendanceTicket(ticket, activityId) {
  try {
    const payload = jwt.verify(ticket, getJwtSecret());
    return payload.purpose === 'public-attendance' && Number(payload.activityId) === activityId;
  } catch {
    return false;
  }
}

app.get('/api/tra-cuu/chi-doan', async (req, res) => {
  const khoi = getPublicBlock(req, res);
  if (!khoi) return;
  const query = String(req.query.q ?? '').trim().slice(0, 100);
  if (query.length < 2) return res.json([]);
  const [rows] = await db.execute(
    'SELECT id, ten FROM chi_doan WHERE khoi=? AND ten LIKE ? ORDER BY ten ASC, id ASC LIMIT 20',
    [khoi, `%${query}%`],
  );
  res.json(rows);
});

app.get('/api/tra-cuu/chi-doan/:id', async (req, res) => {
  const khoi = getPublicBlock(req, res);
  if (!khoi) return;
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã chi đoàn không hợp lệ');
  const [[branch]] = await db.execute('SELECT id, ten FROM chi_doan WHERE id=? AND khoi=?', [id, khoi]);
  if (!branch) return loi(res, 404, 'Không tìm thấy chi đoàn');
  const loai = ['chung', 'rieng', 'dac_thu'].includes(req.query.loai) ? req.query.loai : 'chung';
  const board = await computeLeaderboard(db, loai, fmt, ms, null, null, khoi);
  const row = board.rows.find(r => r.chiDoanId === branch.id);
  if (!row) return loi(res, 404, 'Chưa có dữ liệu xếp hạng cho chi đoàn');
  res.json({
    chiDoan: branch,
    loai: board.loai,
    tongDiem: row.tongDiem,
    hang: row.hang,
    soCoMat: row.soCoMat,
    soVang: row.soVang,
    soChoDuyet: row.soChoDuyet,
    activities: board.activities.map(({ id: activityId, ten, gioMo, gioDong, pha }) => ({
      id: activityId,
      ten,
      gioMo,
      gioDong,
      pha,
      cell: row.cells[activityId] || { status: 'khong_yc', label: '–', diem: 0 },
    })),
  });
});

app.get('/api/tra-cuu/chi-doan/:id/dang-ky-bu', async (req, res) => {
  const khoi = getPublicBlock(req, res);
  if (!khoi) return;
  const branchId = Number(req.params.id);
  if (!Number.isInteger(branchId) || branchId <= 0) return loi(res, 400, 'Mã chi đoàn không hợp lệ');
  const [[branch]] = await db.execute('SELECT id FROM chi_doan WHERE id=? AND khoi=?', [branchId, khoi]);
  if (!branch) return loi(res, 404, 'Không tìm thấy chi đoàn');
  const [[registration]] = await db.execute(
    `SELECT q.trang_thai AS trangThai, q.hoat_dong_id AS hoatDongId,
            h.ten AS hoatDongTen, ${fmt('q.created_at')} AS createdAt
     FROM dang_ky_bu_chi_doan q
     LEFT JOIN hoat_dong h ON h.id=q.hoat_dong_id AND h.khoi=?
     WHERE q.chi_doan_id=?`,
    [khoi, branchId],
  );
  res.json(registration || { trangThai: 'chua_dang_ky', hoatDongId: null, hoatDongTen: null });
});

app.post('/api/tra-cuu/chi-doan/:id/dang-ky-bu', async (req, res) => {
  const khoi = getPublicBlock(req, res);
  if (!khoi) return;
  const branchId = Number(req.params.id);
  if (!Number.isInteger(branchId) || branchId <= 0) return loi(res, 400, 'Mã chi đoàn không hợp lệ');
  if (req.body?.confirmed !== true) return loi(res, 400, 'Vui lòng xác nhận đăng ký cho đúng chi đoàn');

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[branch]] = await conn.execute(
      'SELECT id FROM chi_doan WHERE id=? AND khoi=? FOR UPDATE',
      [branchId, khoi],
    );
    if (!branch) {
      await conn.rollback();
      return loi(res, 404, 'Không tìm thấy chi đoàn');
    }

    const [[existing]] = await conn.execute(
      `SELECT trang_thai AS trangThai
       FROM dang_ky_bu_chi_doan
       WHERE chi_doan_id=?
       FOR UPDATE`,
      [branchId],
    );
    if (existing && existing.trangThai !== 'hoan_tat') {
      await conn.rollback();
      return loi(res, 409, 'Chi đoàn đang có một lượt đăng ký bù chưa hoàn tất');
    }

    if (existing) {
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='cho_xep_lich', hoat_dong_id=NULL,
             created_at=${VN_NOW}, completed_at=NULL, updated_at=${VN_NOW}
         WHERE chi_doan_id=?`,
        [branchId],
      );
    } else {
      await conn.execute(
        `INSERT INTO dang_ky_bu_chi_doan (chi_doan_id, trang_thai, created_at, updated_at)
         VALUES (?, 'cho_xep_lich', ${VN_NOW}, ${VN_NOW})`,
        [branchId],
      );
    }

    await conn.commit();
    res.status(existing ? 200 : 201).json({ trangThai: 'cho_xep_lich' });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

app.get('/api/diem-danh/cong-khai/:id', async (req, res) => {
  const id = Number(req.params.id);
  const ticket = String(req.query.ticket ?? '');
  if (!Number.isInteger(id) || id <= 0 || !verifyAttendanceTicket(ticket, id)) {
    return loi(res, 403, 'Mã QR không hợp lệ hoặc đã hết hạn');
  }
  const [[activity]] = await db.execute(
    `SELECT h.id, h.ten, h.loai, h.khoi, h.dia_chi AS diaChi, h.lat, h.lng,
            h.ban_kinh AS banKinh, h.diem_co_mat AS diemCoMat, h.diem_vang AS diemVang,
            ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
            ${ms('h.gio_mo')} AS gioMoMs, ${ms('h.gio_dong')} AS gioDongMs,
            ${phaExpr('h.gio_mo', 'h.gio_dong')} AS pha,
            ${ms(VN_NOW)} AS serverNow
     FROM hoat_dong h
     WHERE h.id=?`,
    [id],
  );
  if (!activity) return loi(res, 404, 'Không tìm thấy hoạt động');
  if (activity.lat == null || activity.lng == null) {
    return loi(res, 409, 'Hoạt động chưa được ghim địa điểm GPS. Vui lòng liên hệ Ban Chấp hành.');
  }
  const [branches] = await db.execute(
    `SELECT c.id, c.ten, c.si_so AS siSo
     FROM hoat_dong_chi_doan x
    JOIN hoat_dong h ON h.id=x.hoat_dong_id
     JOIN chi_doan c ON c.id=x.chi_doan_id AND c.khoi=h.khoi
     WHERE x.hoat_dong_id=?
     ORDER BY c.ten ASC`,
    [id],
  );
  const secret = getJwtSecret();
  const deviceTokens = extractDeviceTokens(req);
  const primaryDeviceToken = deviceTokens[0] || generateDeviceToken();
  setDeviceCookie(res, req, primaryDeviceToken);
  const deviceHashes = deviceTokens.map(token => hashDeviceToken(secret, id, token));
  let lockedBranch = await findDeviceLockConflict(db, id, deviceHashes);
  if (!lockedBranch) {
    const clientIp = req.ip || req.socket?.remoteAddress;
    if (clientIp) {
      lockedBranch = await findIpLockConflict(db, id, hashActivityIp(secret, id, clientIp));
    }
  }
  res.json({
    ...activity,
    gioMoMs: Number(activity.gioMoMs),
    gioDongMs: Number(activity.gioDongMs),
    serverNow: Number(activity.serverNow),
    deviceToken: primaryDeviceToken,
    lockedBranch,
    branches,
  });
});

app.post('/api/diem-danh/cong-khai/:id/canh-bao', async (req, res) => {
  const activityId = Number(req.params.id);
  const targetBranchId = Number(req.body?.chiDoanId);
  const ticket = String(req.body?.ticket ?? '');
  if (!Number.isInteger(activityId) || activityId <= 0 || !verifyAttendanceTicket(ticket, activityId)) {
    return loi(res, 403, 'Mã QR không hợp lệ hoặc đã hết hạn');
  }
  if (!Number.isInteger(targetBranchId) || targetBranchId <= 0) {
    return loi(res, 400, 'Mã chi đoàn không hợp lệ');
  }
  const [[target]] = await db.execute(
    `SELECT c.id, c.ten
     FROM hoat_dong_chi_doan x
     JOIN hoat_dong h ON h.id=x.hoat_dong_id
     JOIN chi_doan c ON c.id=x.chi_doan_id AND c.khoi=h.khoi
     WHERE x.hoat_dong_id=? AND c.id=?`,
    [activityId, targetBranchId],
  );
  if (!target) return loi(res, 404, 'Chi đoàn không thuộc hoạt động này');

  const secret = getJwtSecret();
  const deviceTokens = extractDeviceTokens(req);
  const deviceHashes = deviceTokens.map(token => hashDeviceToken(secret, activityId, token));
  let conflict = await findDeviceLockConflict(db, activityId, deviceHashes, targetBranchId);
  if (!conflict) {
    const clientIp = req.ip || req.socket?.remoteAddress;
    if (clientIp) {
      conflict = await findIpLockConflict(
        db,
        activityId,
        hashActivityIp(secret, activityId, clientIp),
        targetBranchId,
      );
    }
  }
  if (!conflict) return res.json({ blocked: false });

  await recordCheatAlert(db, {
    activityId,
    sourceBranchId: conflict.chiDoanId,
    targetBranchId,
    reason: conflict.reason,
  });
  return res.json({
    blocked: true,
    reason: conflict.reason,
    sourceBranch: { id: conflict.chiDoanId, ten: conflict.ten },
    targetBranch: { id: target.id, ten: target.ten },
    loi: formatProxyAttendanceMessage({
      sourceBranchName: conflict.ten,
      targetBranchName: target.ten,
      reason: conflict.reason,
    }),
  });
});

async function sendReverseGeocode(res, latValue, lngValue) {
  const lat = Number(latValue);
  const lng = Number(lngValue);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    return loi(res, 400, 'Tọa độ GPS không hợp lệ');
  }
  const found = await reverseGeocode(lat, lng);
  if (!found) return loi(res, 404, 'Chưa tìm được địa chỉ cho vị trí này');
  res.json(found);
}

app.post('/api/diem-danh/:id/vi-tri', auth, async (req, res) => {
  const activityId = Number(req.params.id);
  if (!Number.isInteger(activityId) || activityId <= 0) {
    return loi(res, 400, 'Mã hoạt động không hợp lệ');
  }
  const [[activity]] = await db.execute('SELECT id FROM hoat_dong WHERE id=?', [activityId]);
  if (!activity) return loi(res, 404, 'Không tìm thấy hoạt động');
  await sendReverseGeocode(res, req.body?.lat, req.body?.lng);
});

app.post('/api/diem-danh/cong-khai/:id/vi-tri', async (req, res) => {
  const activityId = Number(req.params.id);
  const ticket = String(req.body?.ticket ?? '');
  if (!Number.isInteger(activityId) || activityId <= 0 || !verifyAttendanceTicket(ticket, activityId)) {
    return loi(res, 403, 'Mã QR không hợp lệ hoặc đã hết hạn');
  }
  await sendReverseGeocode(res, req.body?.lat, req.body?.lng);
});

app.post('/api/doi-mat-khau', auth, async (req, res) => {
  if (!(await pwLimiter.check(req, res))) return;
  const cu = String(req.body?.cu ?? '');
  const moi = String(req.body?.moi ?? '');
  const tk = await taiKhoan(req.user.id);
  if (!tk) return loi(res, 401, 'Tài khoản không còn tồn tại');
  if (!(await bcrypt.compare(cu, tk.mat_khau_hash))) {
    await pwLimiter.fail(req);
    return loi(res, 400, 'Mật khẩu hiện tại không đúng');
  }
  if (moi.length < 8 || moi === cu) {
    return loi(res, 400, 'Mật khẩu mới cần ít nhất 8 ký tự và khác mật khẩu cũ');
  }
  await db.execute(
    'UPDATE tai_khoan SET mat_khau_hash=?, doi_mk=0 WHERE id=?',
    [await bcrypt.hash(moi, 10), tk.id],
  );
  await pwLimiter.reset(req);
  res.json({ ok: true });
});

app.post('/api/toi', auth, async (req, res) => {
  const tk = await taiKhoan(req.user.id);
  if (!tk) return loi(res, 401, 'Tài khoản không còn tồn tại');
  if (tk.doi_mk) return res.json({ doiMk: true, tenDangNhap: tk.ten_dang_nhap });
  if (!tk.chi_doan_id) return res.json({ admin: true, tenDangNhap: tk.ten_dang_nhap });

  const [[cd]] = await db.execute(
    'SELECT id, ten, bi_thu, si_so FROM chi_doan WHERE id=?',
    [tk.chi_doan_id],
  );
  if (!cd) return loi(res, 404, 'Không tìm thấy thông tin chi đoàn');

  const [[clock]] = await db.execute(
    `SELECT ${ms(VN_NOW)} AS nowMs, ${fmt(VN_NOW)} AS nowText`,
  );

  const [rows] = await db.execute(
    `SELECT
       h.id, h.ten, h.loai, h.khoi, h.dia_chi AS diaChi, h.lat, h.lng, h.ban_kinh AS banKinh,
       h.diem_co_mat AS diemCoMat, h.diem_vang AS diemVang,
       ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
       ${ms('h.gio_mo')} AS gioMoMs, ${ms('h.gio_dong')} AS gioDongMs,
       ${phaExpr('h.gio_mo', 'h.gio_dong')} AS pha,
       d.id AS diemDanhId,
       ${fmt('d.thoi_gian')} AS daGui,
       ${ms('d.thoi_gian')} AS daGuiMs,
       d.trang_thai AS trangThai,
       d.so_co_mat AS soCoMat,
       d.khoang_cach AS khoangCach,
       d.do_chinh_xac AS doChinhXac,
       d.lat AS checkInLat,
       d.lng AS checkInLng,
       (d.anh IS NOT NULL AND d.anh <> '') AS coAnh,
       EXISTS (
         SELECT 1 FROM admin_diem_danh_thay adt
         WHERE adt.hoat_dong_id=h.id AND adt.chi_doan_id=x.chi_doan_id
       ) AS adminAttendance
     FROM hoat_dong_chi_doan x
     JOIN hoat_dong h ON h.id = x.hoat_dong_id
     LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
     WHERE x.chi_doan_id = ?
     ORDER BY h.gio_dong DESC, h.id DESC`,
    [tk.chi_doan_id],
  );

  const mapped = rows.map(r => {
    const adminAttendance = Boolean(r.adminAttendance);
    let tinhTrang = adminAttendance ? 'admin_ghi_nhan' : 'chua_gui';
    if (!adminAttendance && r.trangThai) tinhTrang = r.trangThai;
    else if (!adminAttendance && r.pha === 'sap_mo') tinhTrang = 'sap_mo';
    else if (!adminAttendance && r.pha === 'da_dong') tinhTrang = 'vang';
    return {
      ...r,
      trangThai: adminAttendance ? 'admin_ghi_nhan' : r.trangThai,
      coAnh: Boolean(r.coAnh),
      adminAttendance,
      tinhTrang,
    };
  });

  const hoatDong = mapped
    .filter(r => r.pha === 'dang_mo')
    .sort((a, b) => a.gioDongMs - b.gioDongMs);
  const sapMo = mapped
    .filter(r => r.pha === 'sap_mo')
    .sort((a, b) => a.gioMoMs - b.gioMoMs);
  const lichSu = mapped.filter(r => r.pha === 'da_dong' || r.diemDanhId != null);

  const daDong = mapped.filter(r => r.pha === 'da_dong');
  const daDongHopLe = daDong.filter(r => r.trangThai === 'hop_le').length;
  const thongKe = {
    tongYeuCau: mapped.length,
    tongDaDong: daDong.length,
    dangMo: hoatDong.length,
    chuaGuiDangMo: hoatDong.filter(r => !r.trangThai || r.trangThai === 'tu_choi').length,
    hopLe: mapped.filter(r => r.trangThai === 'hop_le').length,
    choDuyet: mapped.filter(r => r.trangThai === 'cho_duyet').length,
    tuChoi: mapped.filter(r => r.trangThai === 'tu_choi').length,
    vang: daDong.filter(r => !r.trangThai).length,
    tyLeThamGia: daDong.length > 0 ? Math.round((daDongHopLe * 100) / daDong.length) : null,
  };

  res.json({
    tenDangNhap: tk.ten_dang_nhap,
    ten: cd.ten,
    biThu: cd.bi_thu || '',
    siSo: cd.si_so || 0,
    serverNow: Number(clock.nowMs),
    serverNowText: clock.nowText,
    hoatDong,
    sapMo,
    lichSu,
    thongKe,
  });
});

app.post('/api/diem-danh', auth, upload.single('anh'), async (req, res) => {
  const b = req.body || {};
  const hasLat = b.lat !== undefined && b.lat !== '';
  const hasLng = b.lng !== undefined && b.lng !== '';
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  const so = Number(b.soCoMat);
  const hoatDongId = Number(b.hoatDongId);
  const doChinhXac = Number(b.doChinhXac);
  const img = req.file?.buffer;

  if (!img || img.length < 4 || img[0] !== 0xff || img[1] !== 0xd8 || img[2] !== 0xff) {
    return loi(res, 400, 'Thiếu ảnh chụp hợp lệ (định dạng JPEG)');
  }
  if (!hasLat || !hasLng || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return loi(res, 400, 'Thiếu tọa độ vị trí hợp lệ');
  }
  if (!Number.isInteger(hoatDongId) || hoatDongId <= 0) {
    return loi(res, 400, 'Hoạt động không hợp lệ');
  }

  const [[x]] = await db.execute(
    `SELECT h.*, c.id AS cd, c.si_so
     FROM chi_doan c
     JOIN hoat_dong_chi_doan y ON y.chi_doan_id = c.id
     JOIN hoat_dong h ON h.id = y.hoat_dong_id
     WHERE c.id = (SELECT chi_doan_id FROM tai_khoan WHERE id=? AND doi_mk=0)
       AND h.id = ?
       AND ${isOpenExpr('h.gio_mo', 'h.gio_dong')}`,
    [req.user.id, hoatDongId],
  );
  if (!x) return loi(res, 403, 'Hoạt động đã đóng hoặc không dành cho chi đoàn này');

  const [[adminAttendance]] = await db.execute(
    'SELECT hoat_dong_id FROM admin_diem_danh_thay WHERE hoat_dong_id=? AND chi_doan_id=?',
    [x.id, x.cd],
  );
  if (adminAttendance) return loi(res, 409, 'Admin đã ghi nhận chi đoàn có mặt cho hoạt động này');

  if (!Number.isInteger(so) || so < 1 || (x.si_so > 0 && so > x.si_so)) {
    return loi(
      res,
      400,
      x.si_so > 0
        ? `Số đoàn viên có mặt phải là số nguyên từ 1 đến ${x.si_so}`
        : 'Số đoàn viên có mặt phải lớn hơn hoặc bằng 1',
    );
  }

  const kc = x.lat == null || x.lng == null ? null : met(x.lat, x.lng, lat, lng);
  const trangThai = kc != null && kc > x.ban_kinh ? 'cho_duyet' : 'hop_le';
  const fileName = `${x.id}-${x.cd}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`;
  const storedRef = await savePhotoBuffer(fileName, img);

  const [[existing]] = await db.execute(
    `SELECT id, anh, trang_thai, ${fmt('thoi_gian')} AS gio
     FROM diem_danh WHERE hoat_dong_id=? AND chi_doan_id=?`,
    [x.id, x.cd],
  );

  let oldFileToDelete = null;
  let trung = false;

  if (existing) {
    if (existing.trang_thai === 'tu_choi') {
      const [upd] = await db.execute(
        `UPDATE diem_danh
         SET tai_khoan_id=?, thoi_gian=${VN_NOW}, anh=?, lat=?, lng=?,
             do_chinh_xac=?, khoang_cach=?, so_co_mat=?, trang_thai=?
         WHERE id=? AND trang_thai='tu_choi'`,
        [
          req.user.id,
          storedRef,
          lat,
          lng,
          Number.isFinite(doChinhXac) ? doChinhXac : null,
          kc,
          so,
          trangThai,
          existing.id,
        ],
      );
      if (upd.affectedRows === 0) {
        await deletePhoto(storedRef);
        trung = true;
      } else {
        oldFileToDelete = existing.anh;
      }
    } else {
      await deletePhoto(storedRef);
      return loi(res, 409, `Chi đoàn đã điểm danh lúc ${existing.gio}`);
    }
  } else {
    try {
      await db.execute(
        `INSERT INTO diem_danh
           (hoat_dong_id, chi_doan_id, tai_khoan_id, thoi_gian, anh, lat, lng, do_chinh_xac, khoang_cach, so_co_mat, trang_thai)
         VALUES (?,?,?,${VN_NOW},?,?,?,?,?,?,?)`,
        [
          x.id,
          x.cd,
          req.user.id,
          storedRef,
          lat,
          lng,
          Number.isFinite(doChinhXac) ? doChinhXac : null,
          kc,
          so,
          trangThai,
        ],
      );
    } catch (e) {
      await deletePhoto(storedRef);
      if (e.code !== 'ER_DUP_ENTRY') throw e;
      trung = true;
    }
  }

  if (oldFileToDelete) await deletePhoto(oldFileToDelete);

  const [[d]] = await db.execute(
    `SELECT id, ${fmt('thoi_gian')} AS gio, ${ms('thoi_gian')} AS gioMs,
            trang_thai AS trangThai, khoang_cach AS khoangCach, so_co_mat AS soCoMat
     FROM diem_danh WHERE hoat_dong_id=? AND chi_doan_id=?`,
    [x.id, x.cd],
  );
  if (trung) return loi(res, 409, `Chi đoàn đã điểm danh lúc ${d.gio}`);
  if (d.trangThai === 'hop_le') {
    await db.execute(
      `UPDATE dang_ky_bu_chi_doan
       SET trang_thai='hoan_tat', completed_at=${VN_NOW}, updated_at=${VN_NOW}
       WHERE chi_doan_id=? AND hoat_dong_id=? AND trang_thai='da_xep_lich'`,
      [x.cd, x.id],
    );
  }
  res.status(201).json({ ...d, banKinh: x.ban_kinh, tenHoatDong: x.ten });
});

app.post('/api/diem-danh/cong-khai', upload.single('anh'), async (req, res) => {
  const body = req.body || {};
  const activityId = Number(body.hoatDongId);
  const branchId = Number(body.chiDoanId);
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const accuracy = Number(body.doChinhXac);
  const rawHeadcount = String(body.soCoMat ?? '').trim();
  const headcount = rawHeadcount === '' ? null : Number(rawHeadcount);
  const ticket = String(body.ticket ?? '');
  const image = req.file?.buffer;

  if (!Number.isInteger(activityId) || activityId <= 0 || !verifyAttendanceTicket(ticket, activityId)) {
    return loi(res, 403, 'Mã QR không hợp lệ hoặc đã hết hạn');
  }
  if (!Number.isInteger(branchId) || branchId <= 0) return loi(res, 400, 'Vui lòng chọn chi đoàn');
  if (!image || image.length < 4 || image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) {
    return loi(res, 400, 'Thiếu ảnh chụp hợp lệ (định dạng JPEG)');
  }
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return loi(res, 400, 'Thiếu tọa độ vị trí hợp lệ');
  }
  if (headcount !== null && (!Number.isInteger(headcount) || headcount < 1)) {
    return loi(res, 400, 'Số đoàn viên có mặt phải là số nguyên lớn hơn hoặc bằng 1');
  }
  const clientIp = req.ip || req.socket?.remoteAddress;
  if (!clientIp) return loi(res, 400, 'Không xác định được địa chỉ mạng để kiểm tra trùng lặp');

  const secret = getJwtSecret();
  const incomingDeviceTokens = extractDeviceTokens(req);
  const primaryDeviceToken = incomingDeviceTokens[0] || generateDeviceToken();
  const deviceTokens = incomingDeviceTokens.length > 0 ? incomingDeviceTokens : [primaryDeviceToken];
  const deviceHashes = deviceTokens.map(token => hashDeviceToken(secret, activityId, token));
  const ipHash = hashActivityIp(secret, activityId, clientIp);
  const conn = await db.getConnection();
  let storedRef = null;
  let oldFileToDelete = null;
  let attendanceId = null;
  let result = null;
  let pendingAlert = null;
  let conflictMessage = null;

  try {
    await conn.beginTransaction();

    const [[activity]] = await conn.execute(
      `SELECT h.*, c.id AS cd, c.ten AS chiDoanTen, c.si_so, t.id AS taiKhoanId
       FROM hoat_dong h
       JOIN hoat_dong_chi_doan x ON x.hoat_dong_id=h.id
       JOIN chi_doan c ON c.id=x.chi_doan_id AND c.khoi=h.khoi
       LEFT JOIN tai_khoan t ON t.chi_doan_id=c.id
       WHERE h.id=? AND c.id=? AND ${isOpenExpr('h.gio_mo', 'h.gio_dong')}
       ORDER BY t.id ASC
       LIMIT 1
       FOR UPDATE`,
      [activityId, branchId],
    );
    if (!activity) {
      await conn.rollback();
      return loi(res, 403, 'Hoạt động chưa mở hoặc chi đoàn không thuộc hoạt động này');
    }
    if (activity.lat == null || activity.lng == null) {
      await conn.rollback();
      return loi(res, 409, 'Hoạt động chưa được ghim địa điểm GPS');
    }
    const [[adminAttendance]] = await conn.execute(
      `SELECT hoat_dong_id
       FROM admin_diem_danh_thay
       WHERE hoat_dong_id=? AND chi_doan_id=?
       FOR UPDATE`,
      [activityId, branchId],
    );
    if (adminAttendance) {
      await conn.rollback();
      return loi(res, 409, 'Admin đã ghi nhận chi đoàn có mặt cho hoạt động này');
    }
    let attendanceAccountId = activity.taiKhoanId;
    if (!attendanceAccountId) {
      const internalUsername = `sys-${branchId}-${crypto.randomBytes(8).toString('hex')}`;
      const internalPasswordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      const [createdAccount] = await conn.execute(
        `INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, chi_doan_id, doi_mk)
         VALUES (?, ?, 'user', ?, 1)`,
        [internalUsername, internalPasswordHash, branchId],
      );
      attendanceAccountId = createdAccount.insertId;
    }
    if (headcount !== null && activity.si_so > 0 && headcount > activity.si_so) {
      await conn.rollback();
      return loi(res, 400, `Số đoàn viên có mặt không được vượt quá sĩ số ${activity.si_so}`);
    }

    const [[existing]] = await conn.execute(
      `SELECT id, anh, trang_thai AS trangThai, ${fmt('thoi_gian')} AS gio
       FROM diem_danh
       WHERE hoat_dong_id=? AND chi_doan_id=?
       FOR UPDATE`,
      [activityId, branchId],
    );
    if (existing && existing.trangThai !== 'tu_choi') {
      await conn.rollback();
      return loi(res, 409, `Chi đoàn đã điểm danh lúc ${existing.gio}`);
    }

    const distance = met(activity.lat, activity.lng, lat, lng);
    if (distance > activity.ban_kinh) {
      await conn.rollback();
      return loi(res, 403, 'Bạn đang ở ngoài bán kính điểm danh của hoạt động');
    }

    const deviceConflict = await findDeviceLockConflict(conn, activityId, deviceHashes, branchId);
    if (deviceConflict) {
      pendingAlert = {
        activityId,
        sourceBranchId: deviceConflict.chiDoanId,
        targetBranchId: branchId,
        reason: 'trung_thiet_bi',
      };
      conflictMessage = formatProxyAttendanceMessage({
        sourceBranchName: deviceConflict.ten,
        targetBranchName: activity.chiDoanTen,
        reason: 'trung_thiet_bi',
      });
      await conn.rollback();
    }

    if (!conflictMessage) {
      for (const devHash of deviceHashes) {
        const [devLock] = await conn.execute(
          `INSERT IGNORE INTO diem_danh_thiet_bi_lock (hoat_dong_id, device_hash, chi_doan_id, created_at)
           VALUES (?,?,?,${VN_NOW})`,
          [activityId, devHash, branchId],
        );
        if (devLock.affectedRows === 0) {
          const raceConflict = await findDeviceLockConflict(conn, activityId, [devHash], branchId);
          if (raceConflict) {
            pendingAlert = {
              activityId,
              sourceBranchId: raceConflict.chiDoanId,
              targetBranchId: branchId,
              reason: 'trung_thiet_bi',
            };
            conflictMessage = formatProxyAttendanceMessage({
              sourceBranchName: raceConflict.ten,
              targetBranchName: activity.chiDoanTen,
              reason: 'trung_thiet_bi',
            });
            await conn.rollback();
            break;
          }
        }
      }
    }

    if (!conflictMessage) {
      const [ipLock] = await conn.execute(
        `INSERT IGNORE INTO diem_danh_ip_lock (hoat_dong_id, ip_hash, chi_doan_id, created_at)
         VALUES (?,?,?,UTC_TIMESTAMP())`,
        [activityId, ipHash, branchId],
      );
      if (ipLock.affectedRows === 0) {
        const ipConflict = await findIpLockConflict(conn, activityId, ipHash, branchId);
        if (ipConflict) {
          pendingAlert = {
            activityId,
            sourceBranchId: ipConflict.chiDoanId,
            targetBranchId: branchId,
            reason: 'trung_ip',
          };
          conflictMessage = formatProxyAttendanceMessage({
            sourceBranchName: ipConflict.ten,
            targetBranchName: activity.chiDoanTen,
            reason: 'trung_ip',
          });
          await conn.rollback();
        }
      }
    }

    if (!conflictMessage) {
      const fileName = `${activityId}-${branchId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`;
      storedRef = await savePhotoBuffer(fileName, image);

      if (existing) {
        const [updated] = await conn.execute(
          `UPDATE diem_danh
           SET tai_khoan_id=?, thoi_gian=${VN_NOW}, anh=?, lat=?, lng=?,
               do_chinh_xac=?, khoang_cach=?, so_co_mat=?, trang_thai=?
           WHERE id=? AND trang_thai='tu_choi'`,
          [
            attendanceAccountId,
            storedRef,
            lat,
            lng,
            Number.isFinite(accuracy) ? accuracy : null,
            distance,
            headcount,
            'hop_le',
            existing.id,
          ],
        );
        if (updated.affectedRows === 0) {
          await conn.rollback();
          await deletePhoto(storedRef);
          storedRef = null;
          return loi(res, 409, 'Lượt điểm danh vừa được cập nhật; vui lòng tải lại trang');
        }
        attendanceId = existing.id;
        oldFileToDelete = existing.anh;
      } else {
        const [inserted] = await conn.execute(
          `INSERT INTO diem_danh
             (hoat_dong_id, chi_doan_id, tai_khoan_id, thoi_gian, anh, lat, lng,
              do_chinh_xac, khoang_cach, so_co_mat, trang_thai)
           VALUES (?,?,?,${VN_NOW},?,?,?,?,?,?,?)`,
          [
            activityId,
            branchId,
            attendanceAccountId,
            storedRef,
            lat,
            lng,
            Number.isFinite(accuracy) ? accuracy : null,
            distance,
            headcount,
            'hop_le',
          ],
        );
        attendanceId = inserted.insertId;
      }

      const [[saved]] = await conn.execute(
        `SELECT id, ${fmt('thoi_gian')} AS gio, trang_thai AS trangThai,
                khoang_cach AS khoangCach, so_co_mat AS soCoMat
         FROM diem_danh WHERE id=?`,
        [attendanceId],
      );
      result = {
        ...saved,
        banKinh: activity.ban_kinh,
        tenHoatDong: activity.ten,
        deviceToken: primaryDeviceToken,
      };
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='hoan_tat', completed_at=${VN_NOW}, updated_at=${VN_NOW}
         WHERE chi_doan_id=? AND hoat_dong_id=? AND trang_thai='da_xep_lich'`,
        [branchId, activityId],
      );
      await conn.commit();
    }
  } catch (error) {
    await conn.rollback();
    if (storedRef) await deletePhoto(storedRef);
    if (error.code === 'ER_DUP_ENTRY') {
      return loi(res, 409, 'Chi đoàn đã điểm danh cho hoạt động này');
    }
    throw error;
  } finally {
    conn.release();
  }

  if (pendingAlert) {
    await recordCheatAlert(db, pendingAlert).catch(err => console.error('recordCheatAlert error:', err));
    return res.status(409).json({
      loi: conflictMessage,
      loaiChan: pendingAlert.reason,
      ...(incomingDeviceTokens.length > 0 ? { deviceToken: primaryDeviceToken } : {}),
    });
  }

  setDeviceCookie(res, req, primaryDeviceToken);
  if (oldFileToDelete) await deletePhoto(oldFileToDelete);
  res.status(201).json(result);
});

app.get('/api/diem-danh/:id/anh', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã điểm danh không hợp lệ');
  const tk = await taiKhoan(req.user.id);
  if (!tk || tk.doi_mk) return loi(res, 403, 'Bạn chưa đủ quyền xem ảnh');

  const [[d]] = await db.execute(
    `SELECT d.chi_doan_id, d.anh, h.khoi
     FROM diem_danh d JOIN hoat_dong h ON h.id=d.hoat_dong_id
     WHERE d.id=?`,
    [id],
  );
  if (!d) return loi(res, 404, 'Không tìm thấy ảnh điểm danh');
  const isAdmin = tk.vai_tro === 'admin' || !tk.chi_doan_id;
  const selectedBlock = req.get('X-Data-Block');
  if (isAdmin && (!isDataBlock(selectedBlock) || selectedBlock !== d.khoi)) {
    return loi(res, 404, 'Không tìm thấy ảnh điểm danh trong khối đã chọn');
  }
  if (!isAdmin && d.chi_doan_id !== tk.chi_doan_id) {
    return loi(res, 403, 'Bạn không có quyền xem ảnh của chi đoàn khác');
  }

  await sendStoredPhoto(d.anh, res, loi);
});

// Shared Leaderboard (user & admin can view; only admin can export Excel via /api/admin/export-excel)
app.get('/api/bxh', auth, async (req, res) => {
  const tk = await taiKhoan(req.user.id);
  if (!tk) return loi(res, 401, 'Tài khoản không còn tồn tại');
  if (tk.doi_mk) return loi(res, 403, 'Vui lòng đổi mật khẩu lần đầu trước khi xem bảng xếp hạng');
  const loai = ['chung', 'rieng', 'dac_thu'].includes(req.query.loai) ? req.query.loai : 'chung';
  let khoi;
  if (tk.chi_doan_id == null) {
    khoi = req.get('X-Data-Block');
    if (!isDataBlock(khoi)) return loi(res, 400, 'Vui lòng chọn khối dữ liệu hợp lệ');
  } else {
    const [[branch]] = await db.execute(
      'SELECT khoi FROM chi_doan WHERE id=?',
      [tk.chi_doan_id],
    );
    if (!branch) return loi(res, 404, 'Không tìm thấy chi đoàn');
    khoi = branch.khoi;
  }
  const board = await computeLeaderboard(db, loai, fmt, ms, tk.chi_doan_id, null, khoi);
  res.json(board);
});

app.use('/api/admin', createAdminRouter({
  db,
  auth,
  taiKhoan,
  loi,
  fmt,
  ms,
  safeUnlink: deletePhoto,
}));

app.use((err, req, res, next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return loi(res, 413, 'Ảnh vượt quá giới hạn 1 MB, vui lòng chụp lại');
  }
  if (err?.type === 'entity.parse.failed' || err?.status === 400 || err?.statusCode === 400) {
    return loi(res, 400, 'Dữ liệu gửi lên không hợp lệ');
  }
  console.error(err);
  loi(res, 500, 'Máy chủ gặp lỗi, hãy thử lại');
});

const isDirectRun =
  !process.env.VERCEL &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const port = Number(process.env.PORT || 3001);
  app.listen(port, () => console.log(`API chạy ở cổng ${port}`));
}

export default app;
