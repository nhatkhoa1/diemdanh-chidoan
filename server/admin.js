import express from 'express';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import * as XLSX from 'xlsx';
import { computeLeaderboard, POINTS_BY_TYPE } from './ranking.js';
import {
  extractGoogleMapsPlaceLabel,
  isShortMapUrl,
  parseMapLocationInput,
  resolveShortMapUrl,
  reverseGeocode,
  searchAddressCandidates,
} from './geocoding.js';
import { isOpenExpr, phaExpr, VN_NOW, vnDateString } from './time.js';
import { isDataBlock } from './blocks.js';

function randomFromAlphabet(len, alphabet) {
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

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

function parseVnDate(value) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100) return null;
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year
    || utcDate.getUTCMonth() !== month - 1
    || utcDate.getUTCDate() !== day
  ) return null;
  return Date.UTC(year, month - 1, day) - 7 * 60 * 60 * 1000;
}

function parseExportRange(query) {
  const from = String(query.from || '').trim();
  const to = String(query.to || '').trim();
  if (!from && !to) {
    return { period: null, label: 'Tất cả thời gian', slug: 'tat-ca-thoi-gian' };
  }
  if (!from || !to) return { error: 'Vui lòng chọn đầy đủ ngày bắt đầu và ngày kết thúc' };
  const fromMs = parseVnDate(from);
  const toMs = parseVnDate(to);
  if (fromMs == null || toMs == null) {
    return { error: 'Ngày thống kê không hợp lệ' };
  }
  if (fromMs > toMs) return { error: 'Ngày bắt đầu không được sau ngày kết thúc' };
  return {
    period: { fromMs, toExclusiveMs: toMs + 24 * 60 * 60 * 1000 },
    label: `${from} đến ${to}`,
    slug: `${from}_den_${to}`,
  };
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

async function branchIdsBelongToBlock(conn, ids, khoi) {
  if (ids.length === 0) return true;
  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await conn.execute(
    `SELECT id FROM chi_doan WHERE khoi=? AND id IN (${placeholders})`,
    [khoi, ...ids],
  );
  return rows.length === ids.length;
}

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
    const tyLeDv = b?.siSo > 0 && r.soCoMat != null
      ? Math.round((r.soCoMat * 100) / b.siSo)
      : null;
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
}) {
  const router = express.Router();

  const requireAdmin = async (req, res, next) => {
    const tk = await taiKhoan(req.user.id);
    if (!tk) return loi(res, 401, 'Tài khoản không còn tồn tại');
    if (tk.doi_mk) return loi(res, 403, 'Vui lòng đổi mật khẩu lần đầu trước khi quản trị');
    if (tk.vai_tro !== 'admin' && tk.chi_doan_id != null) {
      return loi(res, 403, 'Bạn không có quyền truy cập khu vực quản trị');
    }
    const khoi = req.get('X-Data-Block');
    if (!isDataBlock(khoi)) return loi(res, 400, 'Vui lòng chọn khối dữ liệu hợp lệ');
    req.khoi = khoi;
    req.admin = tk;
    next();
  };

  router.use(auth, requireAdmin);

  // 1. Overview
  router.get('/overview', async (req, res) => {
    const [[clock]] = await db.execute(`SELECT ${ms(VN_NOW)} AS nowMs, ${fmt(VN_NOW)} AS nowText`);
    const [[counts]] = await db.execute(`
      SELECT
        (SELECT COUNT(*) FROM chi_doan WHERE khoi=?) AS tongChiDoan,
        (SELECT COUNT(*) FROM chi_doan WHERE khoi=? AND si_so > 0) AS daCapNhatSiSo,
        (SELECT COUNT(*) FROM hoat_dong WHERE khoi=?) AS tongHoatDong,
        (SELECT COUNT(*) FROM hoat_dong WHERE khoi=? AND ${isOpenExpr('gio_mo', 'gio_dong')}) AS dangMo,
        (SELECT COUNT(*) FROM diem_danh d JOIN hoat_dong h ON h.id=d.hoat_dong_id
          WHERE h.khoi=? AND d.trang_thai='hop_le') AS hopLe,
        (SELECT COUNT(*) FROM diem_danh d JOIN hoat_dong h ON h.id=d.hoat_dong_id
          WHERE h.khoi=? AND d.trang_thai='tu_choi') AS tuChoi
    `, [req.khoi, req.khoi, req.khoi, req.khoi, req.khoi, req.khoi]);

    const [openActs] = await db.execute(`
      SELECT h.id, h.ten, h.loai, h.dia_chi AS diaChi, h.ban_kinh AS banKinh,
             ${fmt('h.gio_mo')} AS gioMo, ${fmt('h.gio_dong')} AS gioDong,
             ${ms('h.gio_dong')} AS gioDongMs,
             COUNT(x.chi_doan_id) AS tongYeuCau,
             SUM(CASE WHEN d.trang_thai='hop_le' THEN 1 ELSE 0 END) AS hopLe,
             SUM(CASE WHEN d.trang_thai='tu_choi' THEN 1 ELSE 0 END) AS tuChoi
      FROM hoat_dong h
      LEFT JOIN hoat_dong_chi_doan x ON x.hoat_dong_id = h.id
      LEFT JOIN diem_danh d ON d.hoat_dong_id = h.id AND d.chi_doan_id = x.chi_doan_id
      WHERE h.khoi=? AND ${isOpenExpr('h.gio_mo', 'h.gio_dong')}
      GROUP BY h.id
      ORDER BY h.gio_dong ASC
    `, [req.khoi]);

    res.json({
      serverNow: Number(clock.nowMs),
      serverNowText: clock.nowText,
      counts: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, Number(v || 0)])),
      openActivities: openActs.map(a => ({
        ...a,
        tongYeuCau: Number(a.tongYeuCau || 0),
        hopLe: Number(a.hopLe || 0),
        tuChoi: Number(a.tuChoi || 0),
        gioDongMs: Number(a.gioDongMs),
      })),
    });
  });

  // 2. Chi doan management
  router.get('/chi-doan', async (req, res) => {
    const [rows] = await db.execute(`
      SELECT c.id, c.ten, c.bi_thu AS biThu, c.ma, c.si_so AS siSo,
             (SELECT COUNT(*) FROM diem_danh d WHERE d.chi_doan_id = c.id AND d.trang_thai='hop_le') AS soHopLe
      FROM chi_doan c
      WHERE c.khoi=?
      ORDER BY c.ten ASC, c.id ASC
    `, [req.khoi]);
    res.json(rows.map(r => ({ ...r, soHopLe: Number(r.soHopLe || 0) })));
  });

  router.post('/chi-doan', async (req, res) => {
    const ten = String(req.body?.ten ?? '').trim();
    const biThu = String(req.body?.biThu ?? '').trim() || null;
    const siSo = req.body?.siSo === '' || req.body?.siSo == null ? 0 : Number(req.body.siSo);
    const ma = String(req.body?.ma ?? '').trim().toUpperCase() || genBranchCode();
    if (!ten) return loi(res, 400, 'Vui lòng nhập tên chi đoàn');
    if (ten.length > 100) return loi(res, 400, 'Tên chi đoàn tối đa 100 ký tự');
    if (!Number.isInteger(siSo) || siSo < 0) return loi(res, 400, 'Sĩ số phải là số nguyên không âm');
    if (ma.length > 10) return loi(res, 400, 'Mã nội bộ tối đa 10 ký tự');
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [insCd] = await conn.execute(
        'INSERT INTO chi_doan (khoi, ten, bi_thu, ma, si_so) VALUES (?,?,?,?,?)',
        [req.khoi, ten, biThu, ma, siSo],
      );
      const chiDoanId = insCd.insertId;
      await conn.commit();
      res.status(201).json({
        id: chiDoanId,
        ten,
        biThu: biThu || '',
        ma,
        siSo,
        khoi: req.khoi,
      });
    } catch (e) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY') {
        return loi(res, 409, 'Tên chi đoàn hoặc mã nội bộ đã tồn tại');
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
      const ids = clean.map(pair => pair[1]);
      if (new Set(ids).size !== ids.length || !(await branchIdsBelongToBlock(conn, ids, req.khoi))) {
        await conn.rollback();
        return loi(res, 404, 'Có chi đoàn không thuộc khối đã chọn');
      }
      for (const pair of clean) {
        await conn.execute(
          'UPDATE chi_doan SET si_so=? WHERE id=? AND khoi=?',
          [...pair, req.khoi],
        );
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

  router.get('/dang-ky-bu', async (req, res) => {
    const [rows] = await db.execute(
      `SELECT q.chi_doan_id AS chiDoanId, c.ten AS chiDoanTen,
              q.trang_thai AS trangThai, q.hoat_dong_id AS hoatDongId,
              h.ten AS hoatDongTen, ${fmt('q.created_at')} AS createdAt
       FROM dang_ky_bu_chi_doan q
       JOIN chi_doan c ON c.id=q.chi_doan_id
       LEFT JOIN hoat_dong h ON h.id=q.hoat_dong_id
       WHERE c.khoi=? AND q.trang_thai IN ('cho_xep_lich', 'da_xep_lich')
       ORDER BY CASE q.trang_thai WHEN 'cho_xep_lich' THEN 0 ELSE 1 END,
                q.created_at ASC, c.ten ASC`,
      [req.khoi],
    );
    res.json(rows);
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
      const [[branch]] = await db.execute(
        'SELECT id FROM chi_doan WHERE id=? AND khoi=?',
        [id, req.khoi],
      );
      if (!branch) return loi(res, 404, 'Không tìm thấy chi đoàn');
      await db.execute(
        'UPDATE chi_doan SET ten=?, bi_thu=?, ma=?, si_so=? WHERE id=? AND khoi=?',
        [ten, biThu, ma, siSo, id, req.khoi],
      );
      res.json({ ok: true });
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') {
        return loi(res, 409, 'Tên chi đoàn hoặc mã nội bộ bị trùng với chi đoàn khác');
      }
      throw e;
    }
  });

  async function resolveDirectLocationInput(rawInput) {
    let targetInput = rawInput;
    let placeLabel = '';
    let isShort = false;

    if (isShortMapUrl(rawInput)) {
      isShort = true;
      let resolved = null;
      try {
        resolved = await resolveShortMapUrl(rawInput);
      } catch {
        resolved = null;
      }
      if (!resolved?.coords) {
        return {
          error: 'Chưa giải mã được link rút gọn Google Maps này. Vui lòng thử mở link trên trình duyệt rồi dán link đầy đủ hoặc tọa độ (ví dụ 16.47244, 107.58864).',
        };
      }
      targetInput = resolved.url;
      placeLabel = resolved.placeLabel || '';
    }

    const coords = parseMapLocationInput(targetInput);
    if (!coords) return null;

    if (!placeLabel) placeLabel = extractGoogleMapsPlaceLabel(targetInput);
    let displayName = placeLabel;
    let source = isShort || /google\.com\/maps|maps\.google\./i.test(targetInput) ? 'google' : 'coords';

    if (!displayName) {
      try {
        const found = await reverseGeocode(coords.lat, coords.lng);
        displayName = found?.displayName || '';
        if (found?.source) source = found.source;
      } catch {
        displayName = '';
      }
    }

    const label = displayName || `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`;
    return {
      lat: coords.lat,
      lng: coords.lng,
      displayName: label,
      source,
    };
  }

  // 3. Activities management + Address geocoding helper
  router.get('/geocode', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 3) return loi(res, 400, 'Vui lòng nhập địa chỉ, tọa độ hoặc dán link Google Maps');

    const direct = await resolveDirectLocationInput(q);
    if (direct?.error) return loi(res, 400, direct.error);
    if (direct) {
      return res.json({
        directPin: true,
        query: q,
        hasHouseNumber: false,
        fallbackUsed: false,
        source: direct.source,
        lat: direct.lat,
        lng: direct.lng,
        displayName: direct.displayName,
        results: [{
          lat: direct.lat,
          lng: direct.lng,
          title: direct.displayName,
          displayName: direct.displayName,
          exactHouseNumber: true,
          inHue: true,
          source: direct.source,
        }],
      });
    }

    const data = await searchAddressCandidates(q);
    if (!data.results.length) {
      return loi(
        res,
        404,
        'Chưa tìm thấy địa chỉ phù hợp. Bạn có thể bấm "Mở Google Maps", copy link (kể cả link chia sẻ maps.app.goo.gl) hoặc tọa độ rồi dán thẳng vào ô này.',
      );
    }
    const first = data.results[0];
    res.json({
      ...data,
      lat: first.lat,
      lng: first.lng,
      displayName: first.displayName,
    });
  });

  router.get('/geocode/parse', async (req, res) => {
    const raw = String(req.query.value ?? '').trim();
    const direct = await resolveDirectLocationInput(raw);
    if (direct?.error) return loi(res, 400, direct.error);
    if (!direct) {
      return loi(
        res,
        400,
        'Chưa đọc được tọa độ. Hãy dán tọa độ (ví dụ 16.47244, 107.58864) hoặc link Google Maps.',
      );
    }
    res.json(direct);
  });

  router.get('/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
      return loi(res, 400, 'Tọa độ GPS không hợp lệ');
    }
    const found = await reverseGeocode(lat, lng);
    if (!found) return loi(res, 404, 'Chưa tìm được địa chỉ cho vị trí này');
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
      WHERE h.khoi=?
      GROUP BY h.id
      ORDER BY h.gio_dong DESC, h.id DESC
    `, [req.khoi]);

    const [assigns] = await db.execute(
      `SELECT x.hoat_dong_id AS h, x.chi_doan_id AS c
       FROM hoat_dong_chi_doan x JOIN hoat_dong h ON h.id=x.hoat_dong_id
       WHERE h.khoi=?`,
      [req.khoi],
    );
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

  router.get('/hoat-dong/:id/qr', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return loi(res, 400, 'Mã hoạt động không hợp lệ');
    if (!process.env.JWT_SECRET) throw new Error('Thiếu JWT_SECRET trong biến môi trường');
    const [[activity]] = await db.execute(
      `SELECT id, lat, lng, ${ms('gio_dong')} AS gioDongMs,
              ${phaExpr('gio_mo', 'gio_dong')} AS pha
       FROM hoat_dong WHERE id=? AND khoi=?`,
      [id, req.khoi],
    );
    if (!activity) return loi(res, 404, 'Không tìm thấy hoạt động');
    if (activity.lat == null || activity.lng == null) {
      return loi(res, 409, 'Hãy ghim vị trí GPS cho hoạt động trước khi tạo QR');
    }
    if (activity.pha === 'da_dong') return loi(res, 409, 'Hoạt động đã đóng, không thể tạo QR điểm danh');

    const expiresIn = Math.ceil(Number(activity.gioDongMs) / 1000) + 300 - Math.floor(Date.now() / 1000);
    if (expiresIn <= 0) return loi(res, 409, 'Hoạt động đã đóng, không thể tạo QR điểm danh');
    const ticket = jwt.sign(
      { purpose: 'public-attendance', activityId: id },
      process.env.JWT_SECRET,
      { expiresIn },
    );
    res.json({ ticket, activityId: id, expiresAt: Number(activity.gioDongMs) + 5 * 60 * 1000 });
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
    const rawDiemCoMat = String(body?.diemCoMat ?? '').trim();
    const diemCoMat = loai === 'dac_thu' ? Number(rawDiemCoMat) : pts.coMat;
    const diemVang = loai === 'dac_thu' ? 0 : pts.vang;

    if (!ten || ten.length > 500) return { err: 'Vui lòng nhập tên hoạt động (tối đa 500 ký tự)' };
    if (diaChi && diaChi.length > 500) return { err: 'Địa chỉ tối đa 500 ký tự' };
    if (!['chung', 'rieng', 'dac_thu', 'khac'].includes(loai)) return { err: 'Loại hoạt động không hợp lệ' };
    if (!gioMo || !gioDong) return { err: 'Vui lòng chọn đầy đủ giờ mở và giờ đóng' };
    if (gioDong <= gioMo) return { err: 'Giờ đóng phải sau giờ mở' };
    if (loai === 'dac_thu' && (!rawDiemCoMat || !Number.isSafeInteger(diemCoMat) || diemCoMat < 1 || diemCoMat > 2147483647)) {
      return { err: 'Điểm cộng hoạt động đặc thù phải là số nguyên từ 1 đến 2147483647' };
    }
    if ((lat === null) !== (lng === null)) return { err: 'Vị trí ghim trên bản đồ không hợp lệ' };
    if (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) return { err: 'Vĩ độ không hợp lệ' };
    if (lng !== null && (!Number.isFinite(lng) || Math.abs(lng) > 180)) return { err: 'Kinh độ không hợp lệ' };
    if (loai !== 'chung' && chiDoanIds.length === 0) {
      return { err: 'Vui lòng chọn ít nhất 1 chi đoàn cho hoạt động đặc thù/khác' };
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
        diemCoMat,
        diemVang,
        chiDoanIds,
      },
    };
  }

  router.post('/hoat-dong', async (req, res) => {
    const v = validateActivityBody(req.body);
    if (v.err) return loi(res, 400, v.err);
    const d = v.data;

    const lat = d.lat;
    const lng = d.lng;
    const geocoded = lat != null && lng != null;

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      if (d.loai !== 'chung' && !(await branchIdsBelongToBlock(conn, d.chiDoanIds, req.khoi))) {
        await conn.rollback();
        return loi(res, 404, 'Có chi đoàn không thuộc khối đã chọn');
      }
      const [ins] = await conn.execute(
        `INSERT INTO hoat_dong (khoi, ten, loai, gio_mo, gio_dong, dia_chi, lat, lng, ban_kinh, diem_co_mat, diem_vang)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        [req.khoi, d.ten, d.loai, d.gioMo, d.gioDong, d.diaChi, lat, lng, d.banKinh, d.diemCoMat, d.diemVang],
      );
      const id = ins.insertId;

      if (d.loai === 'chung') {
        await conn.execute(
          'INSERT INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) SELECT ?, id FROM chi_doan WHERE khoi=?',
          [id, req.khoi],
        );
      } else {
        for (const cdId of d.chiDoanIds) {
          await conn.execute(
            'INSERT IGNORE INTO hoat_dong_chi_doan (hoat_dong_id, chi_doan_id) VALUES (?,?)',
            [id, cdId],
          );
        }
      }

      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan q
         JOIN hoat_dong_chi_doan x
           ON x.chi_doan_id=q.chi_doan_id AND x.hoat_dong_id=?
         JOIN chi_doan c ON c.id=x.chi_doan_id AND c.khoi=?
         SET q.trang_thai='da_xep_lich', q.hoat_dong_id=?, q.updated_at=${VN_NOW}
         WHERE q.trang_thai='cho_xep_lich'`,
        [id, req.khoi, id],
      );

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

    const lat = d.lat;
    const lng = d.lng;
    const geocoded = lat != null && lng != null;

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[currentActivity]] = await conn.execute(
        'SELECT loai FROM hoat_dong WHERE id=? AND khoi=? FOR UPDATE',
        [id, req.khoi],
      );
      if (!currentActivity) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      if (d.loai !== 'chung' && !(await branchIdsBelongToBlock(conn, d.chiDoanIds, req.khoi))) {
        await conn.rollback();
        return loi(res, 404, 'Có chi đoàn không thuộc khối đã chọn');
      }
      if (currentActivity.loai !== d.loai) {
        const [[manualAttendance]] = await conn.execute(
          `SELECT chi_doan_id
           FROM admin_diem_danh_thay
           WHERE hoat_dong_id=?
           LIMIT 1
           FOR UPDATE`,
          [id],
        );
        if (manualAttendance) {
          await conn.rollback();
          return loi(res, 409, 'Hãy hoàn tác lượt admin ghi nhận có mặt trước khi đổi loại hoạt động');
        }
      }
      const [upd] = await conn.execute(
        `UPDATE hoat_dong
         SET ten=?, loai=?, gio_mo=?, gio_dong=?, dia_chi=?, lat=?, lng=?, diem_co_mat=?, diem_vang=?
         WHERE id=? AND khoi=?`,
        [d.ten, d.loai, d.gioMo, d.gioDong, d.diaChi, lat, lng, d.diemCoMat, d.diemVang, id, req.khoi],
      );
      let targetIds = d.chiDoanIds;
      if (d.loai === 'chung') {
        const [allCd] = await conn.execute('SELECT id FROM chi_doan WHERE khoi=?', [req.khoi]);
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
      const [manualAttendanceRows] = await conn.execute(
        'SELECT chi_doan_id AS cid FROM admin_diem_danh_thay WHERE hoat_dong_id=?',
        [id],
      );
      for (const row of manualAttendanceRows) submittedSet.add(row.cid);
      const [makeupRows] = await conn.execute(
        `SELECT DISTINCT chi_doan_id AS cid
         FROM dang_ky_bu
         WHERE hoat_dong_bu_id=? AND trang_thai='da_duyet'`,
        [id],
      );
      const makeupSet = new Set(makeupRows.map(x => x.cid));
      const keptWithData = [];
      const keptForMakeup = [];
      for (const row of existingAssigns) {
        if (!targetSet.has(row.cid)) {
          if (submittedSet.has(row.cid)) {
            keptWithData.push(row.cid);
          } else if (makeupSet.has(row.cid)) {
            keptForMakeup.push(row.cid);
          } else {
            await conn.execute(
              `UPDATE dang_ky_bu_chi_doan
               SET trang_thai='cho_xep_lich', hoat_dong_id=NULL, completed_at=NULL, updated_at=${VN_NOW}
               WHERE hoat_dong_id=? AND chi_doan_id=? AND trang_thai='da_xep_lich'`,
              [id, row.cid],
            );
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

      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan q
         JOIN hoat_dong_chi_doan x
           ON x.chi_doan_id=q.chi_doan_id AND x.hoat_dong_id=?
         JOIN chi_doan c ON c.id=x.chi_doan_id AND c.khoi=?
         SET q.trang_thai='da_xep_lich', q.hoat_dong_id=?, q.updated_at=${VN_NOW}
         WHERE q.trang_thai='cho_xep_lich'`,
        [id, req.khoi, id],
      );

      await conn.commit();
      res.json({ ok: true, keptWithData: keptWithData.length, keptForMakeup: keptForMakeup.length, geocoded });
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
      const [[activity]] = await conn.execute(
        'SELECT id FROM hoat_dong WHERE id=? AND khoi=? FOR UPDATE',
        [id, req.khoi],
      );
      if (!activity) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      const [imgs] = await conn.execute('SELECT anh FROM diem_danh WHERE hoat_dong_id=?', [id]);
      filesToDelete = imgs.map(x => x.anh).filter(Boolean);
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='cho_xep_lich', hoat_dong_id=NULL, completed_at=NULL, updated_at=${VN_NOW}
         WHERE hoat_dong_id=? AND trang_thai IN ('da_xep_lich', 'hoan_tat')`,
        [id],
      );
      await conn.execute('DELETE FROM admin_diem_danh_thay WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM diem_danh_canh_bao WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM diem_danh_thiet_bi_lock WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM diem_danh_ip_lock WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM diem_danh WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM hoat_dong_chi_doan WHERE hoat_dong_id=?', [id]);
      await conn.execute('DELETE FROM hoat_dong WHERE id=? AND khoi=?', [id, req.khoi]);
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
       FROM hoat_dong WHERE id=? AND khoi=?`,
      [id, req.khoi],
    );
    if (!act) return loi(res, 404, 'Không tìm thấy hoạt động');

    const [rows] = await db.execute(
      `SELECT c.id AS chiDoanId, c.ten, c.bi_thu AS biThu, c.si_so AS siSo,
              d.id AS diemDanhId, ${fmt('d.thoi_gian')} AS thoiGian,
              d.trang_thai AS trangThai, d.so_co_mat AS soCoMat,
              d.khoang_cach AS khoangCach, d.do_chinh_xac AS doChinhXac,
              d.lat, d.lng, (d.anh IS NOT NULL AND d.anh <> '') AS coAnh,
              EXISTS (
                SELECT 1 FROM dang_ky_bu dk
                WHERE dk.hoat_dong_bu_id=x.hoat_dong_id
                  AND dk.chi_doan_id=x.chi_doan_id
                  AND dk.trang_thai='da_duyet'
              ) AS diBu,
              EXISTS (
                SELECT 1 FROM admin_diem_danh_thay adt
                WHERE adt.hoat_dong_id=x.hoat_dong_id
                  AND adt.chi_doan_id=x.chi_doan_id
              ) AS adminAttendance,
              x.diem_dieu_chinh AS diemDieuChinh
       FROM hoat_dong_chi_doan x
       JOIN chi_doan c ON c.id = x.chi_doan_id AND c.khoi=?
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
      [req.khoi, id],
    );

    const chiDoans = rows.map(r => ({
      ...r,
      coAnh: Boolean(r.coAnh),
      diBu: Boolean(r.diBu),
      adminAttendance: Boolean(r.adminAttendance),
      tinhTrang: r.adminAttendance
        ? 'admin_ghi_nhan'
        : r.trangThai || (act.pha === 'sap_mo' ? 'sap_mo' : act.pha === 'da_dong' ? 'vang' : 'chua_gui'),
    }));

    const [alertRows] = await db.execute(
      `SELECT cb.id, cb.loai, cb.so_lan AS soLan,
              ${fmt('cb.updated_at')} AS updatedAt,
              cb.chi_doan_nguon_id AS nguonId, s.ten AS nguonTen,
              cb.chi_doan_dich_id AS dichId, t.ten AS dichTen
       FROM diem_danh_canh_bao cb
       JOIN chi_doan s ON s.id = cb.chi_doan_nguon_id AND s.khoi=?
       JOIN chi_doan t ON t.id = cb.chi_doan_dich_id AND t.khoi=?
       WHERE cb.hoat_dong_id=?
       ORDER BY cb.updated_at DESC, cb.id DESC`,
      [req.khoi, req.khoi, id],
    );

    const alerts = alertRows.map(a => ({
      ...a,
      soLan: Number(a.soLan || 1),
      message: a.loai === 'trung_ip'
        ? `Chi đoàn ${a.nguonTen} và Chi đoàn ${a.dichTen} dùng chung mạng / hotspot 4G`
        : `Chi đoàn ${a.nguonTen} điểm danh dùm Chi đoàn ${a.dichTen}`,
    }));

    res.json({ activity: act, chiDoans, alerts });
  });

  router.delete('/hoat-dong/:id/canh-bao/:alertId', async (req, res) => {
    const activityId = Number(req.params.id);
    const alertId = Number(req.params.alertId);
    if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(alertId) || alertId <= 0) {
      return loi(res, 400, 'Mã hoạt động hoặc cảnh báo không hợp lệ');
    }
    const [[activity]] = await db.execute(
      'SELECT id FROM hoat_dong WHERE id=? AND khoi=?',
      [activityId, req.khoi],
    );
    if (!activity) return loi(res, 404, 'Không tìm thấy hoạt động');
    const [deleted] = await db.execute(
      'DELETE FROM diem_danh_canh_bao WHERE id=? AND hoat_dong_id=?',
      [alertId, activityId],
    );
    if (deleted.affectedRows === 0) return loi(res, 404, 'Không tìm thấy cảnh báo để xóa');
    res.json({ ok: true });
  });

  router.delete('/hoat-dong/:id/canh-bao', async (req, res) => {
    const activityId = Number(req.params.id);
    if (!Number.isInteger(activityId) || activityId <= 0) {
      return loi(res, 400, 'Mã hoạt động không hợp lệ');
    }
    const loai = req.query.loai ? String(req.query.loai) : null;
    if (loai && !['trung_thiet_bi', 'trung_ip'].includes(loai)) {
      return loi(res, 400, 'Loại cảnh báo không hợp lệ');
    }
    const [[activity]] = await db.execute(
      'SELECT id FROM hoat_dong WHERE id=? AND khoi=?',
      [activityId, req.khoi],
    );
    if (!activity) return loi(res, 404, 'Không tìm thấy hoạt động');
    if (loai) {
      await db.execute(
        'DELETE FROM diem_danh_canh_bao WHERE hoat_dong_id=? AND loai=?',
        [activityId, loai],
      );
    } else {
      await db.execute(
        'DELETE FROM diem_danh_canh_bao WHERE hoat_dong_id=?',
        [activityId],
      );
    }
    res.json({ ok: true });
  });

  router.delete('/hoat-dong/:id/chi-doan/:chiDoanId/diem-danh', async (req, res) => {
    const activityId = Number(req.params.id);
    const branchId = Number(req.params.chiDoanId);
    if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(branchId) || branchId <= 0) {
      return loi(res, 400, 'Mã hoạt động hoặc chi đoàn không hợp lệ');
    }

    const conn = await db.getConnection();
    let photoToDelete = null;
    try {
      await conn.beginTransaction();
      const [[activity]] = await conn.execute(
        'SELECT id FROM hoat_dong WHERE id=? AND khoi=? FOR UPDATE',
        [activityId, req.khoi],
      );
      if (!activity) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      const [[existing]] = await conn.execute(
        'SELECT id, anh FROM diem_danh WHERE hoat_dong_id=? AND chi_doan_id=? FOR UPDATE',
        [activityId, branchId],
      );
      if (!existing) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy lượt điểm danh để hủy');
      }
      photoToDelete = existing.anh || null;
      await conn.execute('DELETE FROM diem_danh WHERE id=?', [existing.id]);
      await conn.execute(
        'DELETE FROM diem_danh_thiet_bi_lock WHERE hoat_dong_id=? AND chi_doan_id=?',
        [activityId, branchId],
      );
      await conn.execute(
        'DELETE FROM diem_danh_ip_lock WHERE hoat_dong_id=? AND chi_doan_id=?',
        [activityId, branchId],
      );
      await conn.execute(
        'DELETE FROM diem_danh_canh_bao WHERE hoat_dong_id=? AND chi_doan_nguon_id=?',
        [activityId, branchId],
      );
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='da_xep_lich', completed_at=NULL, updated_at=${VN_NOW}
         WHERE chi_doan_id=? AND hoat_dong_id=? AND trang_thai='hoan_tat'
           AND NOT EXISTS (
             SELECT 1 FROM admin_diem_danh_thay adt
             WHERE adt.hoat_dong_id=? AND adt.chi_doan_id=?
           )`,
        [branchId, activityId, activityId, branchId],
      );
      await conn.commit();
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
    if (photoToDelete) await safeUnlink(photoToDelete);
    res.json({ ok: true });
  });

  router.post('/hoat-dong/:id/chi-doan/:chiDoanId/ghi-nhan-co-mat', async (req, res) => {
    const activityId = Number(req.params.id);
    const branchId = Number(req.params.chiDoanId);
    if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(branchId) || branchId <= 0) {
      return loi(res, 400, 'Mã hoạt động hoặc chi đoàn không hợp lệ');
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[activity]] = await conn.execute(
        `SELECT id, loai, ${phaExpr('gio_mo', 'gio_dong')} AS pha
         FROM hoat_dong
         WHERE id=? AND khoi=?
         FOR UPDATE`,
        [activityId, req.khoi],
      );
      if (!activity) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      if (!['chung', 'rieng'].includes(activity.loai)) {
        await conn.rollback();
        return loi(res, 400, 'Chỉ hỗ trợ ghi nhận có mặt thay cho hoạt động chung và riêng');
      }
      if (activity.pha === 'sap_mo') {
        await conn.rollback();
        return loi(res, 409, 'Chỉ có thể ghi nhận có mặt khi hoạt động đã mở');
      }

      const [[assignment]] = await conn.execute(
        `SELECT hoat_dong_id
         FROM hoat_dong_chi_doan x
         JOIN chi_doan c ON c.id=x.chi_doan_id
         WHERE x.hoat_dong_id=? AND x.chi_doan_id=? AND c.khoi=?
         FOR UPDATE`,
        [activityId, branchId, req.khoi],
      );
      if (!assignment) {
        await conn.rollback();
        return loi(res, 404, 'Chi đoàn không thuộc hoạt động này');
      }

      const [[attendance]] = await conn.execute(
        `SELECT trang_thai
         FROM diem_danh
         WHERE hoat_dong_id=? AND chi_doan_id=?
         FOR UPDATE`,
        [activityId, branchId],
      );
      if (attendance && attendance.trang_thai !== 'tu_choi') {
        await conn.rollback();
        return loi(res, 409, 'Chi đoàn đã có lượt điểm danh; không thể ghi nhận bù thêm');
      }

      const [[existing]] = await conn.execute(
        `SELECT hoat_dong_id
         FROM admin_diem_danh_thay
         WHERE hoat_dong_id=? AND chi_doan_id=?
         FOR UPDATE`,
        [activityId, branchId],
      );
      if (existing) {
        await conn.rollback();
        return loi(res, 409, 'Admin đã ghi nhận chi đoàn có mặt cho hoạt động này');
      }

      await conn.execute(
        `INSERT INTO admin_diem_danh_thay (hoat_dong_id, chi_doan_id, admin_tai_khoan_id)
         VALUES (?,?,?)`,
        [activityId, branchId, req.admin.id],
      );
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='hoan_tat', completed_at=${VN_NOW}, updated_at=${VN_NOW}
         WHERE chi_doan_id=? AND hoat_dong_id=? AND trang_thai='da_xep_lich'`,
        [branchId, activityId],
      );
      await conn.commit();
      res.status(201).json({ ok: true });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  router.delete('/hoat-dong/:id/chi-doan/:chiDoanId/ghi-nhan-co-mat', async (req, res) => {
    const activityId = Number(req.params.id);
    const branchId = Number(req.params.chiDoanId);
    if (!Number.isInteger(activityId) || activityId <= 0 || !Number.isInteger(branchId) || branchId <= 0) {
      return loi(res, 400, 'Mã hoạt động hoặc chi đoàn không hợp lệ');
    }

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [[activity]] = await conn.execute(
        'SELECT id FROM hoat_dong WHERE id=? AND khoi=? FOR UPDATE',
        [activityId, req.khoi],
      );
      if (!activity) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy hoạt động');
      }
      const [deleted] = await conn.execute(
        'DELETE FROM admin_diem_danh_thay WHERE hoat_dong_id=? AND chi_doan_id=?',
        [activityId, branchId],
      );
      if (deleted.affectedRows === 0) {
        await conn.rollback();
        return loi(res, 404, 'Không tìm thấy lượt admin ghi nhận có mặt để hoàn tác');
      }
      await conn.execute(
        `UPDATE dang_ky_bu_chi_doan
         SET trang_thai='da_xep_lich', completed_at=NULL, updated_at=${VN_NOW}
         WHERE chi_doan_id=? AND hoat_dong_id=? AND trang_thai='hoan_tat'
           AND NOT EXISTS (
             SELECT 1 FROM diem_danh d
             WHERE d.hoat_dong_id=? AND d.chi_doan_id=? AND d.trang_thai='hop_le'
           )`,
        [branchId, activityId, activityId, branchId],
      );
      await conn.commit();
      res.json({ ok: true });
    } catch (e) {
      await conn.rollback();
      throw e;
    } finally {
      conn.release();
    }
  });

  // 7. Statistics (3 Leaderboards) & 1-sheet Excel Export
  router.get('/thong-ke', async (req, res) => {
    if (req.query.loai === 'chung' || req.query.loai === 'rieng' || req.query.loai === 'dac_thu') {
      const board = await computeLeaderboard(db, req.query.loai, fmt, ms, null, null, req.khoi);
      return res.json(board);
    }
    const [chung, rieng, dacThu] = await Promise.all([
      computeLeaderboard(db, 'chung', fmt, ms, null, null, req.khoi),
      computeLeaderboard(db, 'rieng', fmt, ms, null, null, req.khoi),
      computeLeaderboard(db, 'dac_thu', fmt, ms, null, null, req.khoi),
    ]);
    res.json({ chung, rieng, dacThu });
  });

  router.get('/export-excel', async (req, res) => {
    const selectedType = String(req.query.loai || 'chung');
    const boardTypes = selectedType === 'all'
      ? ['chung', 'rieng', 'dac_thu']
      : ['chung', 'rieng', 'dac_thu'].includes(selectedType)
      ? [selectedType]
      : null;
    if (!boardTypes) return loi(res, 400, 'Bảng xếp hạng không hợp lệ');

    const range = parseExportRange(req.query);
    if (range.error) return loi(res, 400, range.error);

    const boards = await Promise.all(
      boardTypes.map(type => computeLeaderboard(db, type, fmt, ms, null, range.period, req.khoi)),
    );
    const wb = XLSX.utils.book_new();
    const typeLabels = {
      chung: 'Hoạt động chung',
      rieng: 'Hoạt động riêng',
      dac_thu: 'Hoạt động đặc thù',
    };
    const summaryRows = [];
    const detailRows = [];

    for (const board of boards) {
      for (const row of board.rows) {
        const assignedActivities = board.activities.filter(
          activity => row.cells[activity.id]?.status !== 'khong_yc',
        );
        summaryRows.push({
          'Bảng điểm': typeLabels[board.loai],
          'Hạng': row.hang,
          'Chi đoàn': row.ten,
          'Hoạt động được giao': assignedActivities.length,
          'Có mặt': row.soCoMat,
          'Vắng': row.soVang,
          'Chờ duyệt': row.soChoDuyet,
          'Đi bù': row.soDaBu,
          'Tổng điểm': row.tongDiem,
          'Cảnh cáo': row.canhCao ? `Vắng ${row.vangLienTiep} hoạt động chung liên tiếp` : '',
        });
        for (const activity of assignedActivities) {
          const cell = row.cells[activity.id];
          detailRows.push({
            'Bảng điểm': typeLabels[board.loai],
            'Hạng': row.hang,
            'Chi đoàn': row.ten,
            'Hoạt động': activity.ten,
            'Thời gian mở': activity.gioMo,
            'Kết quả': cell.excelText ?? cell.label,
            'Điểm': cell.diem,
          });
        }
      }
    }

    const summarySheet = XLSX.utils.aoa_to_sheet([
      [`Kỳ thống kê: ${range.label}`],
      [`Bảng xếp hạng: ${selectedType === 'all' ? 'Cả ba bảng' : typeLabels[selectedType]}`],
      [],
    ]);
    XLSX.utils.sheet_add_json(
      summarySheet,
      summaryRows.length ? summaryRows : [{ 'Thông báo': 'Chưa có dữ liệu' }],
      { origin: 'A4' },
    );
    summarySheet['!cols'] = [
      { wch: 22 }, { wch: 7 }, { wch: 28 }, { wch: 20 }, { wch: 10 },
      { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 13 }, { wch: 38 },
    ];
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Tổng hợp');

    const detailSheet = XLSX.utils.json_to_sheet(
      detailRows.length ? detailRows : [{ 'Thông báo': 'Không có hoạt động được giao trong kỳ' }],
    );
    detailSheet['!cols'] = [
      { wch: 22 }, { wch: 7 }, { wch: 28 }, { wch: 42 },
      { wch: 22 }, { wch: 30 }, { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, detailSheet, 'Chi tiết hoạt động');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const dateStr = vnDateString();
    const typeSlug = selectedType === 'all' ? 'tat-ca-bang' : `bxh-${selectedType}`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="thong-ke-${typeSlug}-${range.slug}-phu-xuan-${dateStr}.xlsx"`,
    );
    res.send(buf);
  });

  return router;
}
