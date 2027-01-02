import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlert,
  IconDownload,
  IconRefresh,
  IconSearch,
  IconTrophy,
  IconX,
} from './Icons.jsx';

function cellClass(status) {
  if (status === 'hop_le') return 'pos';
  if (status === 'admin_ghi_nhan') return 'pos';
  if (status === 'da_bu' || status === 'duyet_bu' || status === 'di_bu_slot') return 'bu';
  if (status === 'vang' || status === 'tu_choi') return 'neg';
  if (status === 'cho_duyet') return 'wait';
  return 'na';
}

function fmtScore(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export default function LeaderboardView({
  token,
  block,
  isAdmin = false,
  loai: controlledLoai,
  onLoaiChange,
  onToast,
  extraBelowSwitch = null,
}) {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const vnYear = vnNow.getUTCFullYear();
  const vnMonth = vnNow.getUTCMonth() + 1;
  const vnToday = isoDate(vnYear, vnMonth, vnNow.getUTCDate());
  const [innerLoai, setInnerLoai] = useState('chung');
  const loai = controlledLoai ?? innerLoai;
  const setLoai = next => {
    if (onLoaiChange) onLoaiChange(next);
    else setInnerLoai(next);
  };

  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [query, setQuery] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPeriod, setExportPeriod] = useState('year');
  const [exportYear, setExportYear] = useState(String(vnYear));
  const [exportQuarter, setExportQuarter] = useState(String(Math.ceil(vnMonth / 3)));
  const [exportFrom, setExportFrom] = useState(`${vnYear}-01-01`);
  const [exportTo, setExportTo] = useState(vnToday);
  const [exportType, setExportType] = useState('chung');
  const [exportErr, setExportErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await fetch(`/api/bxh?loai=${encodeURIComponent(loai)}`, {
        headers: { Authorization: `Bearer ${token}`, ...(block ? { 'X-Data-Block': block } : {}) },
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.loi || 'Không tải được bảng xếp hạng');
      setBoard(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, loai, block]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleExport(event) {
    event.preventDefault();
    if (!isAdmin) return;
    setExporting(true);
    setExportErr('');
    try {
      const params = new URLSearchParams({ loai: exportType });
      let periodLabel = 'tất cả thời gian';
      if (exportPeriod === 'quarter' || exportPeriod === 'year') {
        const year = Number(exportYear);
        if (!Number.isInteger(year) || year < 2000 || year > vnYear) {
          throw new Error(`Năm phải nằm trong khoảng 2000–${vnYear}.`);
        }
        let from;
        let to;
        if (exportPeriod === 'quarter') {
          const quarter = Number(exportQuarter);
          if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) {
            throw new Error('Vui lòng chọn quý hợp lệ.');
          }
          const firstMonth = (quarter - 1) * 3 + 1;
          const lastMonth = firstMonth + 2;
          from = isoDate(year, firstMonth, 1);
          to = isoDate(year, lastMonth, new Date(Date.UTC(year, lastMonth, 0)).getUTCDate());
          periodLabel = `Quý ${quarter}/${year}`;
        } else {
          from = `${year}-01-01`;
          to = `${year}-12-31`;
          periodLabel = `Năm ${year}`;
        }
        params.set('from', from);
        params.set('to', to);
      } else if (exportPeriod === 'custom') {
        if (!exportFrom || !exportTo) {
          throw new Error('Vui lòng chọn ngày bắt đầu và ngày kết thúc.');
        }
        if (exportFrom > exportTo) {
          throw new Error('Ngày bắt đầu không được sau ngày kết thúc.');
        }
        params.set('from', exportFrom);
        params.set('to', exportTo);
        periodLabel = `${exportFrom} đến ${exportTo}`;
      }

      const r = await fetch(`/api/admin/export-excel?${params}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-Data-Block': block },
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.loi || 'Không xuất được file Excel');
      }
      const blob = await r.blob();
      const cd = r.headers.get('Content-Disposition') || '';
      const match = cd.match(/filename="?([^"]+)"?/);
      const fileName = match?.[1] || `bxh-${loai}-phu-xuan.xlsx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const typeLabel = exportType === 'all'
        ? 'tất cả bảng điểm'
        : exportType === 'chung'
        ? 'hoạt động chung'
        : exportType === 'rieng'
        ? 'hoạt động riêng'
        : 'hoạt động đặc thù';
      onToast?.(`Đã xuất thống kê ${typeLabel} • ${periodLabel}`);
      setExportOpen(false);
    } catch (e) {
      setExportErr(e.message);
    } finally {
      setExporting(false);
    }
  }

  function openExport() {
    setExportType(loai);
    setExportErr('');
    setExportOpen(true);
  }

  const filteredRows = useMemo(() => {
    if (!board?.rows) return [];
    const q = query.trim().toLowerCase();
    if (!q) return board.rows;
    return board.rows.filter(
      r => r.ten.toLowerCase().includes(q) || (r.biThu || '').toLowerCase().includes(q),
    );
  }, [board, query]);

  const myRow = useMemo(() => {
    if (!board?.myChiDoanId || !board?.rows) return null;
    return board.rows.find(r => r.chiDoanId === board.myChiDoanId) || null;
  }, [board]);

  function renderBranchCard(r, { keyPrefix = '' } = {}) {
    const isMe = board.myChiDoanId != null && r.chiDoanId === board.myChiDoanId;
    const rankCls = r.hang === 1 ? 'r1' : r.hang === 2 ? 'r2' : r.hang === 3 ? 'r3' : '';
    const cardCls = `bxh-card ${r.canhCao ? 'warn' : isMe ? 'me' : ''}`;
    const acts = board.activities || [];

    return (
      <div key={`${keyPrefix}${r.chiDoanId}`} className={cardCls}>
        <div className="bxh-card-head">
          <span className={`rank-pill ${rankCls}`}>{r.hang}</span>
          <div className="bxh-card-title">
            <div className="bxh-card-name-row">
              <strong>{r.ten}</strong>
              {isMe && <span className="bxh-me-tag">Bạn</span>}
            </div>
            {r.canhCao ? (
              <span className="bxh-warn-tag">
                <IconAlert size={11} /> Cảnh cáo (vắng {r.vangLienTiep} liên tiếp)
              </span>
            ) : acts.length > 0 ? (
              <div className="bxh-card-sub">
                Có mặt: {r.soCoMat} • Vắng: {r.soVang}
                {r.soChoDuyet > 0 ? ` • Chờ: ${r.soChoDuyet}` : ''}
                {r.soDaBu > 0 ? ` • Bù: ${r.soDaBu}` : ''}
              </div>
            ) : (
              <div className="bxh-card-sub">Chưa có hoạt động nào</div>
            )}
          </div>
          <div
            className="bxh-card-score"
            style={{
              color: r.canhCao
                ? '#991B1B'
                : r.tongDiem > 0
                ? 'var(--success)'
                : r.tongDiem < 0
                ? 'var(--danger)'
                : 'var(--text)',
            }}
          >
            {fmtScore(r.tongDiem)}
            <small>điểm</small>
          </div>
        </div>

      </div>
    );
  }

  return (
    <div className="stack">
      {/* Leaderboard types */}
      <div className="bxh-switch" role="tablist" aria-label="Chọn bảng xếp hạng">
        <button
          type="button"
          role="tab"
          aria-selected={loai === 'chung'}
          className={`bxh-switch-btn ${loai === 'chung' ? 'active' : ''}`}
          onClick={() => setLoai('chung')}
        >
          <span>Hoạt động chung</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={loai === 'rieng'}
          className={`bxh-switch-btn ${loai === 'rieng' ? 'active' : ''}`}
          onClick={() => setLoai('rieng')}
        >
          <span>Hoạt động riêng</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={loai === 'dac_thu'}
          className={`bxh-switch-btn ${loai === 'dac_thu' ? 'active' : ''}`}
          onClick={() => setLoai('dac_thu')}
        >
          <span>Hoạt động đặc thù</span>
        </button>
      </div>

      {/* Warning banner for user if their branch is warned */}
      {myRow?.canhCao && loai === 'chung' && (
        <div className="alert alert-error" role="alert" style={{ background: '#FEE2E2', borderColor: '#EF4444' }}>
          <IconAlert size={19} />
          <span>
            <strong>Cảnh cáo chi đoàn {myRow.ten}:</strong> Chi đoàn đã vắng{' '}
            <strong>{myRow.vangLienTiep} buổi hoạt động chung liên tiếp</strong>. Hãy tham gia hoạt động chung kế tiếp để gỡ cảnh cáo.
          </span>
        </div>
      )}

      {/* Summary warning count for everyone */}
      {loai === 'chung' && board?.soCanhCao > 0 && !myRow?.canhCao && (
        <div className="alert alert-error" role="alert">
          <IconAlert size={18} />
          <span>
            Hiện có <strong>{board.soCanhCao}</strong> chi đoàn đang bị cảnh cáo (bôi đỏ) do vắng <strong>3 buổi liên tiếp</strong> trở lên.
          </span>
        </div>
      )}

      {extraBelowSwitch}

      {/* Pinned own-branch summary card for mobile users */}
      {!isAdmin && myRow && !query.trim() && (
        <div>
          <div className="bxh-pin-label">Vị trí chi đoàn của bạn</div>
          {renderBranchCard(myRow, { keyPrefix: 'pin-' })}
        </div>
      )}

      {/* Search & actions toolbar */}
      <div className="bxh-toolbar">
        <div className="bxh-search-wrap">
          <IconSearch size={16} />
          <input
            className="input bxh-search-input"
            aria-label="Tìm chi đoàn"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <div className="bxh-toolbar-btns">
          <button type="button" className="btn btn-outline btn-sm" onClick={load} disabled={loading} aria-label="Tải lại BXH">
            <IconRefresh size={15} className={loading ? 'spin-once' : ''} />
          </button>
          {isAdmin && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openExport} disabled={exporting || loading}>
              <IconDownload size={16} />
              Xuất Excel
            </button>
          )}
        </div>
      </div>

      {board && (
        <div className="bxh-meta-line">
          <span>
            <IconTrophy size={13} style={{ verticalAlign: '-2px', color: 'var(--brand)', marginRight: 3 }} />
            <strong>{board.activities.length}</strong> hoạt động ({board.soHoatDongDaDong} đã đóng)
          </span>
        </div>
      )}

      {err && (
        <div className="alert alert-error" role="alert">
          <IconAlert size={18} /> <span>{err}</span>
        </div>
      )}

      {loading && !board ? (
        <div className="loading-center">
          <span className="spinner dark" />
          <span>Đang tải bảng xếp hạng…</span>
        </div>
      ) : board && (
        <>
          {/* Vertical Mobile Card List: always shown for user; shown on narrow screens for admin */}
          <div className={isAdmin ? 'bxh-cards bxh-admin-mobile-only' : 'bxh-cards'}>
            {filteredRows.length === 0 ? (
              <div className="empty-state" style={{ padding: 24 }}>
                <p>Không tìm thấy chi đoàn phù hợp.</p>
              </div>
            ) : (
              filteredRows.map(r => renderBranchCard(r))
            )}
          </div>

          {/* Wide Table: Admin Desktop Only */}
          {isAdmin && (
            <div className="bxh-table-wrap bxh-admin-desktop-only">
              <table className="bxh-table">
                <thead>
                  <tr>
                    <th className="bxh-col-rank">Hạng</th>
                    <th className="bxh-col-name">Chi đoàn</th>
                    {board.activities.length === 0 ? (
                      <th className="bxh-col-act" style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                        Chưa có hoạt động {loai === 'chung' ? 'chung' : loai === 'rieng' ? 'riêng' : 'đặc thù'}
                      </th>
                    ) : (
                      board.activities.map((a, idx) => (
                        <th key={a.id} className="bxh-col-act" title={`${a.ten} (${a.gioMo} → ${a.gioDong})`}>
                          <div style={{ fontSize: 10.5, color: 'var(--brand)', fontWeight: 700, marginBottom: 2 }}>
                            HĐ {idx + 1}
                          </div>
                          <div>{a.ten}</div>
                        </th>
                      ))
                    )}
                    <th className="bxh-col-total">Tổng điểm</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={Math.max(4, board.activities.length + 3)} style={{ padding: 24, color: 'var(--text-muted)' }}>
                        Không tìm thấy chi đoàn phù hợp.
                      </td>
                    </tr>
                  ) : filteredRows.map(r => {
                    const rowCls = r.canhCao ? 'bxh-row-warn' : '';
                    const rankCls = r.hang === 1 ? 'r1' : r.hang === 2 ? 'r2' : r.hang === 3 ? 'r3' : '';
                    return (
                      <tr key={r.chiDoanId} className={rowCls}>
                        <td className="bxh-col-rank">
                          <span className={`rank-pill ${rankCls}`}>{r.hang}</span>
                        </td>
                        <td className="bxh-col-name">
                          <div><strong>{r.ten}</strong></div>
                          {r.canhCao && (
                            <span className="bxh-warn-tag">
                              <IconAlert size={11} /> Cảnh cáo (vắng {r.vangLienTiep} liên tiếp)
                            </span>
                          )}
                        </td>
                        {board.activities.length === 0 ? (
                          <td style={{ color: 'var(--text-muted)' }}>—</td>
                        ) : board.activities.map(a => {
                          const c = r.cells[a.id] || { status: 'khong_yc', label: '–' };
                          return (
                            <td key={a.id} title={c.note || undefined}>
                              <span className={`bxh-cell ${cellClass(c.status)}`}>
                                {c.label}
                              </span>
                            </td>
                          );
                        })}
                        <td
                          className="bxh-col-total"
                          style={{
                            color: r.canhCao
                              ? '#991B1B'
                              : r.tongDiem > 0
                              ? 'var(--success)'
                              : r.tongDiem < 0
                              ? 'var(--danger)'
                              : undefined,
                          }}
                        >
                          {fmtScore(r.tongDiem)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {!isAdmin && (
        <p className="helper-note">
          Tài khoản chi đoàn chỉ có quyền xem bảng xếp hạng.
        </p>
      )}

      {exportOpen && (
        <div className="adm-modal-backdrop" onClick={() => setExportOpen(false)}>
          <div
            className="adm-modal stack"
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-stats-title"
            onClick={event => event.stopPropagation()}
          >
            <div className="sheet-header">
              <h3 id="export-stats-title" style={{ margin: 0, fontSize: 18 }}>
                Xuất thống kê thi đua
              </h3>
              <button
                type="button"
                className="icon-btn dark"
                onClick={() => setExportOpen(false)}
                aria-label="Đóng"
              >
                <IconX size={18} />
              </button>
            </div>
            <form className="stack" onSubmit={handleExport}>
              <label className="field">
                <span className="field-label">Kỳ thống kê</span>
                <select
                  className="input"
                  value={exportPeriod}
                  onChange={event => setExportPeriod(event.target.value)}
                >
                  <option value="quarter">Theo quý</option>
                  <option value="year">Theo năm</option>
                  <option value="custom">Tùy chọn khoảng ngày</option>
                  <option value="all">Tất cả thời gian</option>
                </select>
              </label>

              {(exportPeriod === 'quarter' || exportPeriod === 'year') && (
                <div className="adm-form-grid cols-2">
                  <label className="field">
                    <span className="field-label">Năm</span>
                    <input
                      className="input"
                      type="number"
                      min="2000"
                      max={vnYear}
                      value={exportYear}
                      onChange={event => setExportYear(event.target.value)}
                      required
                    />
                  </label>
                  {exportPeriod === 'quarter' && (
                    <label className="field">
                      <span className="field-label">Quý</span>
                      <select
                        className="input"
                        value={exportQuarter}
                        onChange={event => setExportQuarter(event.target.value)}
                      >
                        <option value="1">Quý 1 (Tháng 1–3)</option>
                        <option value="2">Quý 2 (Tháng 4–6)</option>
                        <option value="3">Quý 3 (Tháng 7–9)</option>
                        <option value="4">Quý 4 (Tháng 10–12)</option>
                      </select>
                    </label>
                  )}
                </div>
              )}

              {exportPeriod === 'custom' && (
                <div className="adm-form-grid cols-2">
                  <label className="field">
                    <span className="field-label">Từ ngày</span>
                    <input
                      className="input"
                      type="date"
                      value={exportFrom}
                      onChange={event => setExportFrom(event.target.value)}
                      required
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Đến ngày</span>
                    <input
                      className="input"
                      type="date"
                      value={exportTo}
                      onChange={event => setExportTo(event.target.value)}
                      required
                    />
                  </label>
                </div>
              )}

              <label className="field">
                <span className="field-label">Bảng xếp hạng</span>
                <select
                  className="input"
                  value={exportType}
                  onChange={event => setExportType(event.target.value)}
                >
                  <option value="chung">Hoạt động chung</option>
                  <option value="rieng">Hoạt động riêng</option>
                  <option value="dac_thu">Hoạt động đặc thù</option>
                  <option value="all">Cả ba bảng</option>
                </select>
              </label>

              <div className="alert alert-info" style={{ margin: 0 }}>
                File Excel gồm các cột: Hạng, Chi đoàn, từng hoạt động (HĐ 1…n) và Tổng điểm. Nếu chọn cả ba bảng, mỗi bảng là một trang tính riêng. Kỳ được tính theo ngày mở hoạt động.
              </div>

              {exportErr && (
                <div className="alert alert-error" role="alert">
                  <IconAlert size={18} /> <span>{exportErr}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setExportOpen(false)}
                  disabled={exporting}
                >
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={exporting}>
                  {exporting ? <span className="spinner" /> : <IconDownload size={16} />}
                  {exporting ? 'Đang xuất…' : 'Tải file thống kê'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
