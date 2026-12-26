import { phaExpr } from './time.js';

export const POINTS_BY_TYPE = {
  chung: { coMat: 4, vang: -4 },
  rieng: { coMat: 2, vang: -2 },
  khac: { coMat: 0, vang: 0 },
};

export function normalizeBoardType(raw) {
  return raw === 'rieng' ? 'rieng' : 'chung';
}

export async function computeLeaderboard(db, loaiRaw, fmt, ms, myChiDoanId = null) {
  const loai = normalizeBoardType(loaiRaw);
  const { coMat: coMatPts, vang: vangPts } = POINTS_BY_TYPE[loai];

  const [branches] = await db.execute(
    'SELECT id, ten, bi_thu AS biThu, si_so AS siSo FROM chi_doan ORDER BY ten ASC, id ASC',
  );

  const [allActs] = await db.execute(
    `SELECT id, ten, loai, dia_chi AS diaChi,
            ${fmt('gio_mo')} AS gioMo, ${fmt('gio_dong')} AS gioDong,
            ${ms('gio_mo')} AS gioMoMs, ${ms('gio_dong')} AS gioDongMs,
            ${phaExpr('gio_mo', 'gio_dong')} AS pha
     FROM hoat_dong
     ORDER BY gio_mo ASC, id ASC`,
  );

  const activities = allActs.filter(a => a.loai === loai);
  const actAllMap = new Map(allActs.map(a => [a.id, a]));

  const [assigns] = await db.execute(
    'SELECT hoat_dong_id AS hoatDongId, chi_doan_id AS chiDoanId, diem_dieu_chinh AS diemDieuChinh FROM hoat_dong_chi_doan',
  );
  const [records] = await db.execute(
    `SELECT id, hoat_dong_id AS hoatDongId, chi_doan_id AS chiDoanId,
            trang_thai AS trangThai, so_co_mat AS soCoMat
     FROM diem_danh`,
  );
  const [makeups] = await db.execute(
    `SELECT id, hoat_dong_goc_id AS gocId, hoat_dong_bu_id AS buId,
            chi_doan_id AS chiDoanId, ghi_chu AS ghiChu,
            trang_thai AS trangThai, ly_do_tu_choi AS lyDoTuChoi
     FROM dang_ky_bu`,
  );

  const assignMap = new Map();
  for (const x of assigns) assignMap.set(`${x.hoatDongId}:${x.chiDoanId}`, x);

  const recMap = new Map();
  for (const r of records) recMap.set(`${r.hoatDongId}:${r.chiDoanId}`, r);

  const makeupByGoc = new Map();
  const approvedBuSlotMap = new Map();
  for (const m of makeups) {
    makeupByGoc.set(`${m.gocId}:${m.chiDoanId}`, m);
    if (m.trangThai === 'da_duyet') {
      approvedBuSlotMap.set(`${m.buId}:${m.chiDoanId}`, m);
    }
  }

  const rows = branches.map(b => {
    const cells = {};
    let soCoMat = 0;
    let soVang = 0;
    let soChoDuyet = 0;
    let soDaBu = 0;
    let tongDiem = 0;
    let streak = 0;

    for (const a of activities) {
      const key = `${a.id}:${b.id}`;
      const asg = assignMap.get(key);
      if (!asg) {
        cells[a.id] = { status: 'khong_yc', diem: 0, label: '–', excelText: '–' };
        continue;
      }

      // If this branch is only attending this activity as an approved make-up slot for another activity,
      // don't double-count points here (points are credited on the original missed activity).
      const asBuSlot = approvedBuSlotMap.get(key);
      if (loai === 'rieng' && asBuSlot && asBuSlot.gocId !== a.id) {
        const gocAct = actAllMap.get(asBuSlot.gocId);
        cells[a.id] = {
          status: 'di_bu_slot',
          diem: 0,
          label: 'Đi bù',
          excelText: 'Đi bù',
          note: gocAct ? `Đi bù cho: ${gocAct.ten}` : 'Lượt đi bù',
        };
        continue;
      }

      const rec = recMap.get(key);
      const dkb = loai === 'rieng' ? makeupByGoc.get(key) : null;
      let cell;

      if (rec?.trangThai === 'hop_le') {
        cell = {
          status: 'hop_le',
          diem: coMatPts,
          label: `+${coMatPts}`,
          excelText: `+${coMatPts}`,
        };
        soCoMat += 1;
        if (loai === 'chung') streak = 0;
      } else if (loai === 'rieng' && dkb?.trangThai === 'da_duyet') {
        const buRec = recMap.get(`${dkb.buId}:${b.id}`);
        const buAct = actAllMap.get(dkb.buId);
        if (buRec?.trangThai === 'hop_le') {
          cell = {
            status: 'da_bu',
            diem: coMatPts,
            label: `+${coMatPts} (Bù)`,
            excelText: `+${coMatPts} (Bù)`,
            note: buAct ? `Đã bù tại: ${buAct.ten}` : '',
          };
          soCoMat += 1;
          soDaBu += 1;
        } else if (buRec?.trangThai === 'cho_duyet') {
          cell = {
            status: 'cho_duyet',
            diem: 0,
            label: 'Chờ duyệt bù',
            excelText: 'Chờ duyệt bù',
            note: buAct ? `Chờ duyệt tại: ${buAct.ten}` : '',
          };
          soChoDuyet += 1;
        } else if (buAct && buAct.pha !== 'da_dong') {
          cell = {
            status: 'duyet_bu',
            diem: 0,
            label: 'Đã duyệt bù',
            excelText: 'Đã duyệt bù',
            note: `Sẽ đi bù: ${buAct.ten}`,
          };
        } else {
          cell = {
            status: 'vang',
            diem: vangPts,
            label: `${vangPts}`,
            excelText: `${vangPts}`,
            note: 'Chưa tham gia buổi đi bù đã duyệt',
          };
          soVang += 1;
        }
      } else if (rec?.trangThai === 'cho_duyet') {
        cell = {
          status: 'cho_duyet',
          diem: 0,
          label: 'Chờ duyệt',
          excelText: 'Chờ duyệt',
        };
        soChoDuyet += 1;
      } else if (a.pha === 'da_dong') {
        const isRej = rec?.trangThai === 'tu_choi';
        cell = {
          status: isRej ? 'tu_choi' : 'vang',
          diem: vangPts,
          label: `${vangPts}`,
          excelText: `${vangPts}`,
          note: dkb?.trangThai === 'cho_duyet' ? 'Đang chờ duyệt đăng kí đi bù' : undefined,
        };
        soVang += 1;
        if (loai === 'chung') streak += 1;
      } else if (a.pha === 'dang_mo') {
        cell = {
          status: rec?.trangThai === 'tu_choi' ? 'tu_choi' : 'chua_gui',
          diem: 0,
          label: rec?.trangThai === 'tu_choi' ? 'Gửi lại' : '…',
          excelText: rec?.trangThai === 'tu_choi' ? 'Từ chối (gửi lại)' : 'Chưa gửi',
        };
      } else {
        cell = {
          status: 'sap_mo',
          diem: 0,
          label: '○',
          excelText: 'Sắp mở',
        };
      }

      if (asg.diemDieuChinh != null) {
        const override = Number(asg.diemDieuChinh);
        cell.diem = override;
        cell.label = override > 0 ? `+${override}` : `${override}`;
        cell.excelText = cell.label;
      }

      tongDiem += cell.diem;
      cells[a.id] = cell;
    }

    const vangLienTiep = loai === 'chung' ? streak : 0;
    const canhCao = loai === 'chung' && streak >= 3;

    return {
      chiDoanId: b.id,
      ten: b.ten,
      biThu: b.biThu || '',
      siSo: b.siSo || 0,
      cells,
      soCoMat,
      soVang,
      soChoDuyet,
      soDaBu,
      tongDiem,
      vangLienTiep,
      canhCao,
    };
  });

  rows.sort((a, b) => {
    if (b.tongDiem !== a.tongDiem) return b.tongDiem - a.tongDiem;
    if (b.soCoMat !== a.soCoMat) return b.soCoMat - a.soCoMat;
    if (a.soVang !== b.soVang) return a.soVang - b.soVang;
    return a.ten.localeCompare(b.ten, 'vi');
  });

  let prevKey = null;
  let prevRank = 0;
  rows.forEach((r, idx) => {
    const key = `${r.tongDiem}`;
    if (key === prevKey) {
      r.hang = prevRank;
    } else {
      r.hang = idx + 1;
      prevRank = r.hang;
      prevKey = key;
    }
  });

  const soCanhCao = rows.filter(r => r.canhCao).length;

  return {
    loai,
    diemCoMat: coMatPts,
    diemVang: vangPts,
    myChiDoanId: myChiDoanId || null,
    soCanhCao,
    soHoatDong: activities.length,
    soHoatDongDaDong: activities.filter(a => a.pha === 'da_dong').length,
    activities: activities.map(a => ({
      id: a.id,
      ten: a.ten,
      loai: a.loai,
      diaChi: a.diaChi || '',
      gioMo: a.gioMo,
      gioDong: a.gioDong,
      pha: a.pha,
    })),
    rows,
  };
}
