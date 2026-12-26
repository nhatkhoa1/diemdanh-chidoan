import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlert,
  IconDownload,
  IconRefresh,
  IconSearch,
  IconTrophy,
} from './Icons.jsx';

function cellClass(status) {
  if (status === 'hop_le') return 'pos';
  if (status === 'da_bu' || status === 'duyet_bu' || status === 'di_bu_slot') return 'bu';
  if (status === 'vang' || status === 'tu_choi') return 'neg';
  if (status === 'cho_duyet') return 'wait';
  return 'na';
}

function fmtScore(n) {
  return n > 0 ? `+${n}` : `${n}`;
}

export default function LeaderboardView({
  token,
  isAdmin = false,
  loai: controlledLoai,
  onLoaiChange,
  onToast,
  extraBelowSwitch = null,
}) {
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
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await fetch(`/api/bxh?loai=${encodeURIComponent(loai)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.loi || 'Không tải được bảng xếp hạng');
      setBoard(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [token, loai]);

  useEffect(() => {
    load();
    setExpandedIds(new Set());
  }, [load]);

  async function handleExport() {
    if (!isAdmin) return;
    setExporting(true);
    setErr('');
    try {
      const r = await fetch(`/api/admin/export-excel?loai=${encodeURIComponent(loai)}`, {
        headers: { Authorization: `Bearer ${token}` },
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
      onToast?.(`Đã xuất file Excel BXH ${loai === 'chung' ? 'hoạt động chung' : 'hoạt động riêng'} (1 sheet)`);
    } catch (e) {
      setErr(e.message);
    } finally {
      setExporting(false);
    }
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

  const toggleExpand = id => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  function renderBranchCard(r, { forceExpanded = false, keyPrefix = '' } = {}) {
    const isMe = board.myChiDoanId != null && r.chiDoanId === board.myChiDoanId;
    const rankCls = r.hang === 1 ? 'r1' : r.hang === 2 ? 'r2' : r.hang === 3 ? 'r3' : '';
    const cardCls = `bxh-card ${r.canhCao ? 'warn' : isMe ? 'me' : ''}`;
    const acts = board.activities || [];
    const isExpanded = forceExpanded || expandedIds.has(r.chiDoanId) || acts.length <= 4;
    const shownActs = isExpanded ? acts : acts.slice(-2);
    const hiddenCount = acts.length - shownActs.length;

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

        {acts.length > 0 && loai !== 'rieng' && (
          <div className="bxh-card-acts">
            {shownActs.map(a => {
              const globalIdx = acts.findIndex(x => x.id === a.id);
              const c = r.cells[a.id] || { status: 'khong_yc', label: '–' };
              return (
                <div key={a.id} className="bxh-card-act-row">
                  <div className="bxh-card-act-name">
                    <span className="bxh-act-idx">HĐ {globalIdx + 1}:</span> {a.ten}
                    {c.note && <div className="bxh-act-note">{c.note}</div>}
                  </div>
                  <span className={`bxh-cell ${cellClass(c.status)}`}>{c.label}</span>
                </div>
              );
            })}
            {hiddenCount > 0 && !forceExpanded && (
              <button
                type="button"
                className="bxh-more-btn"
                onClick={() => toggleExpand(r.chiDoanId)}
              >
                Xem thêm {hiddenCount} hoạt động
              </button>
            )}
            {acts.length > 4 && isExpanded && !forceExpanded && (
              <button
                type="button"
                className="bxh-more-btn"
                onClick={() => toggleExpand(r.chiDoanId)}
              >
                Thu gọn
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack">
      {/* Switch 2 leaderboards */}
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
          {renderBranchCard(myRow, { forceExpanded: true, keyPrefix: 'pin-' })}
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
            <button type="button" className="btn btn-primary btn-sm" onClick={handleExport} disabled={exporting || loading}>
              {exporting ? <span className="spinner" /> : <IconDownload size={16} />}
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
                        Chưa có hoạt động {loai === 'chung' ? 'chung' : 'riêng'}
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
    </div>
  );
}
