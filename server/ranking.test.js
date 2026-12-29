import assert from 'node:assert/strict';
import test from 'node:test';
import { computeLeaderboard } from './ranking.js';

function fakeDb({
  activity,
  activities = [activity],
  record = null,
  records = null,
  assignments = activities,
  makeups = [],
  adminAttendances = [],
}) {
  const rows = [
    [{ id: 1, ten: 'Chi đoàn thử', biThu: '', siSo: 5 }],
    activities,
    assignments.map(item => ({ hoatDongId: item.id, chiDoanId: 1, diemDieuChinh: null })),
    records || (record ? [record] : []),
    makeups,
    adminAttendances,
  ];
  return {
    async execute() {
      return [rows.shift()];
    },
  };
}

test('special leaderboard uses the event attendance points and does not deduct absence points', async () => {
  const activity = {
    id: 10,
    ten: 'Hoạt động đặc thù',
    loai: 'dac_thu',
    diemCoMat: 7,
    diemVang: 0,
    gioMo: '',
    gioDong: '',
    gioMoMs: 0,
    gioDongMs: 0,
    pha: 'da_dong',
  };

  const absent = await computeLeaderboard(fakeDb({ activity }), 'dac_thu', value => value, value => value);
  assert.equal(absent.rows[0].cells[10].diem, 0);
  assert.equal(absent.rows[0].tongDiem, 0);

  const attended = await computeLeaderboard(
    fakeDb({
      activity,
      record: { id: 1, hoatDongId: 10, chiDoanId: 1, trangThai: 'hop_le', soCoMat: 1 },
    }),
    'dac_thu',
    value => value,
    value => value,
  );
  assert.equal(attended.rows[0].cells[10].diem, 7);
  assert.equal(attended.rows[0].tongDiem, 7);
});

test('common leaderboard keeps its existing fixed scoring', async () => {
  const board = await computeLeaderboard(
    fakeDb({
      activity: {
        id: 11,
        ten: 'Hoạt động chung',
        loai: 'chung',
        diemCoMat: 99,
        diemVang: 0,
        gioMo: '',
        gioDong: '',
        gioMoMs: 0,
        gioDongMs: 0,
        pha: 'da_dong',
      },
      record: { id: 1, hoatDongId: 11, chiDoanId: 1, trangThai: 'hop_le', soCoMat: 1 },
    }),
    'chung',
    value => value,
    value => value,
  );

  assert.equal(board.rows[0].cells[11].diem, 4);
});

test('private leaderboard preserves its fixed attendance and absence scoring', async () => {
  const activity = {
    id: 12,
    ten: 'Hoạt động riêng',
    loai: 'rieng',
    diemCoMat: 99,
    diemVang: 99,
    gioMo: '',
    gioDong: '',
    gioMoMs: 0,
    gioDongMs: 0,
    pha: 'da_dong',
  };
  const absent = await computeLeaderboard(fakeDb({ activity }), 'rieng', value => value, value => value);
  assert.equal(absent.rows[0].cells[12].diem, -2);

  const attended = await computeLeaderboard(
    fakeDb({
      activity,
      record: { id: 1, hoatDongId: 12, chiDoanId: 1, trangThai: 'hop_le', soCoMat: 1 },
    }),
    'rieng',
    value => value,
    value => value,
  );
  assert.equal(attended.rows[0].cells[12].diem, 2);
});

test('a special replacement awards its own points and the missed private activity credit', async () => {
  const privateActivity = {
    id: 13,
    ten: 'Hoạt động riêng đã lỡ',
    loai: 'rieng',
    diemCoMat: 2,
    diemVang: -2,
    gioMo: '',
    gioDong: '',
    gioMoMs: 0,
    gioDongMs: 0,
    pha: 'da_dong',
  };
  const specialActivity = {
    id: 14,
    ten: 'Hoạt động đặc thù thay thế',
    loai: 'dac_thu',
    diemCoMat: 8,
    diemVang: 0,
    gioMo: '',
    gioDong: '',
    gioMoMs: 0,
    gioDongMs: 0,
    pha: 'da_dong',
  };
  const dbOptions = {
    activity: privateActivity,
    activities: [privateActivity, specialActivity],
    assignments: [privateActivity, specialActivity],
    records: [{ id: 2, hoatDongId: 14, chiDoanId: 1, trangThai: 'hop_le', soCoMat: 1 }],
    makeups: [{ id: 3, gocId: 13, buId: 14, chiDoanId: 1, trangThai: 'da_duyet' }],
  };

  const privateBoard = await computeLeaderboard(
    fakeDb(dbOptions),
    'rieng',
    value => value,
    value => value,
  );
  const specialBoard = await computeLeaderboard(
    fakeDb(dbOptions),
    'dac_thu',
    value => value,
    value => value,
  );

  assert.equal(privateBoard.rows[0].cells[13].diem, 2);
  assert.equal(specialBoard.rows[0].cells[14].diem, 8);
});

test('admin-recorded attendance applies scoring to common and private activities', async () => {
  for (const [loai, expectedPoints] of [['chung', 4], ['rieng', 2]]) {
    const activity = {
      id: 20,
      ten: `Hoạt động ${loai}`,
      loai,
      diemCoMat: 99,
      diemVang: -99,
      gioMo: '',
      gioDong: '',
      gioMoMs: 0,
      gioDongMs: 0,
      pha: 'da_dong',
    };
    const board = await computeLeaderboard(
      fakeDb({
        activity,
        adminAttendances: [{ hoatDongId: activity.id, chiDoanId: 1 }],
      }),
      loai,
      value => value,
      value => value,
    );

    assert.equal(board.rows[0].cells[activity.id].status, 'admin_ghi_nhan');
    assert.equal(board.rows[0].cells[activity.id].diem, expectedPoints);
  }
});

test('period-filtered ranking only includes activities opened within the date range', async () => {
  const activities = [
    {
      id: 30,
      ten: 'Ngoài kỳ',
      loai: 'chung',
      diemCoMat: 4,
      diemVang: -4,
      gioMo: '',
      gioDong: '',
      gioMoMs: 1000,
      gioDongMs: 1100,
      pha: 'da_dong',
    },
    {
      id: 31,
      ten: 'Trong kỳ',
      loai: 'chung',
      diemCoMat: 4,
      diemVang: -4,
      gioMo: '',
      gioDong: '',
      gioMoMs: 2000,
      gioDongMs: 2100,
      pha: 'da_dong',
    },
  ];
  const board = await computeLeaderboard(
    fakeDb({
      activity: activities[0],
      activities,
      records: [{ id: 1, hoatDongId: 31, chiDoanId: 1, trangThai: 'hop_le', soCoMat: 1 }],
    }),
    'chung',
    value => value,
    value => value,
    null,
    { fromMs: 1500, toExclusiveMs: 2500 },
  );

  assert.equal(board.soHoatDong, 1);
  assert.equal(board.activities[0].id, 31);
  assert.equal(board.rows[0].tongDiem, 4);
  assert.equal(board.rows[0].cells[30], undefined);
});

test('leaderboard contains only branches and activities from the selected block', async () => {
  const branches = [
    { id: 1, ten: 'Chi đoàn Dân cư', biThu: '', siSo: 5, khoi: 'dan_cu' },
    { id: 2, ten: 'Chi đoàn Trường học', biThu: '', siSo: 8, khoi: 'truong_hoc' },
  ];
  const activities = [
    { id: 10, ten: 'Hoạt động Dân cư', loai: 'chung', diemCoMat: 4, diemVang: -4, gioMo: '', gioDong: '', gioMoMs: 1, gioDongMs: 2, pha: 'da_dong', khoi: 'dan_cu' },
    { id: 20, ten: 'Hoạt động Trường học', loai: 'chung', diemCoMat: 4, diemVang: -4, gioMo: '', gioDong: '', gioMoMs: 1, gioDongMs: 2, pha: 'da_dong', khoi: 'truong_hoc' },
  ];
  const db = {
    async execute(query, params = []) {
      const hasBlockScope = /khoi\s*=\s*\?/.test(query);
      const block = hasBlockScope ? params[0] : null;
      const scopedRows = rows => block ? rows.filter(row => row.khoi === block) : rows;
      if (/FROM chi_doan\b/.test(query)) return [scopedRows(branches)];
      if (/FROM hoat_dong\s/.test(query)) return [scopedRows(activities)];
      if (/FROM hoat_dong_chi_doan/.test(query)) {
        return [scopedRows(activities).map(activity => ({
          hoatDongId: activity.id,
          chiDoanId: activity.khoi === 'dan_cu' ? 1 : 2,
          diemDieuChinh: null,
        }))];
      }
      return [[]];
    },
  };

  const board = await computeLeaderboard(
    db,
    'chung',
    value => value,
    value => value,
    null,
    null,
    'truong_hoc',
  );
  assert.deepEqual(board.rows.map(row => row.chiDoanId), [2]);
  assert.deepEqual(board.activities.map(activity => activity.id), [20]);
});
