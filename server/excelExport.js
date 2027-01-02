import * as XLSX from 'xlsx';

export const BOARD_TYPE_LABELS = {
  chung: 'Hoạt động chung',
  rieng: 'Hoạt động riêng',
  dac_thu: 'Hoạt động đặc thù',
};

export function buildLeaderboardSheetAoa(board, rangeLabel) {
  const activities = Array.isArray(board?.activities) ? board.activities : [];
  const rows = Array.isArray(board?.rows) ? board.rows : [];
  const boardLabel = BOARD_TYPE_LABELS[board?.loai] || String(board?.loai || '');

  const activityHeaders = activities.map((activity, idx) => `HĐ ${idx + 1}: ${activity.ten}`);
  const header = ['Hạng', 'Chi đoàn', ...activityHeaders, 'Tổng điểm'];

  const aoa = [
    [`Kỳ thống kê: ${rangeLabel}`],
    [`Bảng xếp hạng: ${boardLabel}`],
    [],
    header,
  ];

  for (const row of rows) {
    const activityValues = activities.map(activity => {
      const cell = row.cells?.[activity.id];
      return cell ? (cell.excelText ?? cell.label ?? '–') : '–';
    });
    aoa.push([row.hang, row.ten, ...activityValues, row.tongDiem]);
  }

  const cols = [
    { wch: 7 },
    { wch: 28 },
    ...activityHeaders.map(label => ({ wch: Math.min(34, Math.max(16, label.length + 2)) })),
    { wch: 12 },
  ];

  return { sheetName: boardLabel || 'BXH', aoa, cols };
}

export function buildLeaderboardWorkbook(boards, rangeLabel) {
  const wb = XLSX.utils.book_new();
  for (const board of boards) {
    const { sheetName, aoa, cols } = buildLeaderboardSheetAoa(board, rangeLabel);
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    sheet['!cols'] = cols;
    XLSX.utils.book_append_sheet(wb, sheet, sheetName.slice(0, 31));
  }
  return wb;
}
