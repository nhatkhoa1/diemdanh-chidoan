import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { buildLeaderboardSheetAoa, buildLeaderboardWorkbook } from './excelExport.js';

test('buildLeaderboardSheetAoa exports only rank, branch, activities 1..n, and total score', () => {
  const board = {
    loai: 'chung',
    activities: [
      { id: 101, ten: 'Chủ nhật xanh' },
      { id: 102, ten: 'Chủ nhật xanh' },
    ],
    rows: [
      {
        hang: 1,
        ten: 'Chi đoàn A',
        soCoMat: 2,
        soVang: 0,
        soChoDuyet: 0,
        soDaBu: 0,
        tongDiem: 8,
        canhCao: false,
        cells: {
          101: { label: '+4', excelText: '+4' },
          102: { label: '+4 (Admin)', excelText: '+4 (Admin)' },
        },
      },
      {
        hang: 2,
        ten: 'Chi đoàn B',
        soCoMat: 0,
        soVang: 1,
        soChoDuyet: 0,
        soDaBu: 0,
        tongDiem: -4,
        canhCao: true,
        cells: {
          101: { label: '-4', excelText: '-4' },
        },
      },
    ],
  };

  const { sheetName, aoa } = buildLeaderboardSheetAoa(board, '2026-01-01 đến 2026-12-31');
  assert.equal(sheetName, 'Hoạt động chung');
  assert.deepEqual(aoa[3], [
    'Hạng',
    'Chi đoàn',
    'HĐ 1: Chủ nhật xanh',
    'HĐ 2: Chủ nhật xanh',
    'Tổng điểm',
  ]);
  assert.deepEqual(aoa[4], [1, 'Chi đoàn A', '+4', '+4 (Admin)', 8]);
  assert.deepEqual(aoa[5], [2, 'Chi đoàn B', '-4', '–', -4]);
});

test('buildLeaderboardWorkbook creates one sheet per leaderboard type when exporting multiple boards', () => {
  const wb = buildLeaderboardWorkbook([
    { loai: 'chung', activities: [], rows: [] },
    { loai: 'rieng', activities: [], rows: [] },
    { loai: 'dac_thu', activities: [], rows: [] },
  ], 'Tất cả thời gian');

  assert.deepEqual(wb.SheetNames, [
    'Hoạt động chung',
    'Hoạt động riêng',
    'Hoạt động đặc thù',
  ]);

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  assert.ok(buf.length > 0);
});
