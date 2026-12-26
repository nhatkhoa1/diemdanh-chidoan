import { useCallback, useEffect, useState } from 'react';
import { LOAI_META } from '../utils.js';
import {
  IconAlert,
  IconCheckCircle,
  IconClock,
  IconRefresh,
  IconX,
} from './Icons.jsx';

export default function UserMakeupPanel({
  token,
  autoOpenGocId = null,
  onClearAutoOpen,
  onChanged,
  onToast,
}) {
  const [data, setData] = useState({ missed: [], candidates: [] });
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [selected, setSelected] = useState(null);
  const [buId, setBuId] = useState('');
  const [ghiChu, setGhiChu] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalErr, setModalErr] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const r = await fetch('/api/dang-ky-bu', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.loi || 'Không tải được danh sách đi bù');
      setData(d);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!autoOpenGocId || loading) return;
    const found = data.missed.find(m => m.id === autoOpenGocId);
    if (found) {
      setSelected(found);
      setBuId(found.buId ? String(found.buId) : '');
      setGhiChu(found.ghiChu || '');
      setModalErr('');
    }
    onClearAutoOpen?.();
  }, [autoOpenGocId, loading, data.missed, onClearAutoOpen]);

  async function submitMakeup(e) {
    e.preventDefault();
    if (!selected || !buId) {
      setModalErr('Vui lòng chọn hoạt động thay thế để đi bù');
      return;
    }
    setBusy(true);
    setModalErr('');
    try {
      const r = await fetch('/api/dang-ky-bu', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          hoatDongGocId: selected.id,
          hoatDongBuId: Number(buId),
          ghiChu: ghiChu.trim(),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.loi || 'Không gửi được đăng kí đi bù');
      setSelected(null);
      setBuId('');
      setGhiChu('');
      onToast?.('Đã gửi đơn đăng kí đi bù, đang chờ BCH Đoàn duyệt!');
      await load();
      onChanged?.();
    } catch (e2) {
      setModalErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelRequest(dkBuId) {
    if (!window.confirm('Hủy đơn đăng kí đi bù đang chờ duyệt này?')) return;
    setErr('');
    try {
      const r = await fetch(`/api/dang-ky-bu/${dkBuId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.loi || 'Không hủy được đơn');
      onToast?.('Đã hủy đơn đăng kí đi bù');
      await load();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (loading && data.missed.length === 0) return null;
  if (!err && data.missed.length === 0) return null;

  return (
    <section className="card-flat stack-sm">
      <div className="section-head" style={{ marginBottom: 2 }}>
        <h3 className="section-title">
          Đăng kí đi bù hoạt động riêng
          <span className="count-dot">{data.missed.length}</span>
        </h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={load} style={{ minHeight: 32, padding: '2px 8px' }}>
          <IconRefresh size={14} />
        </button>
      </div>

      {err && (
        <div className="alert alert-error">
          <IconAlert size={17} /> <span>{err}</span>
        </div>
      )}

      {data.missed.map(m => {
        const done = m.dkTrangThai === 'da_duyet' && m.buDiemDanhTrangThai === 'hop_le';
        const approvedWait = m.dkTrangThai === 'da_duyet' && m.buDiemDanhTrangThai !== 'hop_le';
        const pending = m.dkTrangThai === 'cho_duyet';
        const rejected = m.dkTrangThai === 'tu_choi';

        return (
          <div key={m.id} className="activity-card" style={{ padding: 13, gap: 8 }}>
            <div className="activity-card-top">
              <strong style={{ fontSize: 14, lineHeight: 1.3 }}>{m.ten}</strong>
              {done ? (
                <span className="badge badge-success">Đã bù (+2)</span>
              ) : approvedWait ? (
                <span className="badge badge-primary">Đã duyệt bù</span>
              ) : pending ? (
                <span className="badge badge-warning">Chờ duyệt bù</span>
              ) : rejected ? (
                <span className="badge badge-danger">Bị từ chối</span>
              ) : (
                <span className="badge badge-danger-soft">Chưa đăng kí bù</span>
              )}
            </div>

            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Đóng lúc {m.gioDong}
              {m.buTen && (
                <>
                  <br />
                  Hoạt động đi bù: <strong style={{ color: 'var(--text)' }}>{m.buTen}</strong>
                </>
              )}
            </div>

            {rejected && m.lyDoTuChoi && (
              <div className="alert alert-error" style={{ padding: '8px 11px', fontSize: 12.5 }}>
                <span>Lý do từ chối: {m.lyDoTuChoi}</span>
              </div>
            )}

            {approvedWait && (
              <div style={{ fontSize: 12.5, color: 'var(--brand)', fontWeight: 600 }}>
                <IconClock size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Vào tab <strong>Hoạt động</strong> để điểm danh buổi đi bù này.
              </div>
            )}

            {done && (
              <div style={{ fontSize: 12.5, color: 'var(--success)', fontWeight: 600 }}>
                <IconCheckCircle size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Đã hoàn thành đi bù và được cộng +2 điểm.
              </div>
            )}

            {pending && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setSelected(m);
                    setBuId(m.buId ? String(m.buId) : '');
                    setGhiChu(m.ghiChu || '');
                    setModalErr('');
                  }}
                >
                  Đổi hoạt động
                </button>
                <button
                  type="button"
                  className="btn btn-danger-soft btn-sm"
                  onClick={() => cancelRequest(m.dkBuId)}
                >
                  Hủy đơn
                </button>
              </div>
            )}

            {!m.dkTrangThai || rejected ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ width: '100%' }}
                onClick={() => {
                  setSelected(m);
                  setBuId('');
                  setGhiChu(m.ghiChu || '');
                  setModalErr('');
                }}
              >
                {rejected ? 'Đăng kí đi bù lại' : 'Đăng kí đi bù vào hoạt động khác'}
              </button>
            ) : null}
          </div>
        );
      })}

      {/* Bottom Sheet Modal */}
      {selected && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" onClick={() => setSelected(null)}>
          <div className="sheet-panel" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Đăng kí đi bù</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Bù cho: <strong>{selected.ten}</strong>
                </p>
              </div>
              <button type="button" className="icon-btn dark" onClick={() => setSelected(null)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>

            <form className="stack" onSubmit={submitMakeup}>
              {modalErr && (
                <div className="alert alert-error">
                  <IconAlert size={17} /> <span>{modalErr}</span>
                </div>
              )}

              {data.candidates.length === 0 ? (
                <div className="alert alert-warning">
                  <IconAlert size={18} />
                  <span>
                    Hiện chưa có hoạt động khác đang mở hoặc sắp mở mà chi đoàn có thể đăng kí đi bù. Vui lòng chờ BCH Đoàn mở hoạt động mới.
                  </span>
                </div>
              ) : (
                <label className="field">
                  <span className="field-label">Chọn hoạt động muốn tham gia đi bù *</span>
                  <select
                    className="bxh-select"
                    value={buId}
                    onChange={e => setBuId(e.target.value)}
                    required
                  >
                    <option value="">-- Chọn hoạt động --</option>
                    {data.candidates.map(c => {
                      const lm = LOAI_META[c.loai] || LOAI_META.khac;
                      return (
                        <option key={c.id} value={c.id}>
                          [{lm.label}] {c.ten} ({c.gioMo} → {c.gioDong})
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}

              <label className="field">
                <span className="field-label">Ghi chú / lý do vắng buổi trước</span>
                <textarea
                  className="bxh-textarea"
                  maxLength={300}
                  value={ghiChu}
                  onChange={e => setGhiChu(e.target.value)}
                />
              </label>

              <div className="stack-sm">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || data.candidates.length === 0}
                >
                  {busy && <span className="spinner" />}
                  {busy ? 'Đang gửi…' : 'Gửi đăng kí đi bù'}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setSelected(null)}>
                  Đóng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
