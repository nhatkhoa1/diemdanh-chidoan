import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';
import createAdminRouter from './admin.js';
import { computeLeaderboard } from './ranking.js';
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

const getJwtSecret = () => {
  if (!process.env.JWT_SECRET) throw new Error('Thiếu JWT_SECRET trong biến môi trường');
  return process.env.JWT_SECRET;
};

await ensureStorageReady();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
});

const loi = (res, status, msg) => res.status(status).json({ loi: msg });
const loginLimiter = createDbRateLimiter({ db, loi, scope: 'login', windowSec: 60, maxFails: 10 });
const pwLimiter = createDbRateLimiter({ db, loi, scope: 'pw', windowSec: 60, maxFails: 10 });

const auth = (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new Error('Missing token');
    req.user = jwt.verify(header.slice(7), getJwtSecret());
    next();
  } catch {
    loi(res, 401, 'Phiên đăng nhập đã hết hạn, hãy đăng nhập lại');
  }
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
  if (!tk || !(await bcrypt.compare(matKhau, tk.mat_khau_hash))) {
    await loginLimiter.fail(req);
    return loi(res, 401, 'Sai tên đăng nhập hoặc mật khẩu');
  }
  await loginLimiter.reset(req);
  const token = jwt.sign({ id: tk.id }, getJwtSecret(), { expiresIn: '8h' });
  res.json({ token });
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
       h.id, h.ten, h.loai, h.dia_chi AS diaChi, h.lat, h.lng, h.ban_kinh AS banKinh,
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
       (SELECT g.ten FROM dang_ky_bu b JOIN hoat_dong g ON g.id=b.hoat_dong_goc_id
        WHERE b.hoat_dong_bu_id=h.id AND b.chi_doan_id=x.chi_doan_id AND b.trang_thai='da_duyet' LIMIT 1) AS diBuChoTen,
       dk.id AS dkBuId,
       dk.hoat_dong_bu_id AS dkBuHoatDongId,
       dk.trang_thai AS dkBuTrangThai,
       dk.ly_do_tu_choi AS dkBuLyDo,
       bu.ten AS dkBuTenHoatDong,
       bud.trang_thai AS dkBuDiemDanhTrangThai
     FROM hoat_dong_chi_doan x
     JOIN hoat_dong h ON h.id = x.hoat_dong_id
     LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
     LEFT JOIN dang_ky_bu dk ON dk.hoat_dong_goc_id = h.id AND dk.chi_doan_id = x.chi_doan_id
     LEFT JOIN hoat_dong bu ON bu.id = dk.hoat_dong_bu_id
     LEFT JOIN diem_danh bud ON bud.hoat_dong_id = dk.hoat_dong_bu_id AND bud.chi_doan_id = x.chi_doan_id
     WHERE x.chi_doan_id = ?
     ORDER BY h.gio_dong DESC, h.id DESC`,
    [tk.chi_doan_id],
  );

  const mapped = rows.map(r => {
    let tinhTrang = 'chua_gui';
    if (r.trangThai) tinhTrang = r.trangThai;
    else if (r.pha === 'sap_mo') tinhTrang = 'sap_mo';
    else if (r.pha === 'da_dong') tinhTrang = 'vang';
    const daBuHopLe = r.dkBuTrangThai === 'da_duyet' && r.dkBuDiemDanhTrangThai === 'hop_le';
    const coTheDangKyBu =
      r.loai === 'rieng' &&
      r.pha === 'da_dong' &&
      (!r.trangThai || r.trangThai === 'tu_choi') &&
      !daBuHopLe;
    return {
      ...r,
      coAnh: Boolean(r.coAnh),
      daBuHopLe,
      coTheDangKyBu,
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
  res.status(201).json({ ...d, banKinh: x.ban_kinh, tenHoatDong: x.ten });
});

app.get('/api/diem-danh/:id/anh', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã điểm danh không hợp lệ');
  const tk = await taiKhoan(req.user.id);
  if (!tk || tk.doi_mk) return loi(res, 403, 'Bạn chưa đủ quyền xem ảnh');

  const [[d]] = await db.execute(
    'SELECT chi_doan_id, anh FROM diem_danh WHERE id=?',
    [id],
  );
  if (!d) return loi(res, 404, 'Không tìm thấy ảnh điểm danh');
  const isAdmin = tk.vai_tro === 'admin' || !tk.chi_doan_id;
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
  const loai = req.query.loai === 'rieng' ? 'rieng' : 'chung';
  const board = await computeLeaderboard(db, loai, fmt, ms, tk.chi_doan_id);
  res.json(board);
});

// User make-up registration for missed "riêng" activities
app.get('/api/dang-ky-bu', auth, async (req, res) => {
  const tk = await taiKhoan(req.user.id);
  if (!tk || tk.doi_mk || !tk.chi_doan_id) {
    return loi(res, 403, 'Chỉ tài khoản chi đoàn mới dùng mục đăng kí đi bù');
  }
  const cdId = tk.chi_doan_id;

  const [missed] = await db.execute(
    `SELECT h.id, h.ten, h.dia_chi AS diaChi,
            ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
            dk.id AS dkBuId, dk.hoat_dong_bu_id AS buId, dk.ghi_chu AS ghiChu,
            dk.trang_thai AS dkTrangThai, dk.ly_do_tu_choi AS lyDoTuChoi,
            bu.ten AS buTen, ${fmt('bu.gio_mo')} AS buGioMo, ${fmt('bu.gio_dong')} AS buGioDong,
            bud.trang_thai AS buDiemDanhTrangThai
     FROM hoat_dong_chi_doan x
     JOIN hoat_dong h ON h.id = x.hoat_dong_id
     LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
     LEFT JOIN dang_ky_bu dk ON dk.hoat_dong_goc_id = h.id AND dk.chi_doan_id = x.chi_doan_id
     LEFT JOIN hoat_dong bu ON bu.id = dk.hoat_dong_bu_id
     LEFT JOIN diem_danh bud ON bud.hoat_dong_id = dk.hoat_dong_bu_id AND bud.chi_doan_id = x.chi_doan_id
     WHERE x.chi_doan_id = ?
       AND h.loai = 'rieng'
       AND ${isClosedExpr('h.gio_dong')}
       AND (d.id IS NULL OR d.trang_thai = 'tu_choi')
     ORDER BY h.gio_dong DESC, h.id DESC`,
    [cdId],
  );

  // Replacement candidates: open or upcoming activities that this branch is NOT already assigned to
  const [candidates] = await db.execute(
    `SELECT h.id, h.ten, h.loai, h.dia_chi AS diaChi,
            ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
            CASE WHEN ${VN_NOW} < h.gio_mo THEN 'sap_mo' ELSE 'dang_mo' END AS pha
     FROM hoat_dong h
     WHERE ${isNotClosedExpr('h.gio_dong')}
       AND NOT EXISTS (
         SELECT 1 FROM hoat_dong_chi_doan x
         WHERE x.hoat_dong_id = h.id AND x.chi_doan_id = ?
       )
     ORDER BY h.gio_mo ASC, h.id ASC`,
    [cdId],
  );

  res.json({ missed, candidates });
});

app.post('/api/dang-ky-bu', auth, async (req, res) => {
  const tk = await taiKhoan(req.user.id);
  if (!tk || tk.doi_mk || !tk.chi_doan_id) {
    return loi(res, 403, 'Chỉ tài khoản chi đoàn mới có thể đăng kí đi bù');
  }
  const cdId = tk.chi_doan_id;
  const gocId = Number(req.body?.hoatDongGocId);
  const buId = Number(req.body?.hoatDongBuId);
  const ghiChu = String(req.body?.ghiChu ?? '').trim().slice(0, 300) || null;

  if (!Number.isInteger(gocId) || gocId <= 0 || !Number.isInteger(buId) || buId <= 0) {
    return loi(res, 400, 'Vui lòng chọn hoạt động cần bù và hoạt động thay thế');
  }
  if (gocId === buId) return loi(res, 400, 'Hoạt động đi bù phải khác hoạt động bị vắng');

  const [[goc]] = await db.execute(
    `SELECT h.id, d.trang_thai AS ddTrangThai
     FROM hoat_dong_chi_doan x
     JOIN hoat_dong h ON h.id = x.hoat_dong_id
     LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
     WHERE x.chi_doan_id = ? AND h.id = ? AND h.loai = 'rieng' AND ${isClosedExpr('h.gio_dong')}`,
    [cdId, gocId],
  );
  if (!goc || (goc.ddTrangThai && goc.ddTrangThai !== 'tu_choi')) {
    return loi(res, 400, 'Hoạt động này không thuộc diện cần đăng kí đi bù');
  }

  const [[bu]] = await db.execute(
    `SELECT h.id,
            EXISTS (SELECT 1 FROM hoat_dong_chi_doan x WHERE x.hoat_dong_id = h.id AND x.chi_doan_id = ?) AS daGan
     FROM hoat_dong h
     WHERE h.id = ? AND ${isNotClosedExpr('h.gio_dong')}`,
    [cdId, buId],
  );
  if (!bu) return loi(res, 400, 'Hoạt động đi bù đã đóng hoặc không tồn tại');
  if (bu.daGan) return loi(res, 400, 'Chi đoàn đã nằm trong danh sách bắt buộc của hoạt động này, hãy chọn hoạt động khác');

  const [[existing]] = await db.execute(
    'SELECT id, trang_thai AS trangThai FROM dang_ky_bu WHERE hoat_dong_goc_id=? AND chi_doan_id=?',
    [gocId, cdId],
  );
  if (existing) {
    if (existing.trangThai === 'da_duyet') {
      return loi(res, 409, 'Đơn đăng kí đi bù cho hoạt động này đã được duyệt rồi');
    }
    await db.execute(
      `UPDATE dang_ky_bu
       SET hoat_dong_bu_id=?, ghi_chu=?, trang_thai='cho_duyet', ly_do_tu_choi=NULL, tai_khoan_id=?, updated_at=${VN_NOW}
       WHERE id=?`,
      [buId, ghiChu, tk.id, existing.id],
    );
    return res.json({ ok: true, id: existing.id });
  }

  const [ins] = await db.execute(
    `INSERT INTO dang_ky_bu (hoat_dong_goc_id, hoat_dong_bu_id, chi_doan_id, tai_khoan_id, ghi_chu, trang_thai, created_at, updated_at)
     VALUES (?,?,?,?,?,'cho_duyet',${VN_NOW},${VN_NOW})`,
    [gocId, buId, cdId, tk.id, ghiChu],
  );
  res.status(201).json({ ok: true, id: ins.insertId });
});

app.delete('/api/dang-ky-bu/:id', auth, async (req, res) => {
  const tk = await taiKhoan(req.user.id);
  if (!tk || !tk.chi_doan_id) return loi(res, 403, 'Không có quyền thực hiện');
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã đơn không hợp lệ');
  const [del] = await db.execute(
    "DELETE FROM dang_ky_bu WHERE id=? AND chi_doan_id=? AND trang_thai='cho_duyet'",
    [id, tk.chi_doan_id],
  );
  if (del.affectedRows === 0) return loi(res, 404, 'Không thể hủy đơn này (chỉ hủy được đơn đang chờ duyệt)');
  res.json({ ok: true });
});

app.use('/api/admin', createAdminRouter({
  db,
  auth,
  taiKhoan,
  loi,
  fmt,
  ms,
  safeUnlink: deletePhoto,
  savePhoto: savePhotoBuffer,
  upload,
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
