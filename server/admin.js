import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { computeLeaderboard, normalizeBoardType, POINTS_BY_TYPE } from './ranking.js';
import { isOpenExpr, phaExpr, VN_NOW, vnDateString } from './time.js';

function randomFromAlphabet(len, alphabet) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

const genTempPassword = () => randomFromAlphabet(10, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789');
const genBranchCode = () => randomFromAlphabet(6, 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789');

function normalizeSqlDatetime(val) {
  const s = String(val || '').trim().replace('T', ' ');
  const m = s.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  return `${m[1]}:${m[2] || '00'}`;
}

function parseOptionalCoord(val) {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : NaN;
}

function parseIdArray(raw) {
  if (!Array.isArray(raw)) return [];
  const unique = new Set();
  for (const x of raw) {
    const n = Number(x);
    if (Number.isInteger(n) && n > 0) unique.add(n);
  }
  return Array.from(unique);
}

async function queryNominatim(q) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=vn&q=${encodeURIComponent(q)}`;
  const r = await fetch(url, {
    headers: { 'User-Agent': 'DiemDanhDoanPhuXuan/1.0 (admin address lookup)' },
    signal: AbortSignal.timeout(4500),
  });
  if (!r.ok) return null;
  const arr = await r.json().catch(() => []);
  const first = Array.isArray(arr) ? arr[0] : null;
  if (!first) return null;
  const lat = Number(first.lat);
  const lng = Number(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, displayName: first.display_name || q };
}

async function geocodeAddress(rawAddress) {
  const addr = String(rawAddress || '').trim();
  if (!addr) return null;
  try {
    const lower = addr.toLowerCase();
    const scoped = /huế|hue|việt nam|viet nam/.test(lower)
      ? addr
      : `${addr}, Thành phố Huế, Việt Nam`;
    const found = await queryNominatim(scoped);
    if (found) return found;
    if (scoped !== addr) return await queryNominatim(addr);
    return null;
  } catch {
    return null;
  }
}

const LOAI_VN = { chung: 'Chung', rieng: 'Riêng', khac: 'Khác' };
const TRANG_THAI_VN = {
  hop_le: 'Hợp lệ',
  cho_duyet: 'Chờ duyệt',
  tu_choi: 'Từ chối',
  vang: 'Vắng',
  chua_gui: 'Chưa gửi',
  sap_mo: 'Sắp mở',
};

async function computeStats(db, fmt, ms) {
  const [branches] = await db.execute(
    'SELECT id, ten, bi_thu AS biThu, ma, si_so AS siSo FROM chi_doan ORDER BY ten ASC, id ASC',
  );
  const [activities] = await db.execute(
    `SELECT id, ten, loai, dia_chi AS diaChi,
            ${fmt('gio_mo')} AS gioMo, ${fmt('gio_dong')} AS gioDong,
            ${ms('gio_mo')} AS gioMoMs, ${ms('gio_dong')} AS gioDongMs,
            ban_kinh AS banKinh, diem_co_mat AS diemCoMat, diem_vang AS diemVang,
            ${phaExpr('gio_mo', 'gio_dong')} AS pha
     FROM hoat_dong
     ORDER BY gio_mo ASC, id ASC`,
  );
  const [assigns] = await db.execute(
    'SELECT hoat_dong_id AS hoatDongId, chi_doan_id AS chiDoanId, diem_dieu_chinh AS diemDieuChinh FROM hoat_dong_chi_doan',
  );
  const [records] = await db.execute(
    `SELECT id, hoat_dong_id AS hoatDongId, chi_doan_id AS chiDoanId,
            ${fmt('thoi_gian')} AS thoiGian, ${ms('thoi_gian')} AS thoiGianMs,
            anh, lat, lng, do_chinh_xac AS doChinhXac,
            khoang_cach AS khoangCach, so_co_mat AS soCoMat, trang_thai AS trangThai
     FROM diem_danh
     ORDER BY thoi_gian DESC, id DESC`,
  );

  const assignMap = new Map();
  for (const a of assigns) assignMap.set(`${a.hoatDongId}:${a.chiDoanId}`, a);

  const recMap = new Map();
  for (const r of records) recMap.set(`${r.hoatDongId}:${r.chiDoanId}`, r);

  const actMap = new Map(activities.map(a => [a.id, a]));
  const branchMap = new Map(branches.map(b => [b.id, b]));

  const closedActs = activities.filter(a => a.pha === 'da_dong');

  const tongHop = branches.map(b => {
    let yeuCau = 0;
    let hopLe = 0;
    let choDuyet = 0;
    let tuChoi = 0;
    let vang = 0;
    let diem = 0;
    let tongThamGiaCoMat = 0;
    let tongSiSoLuot = 0;

    for (const a of activities) {
      const asg = assignMap.get(`${a.id}:${b.id}`);
      if (!asg) continue;
      const rec = recMap.get(`${a.id}:${b.id}`);

      if (rec) {
        if (rec.trangThai === 'hop_le') {
          hopLe += 1;
          tongThamGiaCoMat += rec.soCoMat || 0;
          if (b.siSo > 0) tongSiSoLuot += b.siSo;
          diem += asg.diemDieuChinh != null ? asg.diemDieuChinh : a.diemCoMat;
        } else if (rec.trangThai === 'cho_duyet') {
          choDuyet += 1;
          if (asg.diemDieuChinh != null) diem += asg.diemDieuChinh;
        } else if (rec.trangThai === 'tu_choi') {
          tuChoi += 1;
          if (a.pha === 'da_dong') {
            diem += asg.diemDieuChinh != null ? asg.diemDieuChinh : a.diemVang;
          }
        }
      } else if (a.pha === 'da_dong') {
        vang += 1;
        diem += asg.diemDieuChinh != null ? asg.diemDieuChinh : a.diemVang;
      }

      if (a.pha === 'da_dong') yeuCau += 1;
    }

    const closedValid = closedActs.reduce((acc, a) => {
      if (!assignMap.has(`${a.id}:${b.id}`)) return acc;
      const rec = recMap.get(`${a.id}:${b.id}`);
      return acc + (rec?.trangThai === 'hop_le' ? 1 : 0);
    }, 0);

    const tyLeThamGia = yeuCau > 0 ? Math.round((closedValid * 100) / yeuCau) : null;
    const tyLeDoanVienTb = tongSiSoLuot > 0 ? Math.round((tongThamGiaCoMat * 100) / tongSiSoLuot) : null;

    let ketLuan = 'Chưa có HĐ đóng';
    if (yeuCau > 0) {
      if (tyLeThamGia === 100) ketLuan = 'Tham gia đầy đủ';
      else if (tyLeThamGia >= 70) ketLuan = 'Đạt khá';
      else ketLuan = 'Cần nhắc nhở';
    }

    return {
      chiDoanId: b.id,
      ten: b.ten,
      biThu: b.biThu || '',
      siSo: b.siSo || 0,
      yeuCau,
      hopLe,
      closedValid,
      choDuyet,
      tuChoi,
      vang,
      tyLeThamGia,
      tyLeDoanVienTb,
      diem,
      ketLuan,
    };
  });

  const bangCheo = branches.map(b => {
    const cells = {};
    let yeuCau = 0;
    let validClosed = 0;
    for (const a of activities) {
      const assigned = assignMap.has(`${a.id}:${b.id}`);
      if (!assigned) {
        cells[a.id] = 'khong_yc';
        continue;
      }
      const rec = recMap.get(`${a.id}:${b.id}`);
      if (rec?.trangThai === 'hop_le') cells[a.id] = 'hop_le';
      else if (rec?.trangThai === 'cho_duyet') cells[a.id] = 'cho_duyet';
      else if (rec?.trangThai === 'tu_choi') cells[a.id] = 'tu_choi';
      else if (a.pha === 'sap_mo') cells[a.id] = 'sap_mo';
      else if (a.pha === 'dang_mo') cells[a.id] = 'chua_gui';
      else cells[a.id] = 'vang';

      if (a.pha === 'da_dong') {
        yeuCau += 1;
        if (rec?.trangThai === 'hop_le') validClosed += 1;
      }
    }
    return {
      chiDoanId: b.id,
      ten: b.ten,
      cells,
      tyLe: yeuCau > 0 ? Math.round((validClosed * 100) / yeuCau) : null,
    };
  });

  const chiTiet = records.map(r => {
    const a = actMap.get(r.hoatDongId);
    const b = branchMap.get(r.chiDoanId);
    const tyLeDv = b?.siSo > 0 ? Math.round((r.soCoMat * 100) / b.siSo) : null;
    return {
      id: r.id,
      hoatDongId: r.hoatDongId,
      tenHoatDong: a?.ten || '',
      diaChi: a?.diaChi || '',
      loai: a?.loai || 'khac',
      chiDoanId: r.chiDoanId,
      tenChiDoan: b?.ten || '',
      biThu: b?.biThu || '',
      thoiGian: r.thoiGian,
      trangThai: r.trangThai,
      soCoMat: r.soCoMat,
      siSo: b?.siSo || 0,
      tyLeDoanVien: tyLeDv,
      khoangCach: r.khoangCach,
      banKinh: a?.banKinh ?? 200,
      doChinhXac: r.doChinhXac,
      lat: r.lat,
      lng: r.lng,
      coAnh: Boolean(r.anh),
    };
  });

  return {
    tongChiDoan: branches.length,
    tongHoatDong: activities.length,
    soHoatDongDaDong: closedActs.length,
    activities,
    tongHop,
    bangCheo,
    chiTiet,
  };
}

export default function createAdminRouter({
  db,
  auth,
  taiKhoan,
  loi,
  fmt,
  ms,
  safeUnlink,
  savePhoto,
  upload,
}) {
  const router = express.Router();

  const requireAdmin = async (req, res, next) => {
    const tk = await taiKhoan(req.user.id);
    if (!tk) return loi(res, 401, 'Tài khoản không còn tồn tại');
    if (tk.doi_mk) return loi(res, 403, 'Vui lòng đổi mật khẩu lần đầu trước khi quản trị');
    if (tk.vai_tro !== 'admin' && tk.chi_doan_id != null) {
      return loi(res, 403, 'Bạn không có quyền truy cập khu vực quản trị');
    }
    req.admin = tk;
    next();
  };

  router.use(auth, requireAdmin);

  // 1. Overview
  router.get('/overview', async (req, res) => {
    const [[clock]] = await db.execute(`SELECT ${ms(VN_NOW)} AS nowMs, ${fmt(VN_NOW)} AS nowText`);
    const [[counts]] = await db.execute(`
      SELECT
        (SELECT COUNT(*) FROM chi_doan) AS tongChiDoan,
        (SELECT COUNT(*) FROM chi_doan WHERE si_so > 0) AS daCapNhatSiSo,
        (SELECT COUNT(*) FROM hoat_dong) AS tongHoatDong,
        (SELECT COUNT(*) FROM hoat_dong WHERE ${isOpenExpr('gio_mo', 'gio_dong')}) AS dangMo,
        (SELECT COUNT(*) FROM diem_danh WHERE trang_thai='cho_duyet') AS choDuyet,
        (SELECT COUNT(*) FROM diem_danh WHERE trang_thai='hop_le') AS hopLe,
        (SELECT COUNT(*) FROM diem_danh WHERE trang_thai='tu_choi') AS tuChoi,
        (SELECT COUNT(*) FROM dang_ky_bu WHERE trang_thai='cho_duyet') AS choDuyetBu
    `);

    const [openActs] = await db.execute(`
      SELECT h.id, h.ten, h.loai, h.dia_chi AS diaChi, h.ban_kinh AS banKinh,
             ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
             ${ms('h.gio_dong')} AS gioDongMs,
             COUNT(x.chi_doan_id) AS tongYeuCau,
             SUM(CASE WHEN d.trang_thai='hop_le' THEN 1 ELSE 0 END) AS hopLe,
             SUM(CASE WHEN d.trang_thai='cho_duyet' THEN 1 ELSE 0 END) AS choDuyet,
             SUM(CASE WHEN d.trang_thai='tu_choi' THEN 1 ELSE 0 END) AS tuChoi
      FROM hoat_dong h
      LEFT JOIN hoat_dong_chi_doan x ON x.hoat_dong_id = h.id
      LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
      WHERE ${isOpenExpr('h.gio_mo', 'h.gio_dong')}
      GROUP BY h.id
      ORDER BY h.gio_dong ASC
    `);

    const [pending] = await db.execute(`
      SELECT d.id, d.hoat_dong_id AS hoatDongId, h.ten AS tenHoatDong,
             c.ten AS tenChiDoan, c.bi_thu AS biThu,
             ${fmt('d.thoi_gian')} AS thoiGian, d.khoang_cach AS khoangCach,
             h.ban_kinh AS banKinh, d.so_co_mat AS soCoMat, c.si_so AS siSo,
             d.lat, d.lng, (d.anh IS NOT NULL AND d.anh <> '') AS coAnh
      FROM diem_danh d
      JOIN hoat_dong h ON h.id = d.hoat_dong_id
      JOIN chi_doan c ON c.id = d.chi_doan_id
      WHERE d.trang_thai = 'cho_duyet'
      ORDER BY d.thoi_gian DESC
      LIMIT 6
    `);

    res.json({
      serverNow: Number(clock.nowMs),
      serverNowText: clock.nowText,
      counts: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v || 0)])),
      openActivities: openActs.map(a => ({
        ...a,
        tongYeuCau: Number(a.tongYeuCau || 0),
        hopLe: Number(a.hopLe || 0),
        choDuyet: Number(a.choDuyet || 0),
        tuChoi: Number(a.tuChoi || 0),
        gioDongMs: Number(a.gioDongMs),
      })),
      pending: pending.map(p => ({ ...p, coAnh: Boolean(p.coAnh) })),
    });
  });

  // 2. Chi doan management
  router.get('/chi-doan', async (req, res) => {
    const [rows] = await db.execute(`
      SELECT c.id, c.ten, c.bi_thu AS biThu, c.ma, c.si_so AS siSo,
             t.id AS taiKhoanId, t.ten_dang_nhap AS tenDangNhap, t.doi_mk AS doiMk,
             (SELECT COUNT(*) FROM diem_danh d WHERE d.chi_doan_id = c.id AND d.trang_thai='hop_le') AS soHopLe
      FROM chi_doan c
      LEFT JOIN tai_khoan t ON t.chi_doan_id = c.id
      ORDER BY c.ten ASC, c.id ASC
    `);
    res.json(rows.map(r => ({
      ...r,
      doiMk: Boolean(r.doiMk),
      soHopLe: Number(r.soHopLe || 0),
    })));
  });

  router.post('/chi-doan', async (req, res) => {
    const ten = String(req.body?.ten ?? '').trim();
    const biThu = String(req.body?.biThu ?? '').trim() || null;
    const siSo = req.body?.siSo === '' || req.body?.siSo == null ? 0 : Number(req.body.siSo);
    const ma = String(req.body?.ma ?? '').trim().toUpperCase() || genBranchCode();
    const tenDangNhap = String(req.body?.tenDangNhap ?? '').trim();
    const customPass = String(req.body?.matKhau ?? '');

    if (!ten) return loi(res, 400, 'Vui lòng nhập tên chi đoàn');
    if (ten.length > 100) return loi(res, 400, 'Tên chi đoàn tối đa 100 ký tự');
    if (!Number.isInteger(siSo) || siSo < 0) return loi(res, 400, 'Sĩ số phải là số nguyên không âm');
    if (ma.length > 10) return loi(res, 400, 'Mã nội bộ tối đa 10 ký tự');
    if (!/^[a-zA-Z0-9_.-]{3,50}$/.test(tenDangNhap)) {
      return loi(res, 400, 'Tên đăng nhập từ 3–50 ký tự (chỉ gồm chữ không dấu, số, _, ., -)');
    }
    if (customPass && customPass.length < 8) {
      return loi(res, 400, 'Mật khẩu tạm cần ít nhất 8 ký tự');
    }

    const tempPass = customPass || genTempPassword();
    const hash = await bcrypt.hash(tempPass, 10);
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [insCd] = await conn.execute(
        'INSERT INTO chi_doan (ten, bi_thu, ma, si_so) VALUES (?,?,?,?)',
        [ten, biThu, ma, siSo],
      );
      const chiDoanId = insCd.insertId;
      await conn.execute(
        `INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro, chi_doan_id, doi_mk)
         VALUES (?, ?, 'user', ?, 1)`,
        [tenDangNhap, hash, chiDoanId],
      );
      await conn.commit();
      res.status(201).json({
        id: chiDoanId,
        ten,
        biThu: biThu || '',
        ma,
        siSo,
        tenDangNhap,
        matKhauTam: tempPass,
      });
    } catch (e) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY') {
        return loi(res, 409, 'Tên chi đoàn, mã nội bộ hoặc tên đăng nhập đã tồn tại');
      }
      throw e;
    } finally {
      conn.release();
    }
  });

  router.post('/chi-doan/si-so-batch', async (req, res) => {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return loi(res, 400, 'Không có dữ liệu sĩ số để lưu');
    const clean = [];
    for (const it of items) {
      const id = Number(it?.id);
      const siSo = Number(it?.siSo);
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(siSo) || siSo < 0) {
        return loi(res, 400, 'Dữ liệu sĩ số không hợp lệ');
      }
      clean.push([siSo, id]);
    }
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      for (const pair of clean) {
        await conn.execute('UPDATE chi_doan SET si_so=? WHERE id=?', pair);
      }
      await conn.commit();
      res.json({ updated: clean.length });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  router.put('/chi-doan/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã chi đoàn không hợp lệ');
    const ten = String(req.body?.ten ?? '').trim();
    const biThu = String(req.body?.biThu ?? '').trim() || null;
    const siSo = Number(req.body?.siSo);
    const ma = String(req.body?.ma ?? '').trim().toUpperCase();

    if (!ten || ten.length > 100) return loi(res, 400, 'Tên chi đoàn không hợp lệ (1–100 ký tự)');
    if (!Number.isInteger(siSo) || siSo < 0) return loi(res, 400, 'Sĩ số phải là số nguyên không âm');
    if (!ma || ma.length > 10) return loi(res, 400, 'Mã nội bộ không hợp lệ (1–10 ký tự)');

    try {
      const [r] = await db.execute(
        'UPDATE chi_doan SET ten=?, bi_thu=?, ma=?, si_so=? WHERE id=?',
        [ten, biThu, ma, siSo, id],
      );
      if (r.affectedRows === 0) return loi(res, 404, 'Không tìm thấy chi đoàn');
      res.json({ ok: true });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') {
        return loi(res, 409, 'Tên chi đoàn hoặc mã nội bộ bị trùng với chi đoàn khác');
      }
      throw e;
    }
  });

  router.post('/chi-doan/:id/reset-password', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã chi đoàn không hợp lệ');
    const customPass = String(req.body?.matKhau ?? '');
    if (customPass && customPass.length < 8) {
      return loi(res, 400, 'Mật khẩu mới cần ít nhất 8 ký tự');
    }

    const [[tk]] = await db.execute(
      'SELECT id, ten_dang_nhap AS tenDangNhap FROM tai_khoan WHERE chi_doan_id=?',
      [id],
    );
    if (!tk) return loi(res, 404, 'Chi đoàn này chưa có tài khoản đăng nhập');

    const tempPass = customPass || genTempPassword();
    await db.execute(
      'UPDATE tai_khoan SET mat_khau_hash=?, doi_mk=1 WHERE id=?',
      [await bcrypt.hash(tempPass, 10), tk.id],
    );
    res.json({ tenDangNhap: tk.tenDangNhap, matKhauTam: tempPass });
  });

  // 3. Activities management + Address geocoding helper
  router.get('/geocode', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 3) return loi(res, 400, 'Vui lòng nhập địa chỉ rõ hơn (ít nhất 3 ký tự)');
    const found = await geocodeAddress(q);
    if (!found) {
      return loi(
        res,
        404,
        'Chưa tìm thấy vị trí trên bản đồ. Bạn vẫn có thể lưu địa chỉ tay hoặc dùng nút "Dùng vị trí hiện tại".',
      );
    }
    res.json(found);
  });

  router.get('/hoat-dong', async (req, res) => {
    const [acts] = await db.execute(`
      SELECT h.id, h.ten, h.loai, h.dia_chi AS diaChi, h.lat, h.lng, h.ban_kinh AS banKinh,
             h.diem_co_mat AS diemCoMat, h.diem_vang AS diemVang,
             ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
             DATE_FORMAT(h.gio_mo,'%Y-%m-%dT%H:%i') AS gioMoInput,
             DATE_FORMAT(h.gio_dong,'%Y-%m-%dT%H:%i') AS gioDongInput,
             ${ms('h.gio_mo')} AS gioMoMs, ${ms('h.gio_dong')} AS gioDongMs,
             ${phaExpr('h.gio_mo', 'h.gio_dong')} AS pha,
             COUNT(x.chi_doan_id) AS tongYeuCau,
             SUM(CASE WHEN d.trang_thai='hop_le' THEN 1 ELSE 0 END) AS hopLe,
             SUM(CASE WHEN d.trang_thai='cho_duyet' THEN 1 ELSE 0 END) AS choDuyet,
             SUM(CASE WHEN d.trang_thai='tu_choi' THEN 1 ELSE 0 END) AS tuChoi
      FROM hoat_dong h
      LEFT JOIN hoat_dong_chi_doan x ON x.hoat_dong_id = h.id
      LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
      GROUP BY h.id
      ORDER BY h.gio_dong DESC, h.id DESC
    `);

    const [assigns] = await db.execute('SELECT hoat_dong_id AS h, chi_doan_id AS c FROM hoat_dong_chi_doan');
    const byAct = new Map();
    for (const a of assigns) {
      if (!byAct.has(a.h)) byAct.set(a.h, []);
      byAct.get(a.h).push(a.c);
    }

    res.json(acts.map(a => ({
      ...a,
      gioMoMs: Number(a.gioMoMs),
      gioDongMs: Number(a.gioDongMs),
      tongYeuCau: Number(a.tongYeuCau || 0),
      hopLe: Number(a.hopLe || 0),
      choDuyet: Number(a.choDuyet || 0),
      tuChoi: Number(a.tuChoi || 0),
      chuaGui: Math.max(
        0,
        Number(a.tongYeuCau || 0) - Number(a.hopLe || 0) - Number(a.choDuyet || 0) - Number(a.tuChoi || 0),
      ),
      chiDoanIds: byAct.get(a.id) || [],
    })));
  });

  function validateActivityBody(body) {
    const ten = String(body?.ten ?? '').trim();
    const loai = String(body?.loai ?? 'chung');
    const diaChi = String(body?.diaChi ?? '').trim() || null;
    const gioMo = normalizeSqlDatetime(body?.gioMo);
    const gioDong = normalizeSqlDatetime(body?.gioDong);
    const lat = parseOptionalCoord(body?.lat);
    const lng = parseOptionalCoord(body?.lng);
    const chiDoanIds = parseIdArray(body?.chiDoanIds);
    const pts = POINTS_BY_TYPE[loai] || POINTS_BY_TYPE.khac;

    if (!ten || ten.length > 500) return { err: 'Vui lòng nhập tên hoạt động (tối đa 500 ký tự)' };
    if (diaChi && diaChi.length > 500) return { err: 'Địa chỉ tối đa 500 ký tự' };
    if (!['chung', 'rieng', 'khac'].includes(loai)) return { err: 'Loại hoạt động không hợp lệ' };
    if (!gioMo || !gioDong) return { err: 'Vui lòng chọn đầy đủ giờ mở và giờ đóng' };
    if (gioDong <= gioMo) return { err: 'Giờ đóng phải sau giờ mở' };
    if ((lat === null) !== (lng === null)) return { err: 'Vị trí ghim trên bản đồ không hợp lệ' };
    if (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) return { err: 'Vĩ độ không hợp lệ' };
    if (lng !== null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) return { err: 'Kinh độ không hợp lệ' };
    if (loai !== 'chung' && chiDoanIds.length === 0) {
      return { err: 'Vui lòng chọn ít nhất 1 chi đoàn cho hoạt động riêng/khác' };
    }
    return {
      data: {
        ten,
        loai,
        diaChi,
        gioMo,
        gioDong,
        lat,
        lng,
        banKinh: 200,
        diemCoMat: pts.coMat,
        diemVang: pts.vang,
        chiDoanIds,
      },
    };
  }

  router.post('/hoat-dong', async (req, res) => {
    const v = validateActivityBody(req.body);
    if (v.err) return loi(res, 400, v.err);
    const d = v.data;

    let lat = d.lat;
    let lng = d.lng;
    let geocoded = lat != null && lng != null;
    if (!geocoded && d.diaChi && req.body?.autoGeocode !== false) {
      const found = await geocodeAddress(d.diaChi);
      if (found) {
        lat = found.lat;
        lng = found.lng;
        geocoded = true;
      }
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [ins] = await conn.execute(
        `INSERT INTO hoat_dong (ten, loai, gio_mo, gio_dong, dia_chi, lat, lng, ban_kinh, diem_co_mat, diem_vang)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        [d.ten, d.loai, d.gioMo, d.gioDong, d.diaChi, lat, lng, d.banKinh, d.diemCoMat, d.diemVang],
      );
      const id = ins.insertId;

      if (d.loai === 'chung') {
        await conn.execute(
          'INSERT INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) SELECT ?, id FROM chi_doan',
          [id],
        );
      } else {
        for (const cdId of d.chiDoanIds) {
          await conn.execute(
            'INSERT IGNORE INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) VALUES (?,?)',
            [id, cdId],
          );
        }
      }

      await conn.commit();
      res.status(201).json({ id, ok: true, geocoded });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  router.put('/hoat-dong/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã hoạt động không hợp lệ');
    const v = validateActivityBody(req.body);
    if (v.err) return loi(res, 400, v.err);
    const d = v.data;

    let lat = d.lat;
    let lng = d.lng;
    let geocoded = lat != null && lng != null;
    if (!geocoded && d.diaChi && req.body?.autoGeocode !== false) {
      const found = await geocodeAddress(d.diaChi);
      if (found) {
        lat = found.lat;
        lng = found.lng;
        geocoded = true;
      }
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [upd] = await conn.execute(
        `UPDATE hoat_dong
         SET ten=?, loai=?, gio_mo=?, gio_dong=?, dia_chi=?, lat=?, lng=?, diem_co_mat=?, diem_vang=?
         WHERE id=?`,
        [d.ten, d.loai, d.gioMo, d.gioDong, d.diaChi, lat, lng, d.diemCoMat, d.diemVang, id],
      );
      if (upd.affectedRows === 0) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }

      let targetIds = d.chiDoanIds;
      if (d.loai === 'chung') {
        const [allCd] = await conn.execute('SELECT id FROM chi_doan');
        targetIds = allCd.map(x => x.id);
      }
      const targetSet = new Set(targetIds);

      const [existingAssigns] = await conn.execute(
        'SELECT chi_doan_id AS cid FROM hoat_dong_chi_doan WHERE hoat_dong_id=?',
        [id],
      );
      const [submittedRows] = await conn.execute(
        'SELECT chi_doan_id AS cid FROM diem_danh WHERE hoat_dong_id=?',
        [id],
      );
      const submittedSet = new Set(submittedRows.map(x => x.cid));

      const keptWithData = [];
      for (const row of existingAssigns) {
        if (!targetSet.has(row.cid)) {
          if (submittedSet.has(row.cid)) {
            keptWithData.push(row.cid);
          } else {
            await conn.execute(
              'DELETE FROM hoat_dong_chi_doan WHERE hoat_dong_id=? AND chi_doan_id=?',
              [id, row.cid],
            );
          }
        }
      }

      for (const cid of targetIds) {
        await conn.execute(
          'INSERT IGNORE INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) VALUES (?,?)',
          [id, cid],
        );
      }

      await conn.commit();
      res.json({ ok: true, keptWithData: keptWithData.length, geocoded });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  router.delete('/hoat-dong/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã hoạt động không hợp lệ');
    const conn = await db.getConnection();
    let filesToDelete = [];
    try {
      await conn.beginTransaction();
      const [imgs] = await conn.execute('SELECT anh FROM diem_danh WHERE hoat_dong_id=?', [id]);
      filesToDelete = imgs.map(x => x.anh).filter(Boolean);
      await conn.execute('DELETE FROM diem_danh WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM hoat_dong_chi_doan WHERE hoat_dong_id=?', [id]);
      const [del] = await conn.execute('DELETE FROM hoat_dong WHERE id=?', [id]);
      if (del.affectedRows === 0) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    for (const f of filesToDelete) await safeUnlink(f);
    res.json({ ok: true });
  });

  // 4. Live monitoring for an activity
  router.get('/hoat-dong/:id/theo-doi', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã hoạt động không hợp lệ');
    const [[act]] = await db.execute(
      `SELECT id, ten, loai, dia_chi AS diaChi, lat, lng, ban_kinh AS banKinh,
              diem_co_mat AS diemCoMat, diem_vang AS diemVang,
              ${fmt('gio_mo')} AS gioMo, ${fmt('gio_dong')} AS gioDong,
              DATE_FORMAT(gio_mo,'%Y-%m-%dT%H:%i') AS gioMoInput,
              DATE_FORMAT(gio_dong,'%Y-%m-%dT%H:%i') AS gioDongInput,
              ${phaExpr('gio_mo', 'gio_dong')} AS pha
       FROM hoat_dong WHERE id=?`,
      [id],
    );
    if (!act) return loi(res, 404, 'Không tìm thấy hoạt động');

    const [rows] = await db.execute(
      `SELECT c.id AS chiDoanId, c.ten, c.bi_thu AS biThu, c.si_so AS siSo,
              d.id AS diemDanhId, ${fmt('d.thoi_gian')} AS thoiGian,
              d.trang_thai AS trangThai, d.so_co_mat AS soCoMat,
              d.khoang_cach AS khoangCach, d.do_chinh_xac AS doChinhXac,
              d.lat, d.lng, (d.anh IS NOT NULL AND d.anh <> '') AS coAnh,
              x.diem_dieu_chinh AS diemDieuChinh
       FROM hoat_dong_chi_doan x
       JOIN chi_doan c ON c.id = x.chi_doan_id
       LEFT JOIN diem_danh d ON d.hoat_dong_id = x.hoat_dong_id AND d.chi_doan_id = x.chi_doan_id
       WHERE x.hoat_dong_id = ?
       ORDER BY
         CASE
           WHEN d.trang_thai = 'cho_duyet' THEN 0
           WHEN d.trang_thai = 'tu_choi' THEN 1
           WHEN d.id IS NULL THEN 2
           ELSE 3
         END,
         c.ten ASC`,
      [id],
    );

    const chiDoans = rows.map(r => ({
      ...r,
      coAnh: Boolean(r.coAnh),
      tinhTrang: r.trangThai || (act.pha === 'sap_mo' ? 'sap_mo' : act.pha === 'da_dong' ? 'vang' : 'chua_gui'),
    }));

    res.json({ activity: act, chiDoans });
  });

  // 5. Review queue
  router.get('/diem-danh', async (req, res) => {
    const status = String(req.query.trangThai || 'cho_duyet');
    const actId = Number(req.query.hoatDongId || 0);
    const where = [];
    const params = [];
    if (['hop_le', 'cho_duyet', 'tu_choi'].includes(status)) {
      where.push('d.trang_thai = ?');
      params.push(status);
    }
    if (Number.isInteger(actId) && actId > 0) {
      where.push('d.hoat_dong_id = ?');
      params.push(actId);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await db.execute(
      `SELECT d.id, d.hoat_dong_id AS hoatDongId, h.ten AS tenHoatDong, h.loai,
              h.ban_kinh AS banKinh, c.id AS chiDoanId, c.ten AS tenChiDoan,
              c.bi_thu AS biThu, c.si_so AS siSo,
              ${fmt('d.thoi_gian')} AS thoiGian, d.trang_thai AS trangThai,
              d.so_co_mat AS soCoMat, d.khoang_cach AS khoangCach,
              d.do_chinh_xac AS doChinhXac, d.lat, d.lng,
              (d.anh IS NOT NULL AND d.anh <> '') AS coAnh
       FROM diem_danh d
       JOIN hoat_dong h ON h.id = d.hoat_dong_id
       JOIN chi_doan c ON c.id = d.chi_doan_id
       ${sqlWhere}
       ORDER BY d.thoi_gian DESC, d.id DESC
       LIMIT 300`,
      params,
    );
    res.json(rows.map(r => ({ ...r, coAnh: Boolean(r.coAnh) })));
  });

  router.post('/diem-danh/:id/duyet', async (req, res) => {
    const id = Number(req.params.id);
    const trangThai = String(req.body?.trangThai || '');
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã điểm danh không hợp lệ');
    if (!['hop_le', 'tu_choi'].includes(trangThai)) {
      return loi(res, 400, 'Trạng thái duyệt không hợp lệ');
    }
    const [upd] = await db.execute(
      'UPDATE diem_danh SET trang_thai=? WHERE id=?',
      [trangThai, id],
    );
    if (upd.affectedRows === 0) return loi(res, 404, 'Không tìm thấy lượt điểm danh');
    res.json({ ok: true, trangThai });
  });

  // 6. Manual make-up check-in (điểm danh bù)
  router.post('/diem-danh/bu', upload.single('anh'), async (req, res) => {
    const hoatDongId = Number(req.body?.hoatDongId);
    const chiDoanId = Number(req.body?.chiDoanId);
    const soCoMat = Number(req.body?.soCoMat);
    const img = req.file?.buffer;

    if (!Number.isInteger(hoatDongId) || hoatDongId <= 0 || !Number.isInteger(chiDoanId) || chiDoanId <= 0) {
      return loi(res, 400, 'Thiếu thông tin hoạt động hoặc chi đoàn');
    }

    const [[x]] = await db.execute(
      `SELECT h.id, h.lat, h.lng, c.si_so AS siSo
       FROM hoat_dong_chi_doan y
       JOIN hoat_dong h ON h.id = y.hoat_dong_id
       JOIN chi_doan c ON c.id = y.chi_doan_id
       WHERE y.hoat_dong_id=? AND y.chi_doan_id=?`,
      [hoatDongId, chiDoanId],
    );
    if (!x) return loi(res, 404, 'Chi đoàn này không thuộc danh sách yêu cầu của hoạt động');
    if (!Number.isInteger(soCoMat) || soCoMat < 1 || (x.siSo > 0 && soCoMat > x.siSo)) {
      return loi(
        res,
        400,
        x.siSo > 0
          ? `Số đoàn viên có mặt phải là số nguyên từ 1 đến ${x.siSo}`
          : 'Số đoàn viên có mặt phải lớn hơn hoặc bằng 1',
      );
    }

    let fileRel = '';
    if (img && img.length > 0) {
      if (img.length < 4 || img[0] !== 0xff || img[1] !== 0xd8 || img[2] !== 0xff) {
        return loi(res, 400, 'Ảnh minh chứng phải có định dạng JPEG');
      }
      const fileName = `bu-${hoatDongId}-${chiDoanId}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`;
      fileRel = await savePhoto(fileName, img);
    }

    const [[existing]] = await db.execute(
      'SELECT id, anh, trang_thai AS trangThai FROM diem_danh WHERE hoat_dong_id=? AND chi_doan_id=?',
      [hoatDongId, chiDoanId],
    );

    if (existing) {
      if (existing.trangThai !== 'tu_choi') {
        if (fileRel) await safeUnlink(fileRel);
        return loi(res, 409, 'Chi đoàn đã có lượt điểm danh (hợp lệ hoặc đang chờ duyệt)');
      }
      await db.execute(
        `UPDATE diem_danh
         SET tai_khoan_id=?, thoi_gian=${VN_NOW}, anh=?, lat=?, lng=?,
             do_chinh_xac=NULL, khoang_cach=NULL, so_co_mat=?, trang_thai='hop_le'
         WHERE id=?`,
        [req.admin.id, fileRel || existing.anh || '', x.lat ?? 0, x.lng ?? 0, soCoMat, existing.id],
      );
      if (fileRel && existing.anh) await safeUnlink(existing.anh);
      return res.json({ ok: true, id: existing.id });
    }

    const [ins] = await db.execute(
      `INSERT INTO diem_danh
         (hoat_dong_id, chi_doan_id, tai_khoan_id, thoi_gian, anh, lat, lng, do_chinh_xac, khoang_cach, so_co_mat, trang_thai)
       VALUES (?,?,?,${VN_NOW},?,?,?,NULL,NULL,?,'hop_le')`,
      [hoatDongId, chiDoanId, req.admin.id, fileRel, x.lat ?? 0, x.lng ?? 0, soCoMat],
    );
    res.status(201).json({ ok: true, id: ins.insertId });
  });

  // 6b. Make-up registration review (đăng kí đi bù)
  router.get('/dang-ky-bu', async (req, res) => {
    const status = String(req.query.trangThai || 'all');
    const params = [];
    const where = ['cho_duyet', 'da_duyet', 'tu_choi'].includes(status)
      ? (params.push(status), 'WHERE dk.trang_thai = ?')
      : '';
    const [rows] = await db.execute(
      `SELECT dk.id, dk.hoat_dong_goc_id AS gocId, dk.hoat_dong_bu_id AS buId,
              dk.chi_doan_id AS chiDoanId, dk.ghi_chu AS ghiChu,
              dk.trang_thai AS trangThai, dk.ly_do_tu_choi AS lyDoTuChoi,
              ${fmt('dk.created_at')} AS createdAt,
              c.ten AS tenChiDoan, c.bi_thu AS biThu,
              g.ten AS tenHoatDongGoc, ${fmt('g.gio_dong')} AS gocGioDong,
              b.ten AS tenHoatDongBu, b.loai AS loaiHoatDongBu,
              ${fmt('b.gio_mo')} AS buGioMo, ${fmt('b.gio_dong')} AS buGioDong,
              bud.trang_thai AS buDiemDanhTrangThai
       FROM dang_ky_bu dk
       JOIN chi_doan c ON c.id = dk.chi_doan_id
       JOIN hoat_dong g ON g.id = dk.hoat_dong_goc_id
       JOIN hoat_dong b ON b.id = dk.hoat_dong_bu_id
       LEFT JOIN diem_danh bud ON bud.hoat_dong_id = dk.hoat_dong_bu_id AND bud.chi_doan_id = dk.chi_doan_id
       ${where}
       ORDER BY FIELD(dk.trang_thai, 'cho_duyet', 'da_duyet', 'tu_choi'), dk.created_at DESC`,
      params,
    );
    res.json(rows);
  });

  router.post('/dang-ky-bu/:id/duyet', async (req, res) => {
    const id = Number(req.params.id);
    const trangThai = String(req.body?.trangThai || '');
    const lyDo = String(req.body?.lyDo || '').trim().slice(0, 300) || null;
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã đơn không hợp lệ');
    if (!['da_duyet', 'tu_choi'].includes(trangThai)) {
      return loi(res, 400, 'Trạng thái duyệt không hợp lệ');
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[dk]] = await conn.execute(
        'SELECT id, hoat_dong_bu_id AS buId, chi_doan_id AS cdId FROM dang_ky_bu WHERE id=?',
        [id],
      );
      if (!dk) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy đơn đăng kí đi bù');
      }
      await conn.execute(
        `UPDATE dang_ky_bu SET trang_thai=?, ly_do_tu_choi=?, updated_at=${VN_NOW} WHERE id=?`,
        [trangThai, trangThai === 'tu_choi' ? lyDo : null, id],
      );
      if (trangThai === 'da_duyet') {
        await conn.execute(
          'INSERT IGNORE INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) VALUES (?,?)',
          [dk.buId, dk.cdId],
        );
      }
      await conn.commit();
      res.json({ ok: true, trangThai });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  // 7. Statistics (2 Leaderboards) & 1-sheet Excel Export
  router.get('/thong-ke', async (req, res) => {
    if (req.query.loai === 'chung' || req.query.loai === 'rieng') {
      const board = await computeLeaderboard(db, req.query.loai, fmt, ms, null);
      return res.json(board);
    }
    const [chung, rieng] = await Promise.all([
      computeLeaderboard(db, 'chung', fmt, ms, null),
      computeLeaderboard(db, 'rieng', fmt, ms, null),
    ]);
    res.json({ chung, rieng });
  });

  router.get('/export-excel', async (req, res) => {
    const loai = normalizeBoardType(String(req.query.loai || 'chung'));
    const board = await computeLeaderboard(db, loai, fmt, ms, null);
    const wb = XLSX.utils.book_new();

    const reserved = new Set(['Hạng', 'Chi đoàn', 'Tổng điểm', 'Cảnh cáo']);
    const actHeaders = [];
    for (const a of board.activities) {
      let col = a.ten.trim() || `Hoạt động ${a.id}`;
      if (reserved.has(col)) col = `${col} (#${a.id})`;
      reserved.add(col);
      actHeaders.push({ id: a.id, col });
    }

    const sheetRows = board.rows.map(r => {
      const row = {
        'Hạng': r.hang,
        'Chi đoàn': r.ten,
      };
      for (const h of actHeaders) {
        row[h.col] = r.cells[h.id]?.excelText ?? '–';
      }
      row['Tổng điểm'] = r.tongDiem;
      if (loai === 'chung') {
        row['Cảnh cáo'] = r.canhCao ? `Cảnh cáo (vắng ${r.vangLienTiep} buổi liên tiếp)` : '';
      }
      return row;
    });

    const ws = XLSX.utils.json_to_sheet(
      sheetRows.length ? sheetRows : [{ 'Thông báo': 'Chưa có dữ liệu' }],
    );
    ws['!cols'] = [
      { wch: 7 },
      { wch: 24 },
      ...actHeaders.map(h => ({ wch: Math.min(46, Math.max(18, h.col.length + 4)) })),
      { wch: 13 },
      ...(loai === 'chung' ? [{ wch: 32 }] : []),
    ];

    const sheetName = loai === 'chung' ? 'BXH Hoat dong chung' : 'BXH Hoat dong rieng';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const dateStr = vnDateString();
    const slug = loai === 'chung' ? 'bxh-chung' : 'bxh-rieng';
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}-phu-xuan-${dateStr}.xlsx"`);
    res.send(buf);
  });

  return router;
}
