import { useCallback, useEffect, useState } from 'react';
import { formatDistance, LOAI_META, TRANG_THAI_META } from '../utils.js';
import SecurePhoto from './SecurePhoto.jsx';
import {
  IconAlert,
  IconCheck,
  IconCheckCircle,
  IconClock,
  IconExternal,
  IconMapPin,
  IconRefresh,
  IconUsers,
  IconX,
} from '../components/Icons.jsx';

const BU_STATUS_BADGE = {
  cho_duyet: { label: 'Chờ duyệt', cls: 'badge-warning' },
  da_duyet: { label: 'Đã duyệt', cls: 'badge-success' },
  tu_choi: { label: 'Từ chối', cls: 'badge-danger' },
};

export default function AdminReview({ api, token, pendingBuCount = 0, onChanged, onToast, onZoomPhoto }) {
  const [status, setStatus] = useState('cho_duyet');
  const [actId, setActId] = useState('');
  const [activities, setActivities] = useState([]);
  const [rows, setRows] = useState([]);
  const [makeupRows, setMakeupRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState('');

  const loadActs = useCallback(async () => {
    try {
      const data = await api('/api/admin/hoat-dong');
      setActivities(data);
    } catch {
      // ignore
    }
  }, [api]);

  const loadRows = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      if (status === 'di_bu') {
        const data = await api('/api/admin/dang-ky-bu');
        setMakeupRows(data);
      } else {
        const params = new URLSearchParams({ trangThai: status });
        if (actId) params.set('hoatDongId', actId);
        const data = await api(`/api/admin/diem-danh?${params.toString()}`);
        setRows(data);
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [api, status, actId]);

  useEffect(() => {
    loadActs();
  }, [loadActs]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  async function decide(id, trangThai) {
    setBusyId(id);
    setErr('');
    try {
      await api(`/api/admin/diem-danh/${id}/duyet`, {
        method: 'POST',
        body: { trangThai },
      });
      onToast(trangThai === 'hop_le' ? 'Đã chấp nhận lượt điểm danh' : 'Đã từ chối lượt điểm danh');
      await loadRows();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function decideMakeup(id, trangThai) {
    let lyDo = '';
    if (trangThai === 'tu_choi') {
      const ans = window.prompt('Lý do từ chối đăng kí đi bù (có thể để trống):', '');
      if (ans === null) return;
      lyDo = ans.trim();
    }
    setBusyId(`bu-${id}`);
    setErr('');
    try {
      await api(`/api/admin/dang-ky-bu/${id}/duyet`, {
        method: 'POST',
        body: { trangThai, lyDo },
      });
      onToast(
        trangThai === 'da_duyet'
          ? 'Đã duyệt đăng kí đi bù (tự gán chi đoàn vào hoạt động thay thế)'
          : 'Đã từ chối đơn đăng kí đi bù',
      );
      await loadRows();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="stack">
      <div className="adm-toolbar">
        <div className="chips-row">
          {[
            ['cho_duyet', 'Chờ duyệt'],
            ['di_bu', pendingBuCount > 0 ? `Đăng kí đi bù (${pendingBuCount})` : 'Đăng kí đi bù'],
            ['hop_le', 'Hợp lệ'],
            ['tu_choi', 'Từ chối'],
            ['all', 'Tất cả'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`filter-chip ${status === k ? 'active' : ''}`}
              onClick={() => setStatus(k)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {status !== 'di_bu' && (
            <select
              className="adm-select"
              value={actId}
              onChange={e => setActId(e.target.value)}
              style={{ maxWidth: 260 }}
            >
              <option value="">Tất cả hoạt động</option>
              {activities.map(a => (
                <option key={a.id} value={a.id}>{a.ten}</option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={loadRows} disabled={loading}>
            <IconRefresh size={15} className={loading ? 'spin-once' : ''} /> Tải lại
          </button>
        </div>
      </div>

      {err && <div className="alert alert-error"><IconAlert size={18} /><span>{err}</span></div>}

      {loading ? (
        <div className="loading-center"><span className="spinner dark" /> Đang tải dữ liệu…</div>
      ) : status === 'di_bu' ? (
        makeupRows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
              <IconCheckCircle size={26} />
            </div>
            <h3>Chưa có đơn đăng kí đi bù</h3>
            <p>Khi chi đoàn vắng hoạt động riêng và gửi đơn đi bù vào hoạt động khác, đơn sẽ xuất hiện tại đây.</p>
          </div>
        ) : (
          <div className="adm-review-grid">
            {makeupRows.map(m => {
              const st = BU_STATUS_BADGE[m.trangThai] || BU_STATUS_BADGE.cho_duyet;
              const busy = busyId === `bu-${m.id}`;
              const completed = m.trangThai === 'da_duyet' && m.buDiemDanhTrangThai === 'hop_le';
              return (
                <article key={m.id} className="adm-review-card">
                  <div className="adm-review-body">
                    <div className="activity-card-top">
                      <span className="chip chip-purple">Đăng kí đi bù</span>
                      <span className={`badge ${completed ? 'badge-success' : st.cls}`}>
                        {completed ? 'Đã hoàn thành (+2)' : st.label}
                      </span>
                    </div>
                    <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                      Chi đoàn {m.tenChiDoan}
                    </h4>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                      <div>
                        <strong>Bù cho (vắng):</strong> {m.tenHoatDongGoc}
                      </div>
                      <div>
                        <strong>Hoạt động thay thế:</strong>{' '}
                        <span style={{ color: 'var(--brand)', fontWeight: 600 }}>{m.tenHoatDongBu}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        Gửi đơn: {m.createdAt} • Diễn ra: {m.buGioMo} → {m.buGioDong}
                      </div>
                    </div>
                    {m.ghiChu && (
                      <div style={{ fontSize: 12.5, background: 'var(--surface-2)', padding: '8px 10px', borderRadius: 10 }}>
                        <strong>Ghi chú:</strong> {m.ghiChu}
                      </div>
                    )}
                    {m.lyDoTuChoi && (
                      <div className="alert alert-error" style={{ padding: '8px 10px', fontSize: 12.5 }}>
                        <span>Lý do từ chối: {m.lyDoTuChoi}</span>
                      </div>
                    )}
                    <div className="adm-review-actions">
                      <button
                        type="button"
                        className="adm-act-btn success"
                        disabled={busy || m.trangThai === 'da_duyet'}
                        onClick={() => decideMakeup(m.id, 'da_duyet')}
                        style={{ minHeight: 40, opacity: m.trangThai === 'da_duyet' ? 0.5 : 1 }}
                      >
                        <IconCheck size={15} /> Chấp nhận
                      </button>
                      <button
                        type="button"
                        className="adm-act-btn reject"
                        disabled={busy || m.trangThai === 'tu_choi' || completed}
                        onClick={() => decideMakeup(m.id, 'tu_choi')}
                        style={{ minHeight: 40, opacity: m.trangThai === 'tu_choi' || completed ? 0.5 : 1 }}
                      >
                        <IconX size={15} /> Từ chối
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : rows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
            <IconCheckCircle size={26} />
          </div>
          <h3>Không có lượt điểm danh nào</h3>
          <p>
            {status === 'cho_duyet'
              ? 'Hiện không có lượt điểm danh ngoài bán kính nào cần duyệt.'
              : 'Thử chuyển bộ lọc trạng thái hoặc chọn hoạt động khác.'}
          </p>
        </div>
      ) : (
        <div className="adm-review-grid">
          {rows.map(r => {
            const st = TRANG_THAI_META[r.trangThai] || TRANG_THAI_META.cho_duyet;
            const loai = LOAI_META[r.loai] || LOAI_META.khac;
            const outOfRange = r.khoangCach != null && r.khoangCach > r.banKinh;
            const hasCoords = r.lat != null && r.lng != null && (r.lat !== 0 || r.lng !== 0);
            const busy = busyId === r.id;

            return (
              <article key={r.id} className="adm-review-card">
                <SecurePhoto
                  diemDanhId={r.id}
                  coAnh={r.coAnh}
                  token={token}
                  alt={`Chi đoàn ${r.tenChiDoan}`}
                  className="adm-review-photo"
                  onClick={url => onZoomPhoto(url, `Chi đoàn ${r.tenChiDoan} — ${r.tenHoatDong}`)}
                />
                <div className="adm-review-body">
                  <div className="activity-card-top">
                    <span className={`chip ${loai.cls}`}>{loai.label}</span>
                    <span className={`badge ${st.cls}`}>{st.label}</span>
                  </div>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Chi đoàn {r.tenChiDoan}</h4>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {r.tenHoatDong}
                    </div>
                  </div>
                  <div className="activity-meta-grid">
                    <span className="meta-item"><IconClock size={14} /> {r.thoiGian}</span>
                    <span className="meta-item">
                      <IconUsers size={14} /> {r.soCoMat}{r.siSo > 0 ? `/${r.siSo}` : ''} người
                    </span>
                    {r.khoangCach != null && (
                      <span className="meta-item" style={{ color: outOfRange ? 'var(--warning)' : 'var(--success)', fontWeight: 600 }}>
                        <IconMapPin size={14} /> {formatDistance(r.khoangCach)}
                      </span>
                    )}
                  </div>
                  {hasCoords && (
                    <a
                      href={`https://www.google.com/maps?q=${encodeURIComponent(`${r.lat},${r.lng}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--brand)', display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}
                    >
                      <IconExternal size={13} /> Mở vị trí trên Google Maps
                      {r.doChinhXac != null ? ` (±${Math.round(r.doChinhXac)} m)` : ''}
                    </a>
                  )}
                  <div className="adm-review-actions">
                    <button
                      type="button"
                      className="adm-act-btn success"
                      disabled={busy || r.trangThai === 'hop_le'}
                      onClick={() => decide(r.id, 'hop_le')}
                      style={{ minHeight: 40, opacity: r.trangThai === 'hop_le' ? 0.5 : 1 }}
                    >
                      <IconCheck size={15} /> Chấp nhận
                    </button>
                    <button
                      type="button"
                      className="adm-act-btn reject"
                      disabled={busy || r.trangThai === 'tu_choi'}
                      onClick={() => decide(r.id, 'tu_choi')}
                      style={{ minHeight: 40, opacity: r.trangThai === 'tu_choi' ? 0.5 : 1 }}
                    >
                      <IconX size={15} /> Từ chối
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
