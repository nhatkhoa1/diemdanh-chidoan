import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDistance, LOAI_META, TRANG_THAI_META } from '../utils.js';
import SecurePhoto from './SecurePhoto.jsx';
import {
  IconAlert,
  IconArrowLeft,
  IconCalendar,
  IconCheck,
  IconClock,
  IconCrosshair,
  IconEdit,
  IconExternal,
  IconMapPin,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconUsers,
  IconX,
} from '../components/Icons.jsx';

function toLocalInput(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function defaultForm() {
  const now = new Date();
  const end = new Date(now.getTime() + 2 * 3600 * 1000);
  return {
    id: null,
    ten: '',
    loai: 'chung',
    diaChi: '',
    gioMo: toLocalInput(now),
    gioDong: toLocalInput(end),
    lat: '',
    lng: '',
    pinLabel: '',
    chiDoanIds: [],
  };
}

export default function AdminActivities({
  api,
  token,
  branches,
  monitorId,
  setMonitorId,
  createTrigger,
  onClearCreateTrigger,
  onChanged,
  onToast,
  onZoomPhoto,
}) {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [phaFilter, setPhaFilter] = useState('all');
  const [query, setQuery] = useState('');

  // Modal Create/Edit
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(defaultForm);
  const [branchSearch, setBranchSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [locBusy, setLocBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);

  // Live Monitor
  const [monitor, setMonitor] = useState(null);
  const [monLoading, setMonLoading] = useState(false);
  const [monFilter, setMonFilter] = useState('all');
  const [monQuery, setMonQuery] = useState('');

  // Make-up check-in modal (điểm danh bù)
  const [makeup, setMakeup] = useState(null);
  const [makeupCount, setMakeupCount] = useState('');
  const [makeupBusy, setMakeupBusy] = useState(false);
  const [makeupErr, setMakeupErr] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    setErr('');
    try {
      const data = await api('/api/admin/hoat-dong');
      setList(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  const loadMonitor = useCallback(async id => {
    if (!id) return;
    setMonLoading(true);
    setErr('');
    try {
      const data = await api(`/api/admin/hoat-dong/${id}/theo-doi`);
      setMonitor(data);
    } catch (e) {
      setErr(e.message);
    } finally {
      setMonLoading(false);
    }
  }, [api]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (monitorId) loadMonitor(monitorId);
    else setMonitor(null);
  }, [monitorId, loadMonitor]);

  useEffect(() => {
    if (createTrigger) {
      openCreate();
      onClearCreateTrigger?.();
    }
  }, [createTrigger, onClearCreateTrigger]);

  function openCreate() {
    setForm(defaultForm());
    setBranchSearch('');
    setFormErr('');
    setFormOpen(true);
  }

  function openEdit(a) {
    setForm({
      id: a.id,
      ten: a.ten,
      loai: a.loai,
      diaChi: a.diaChi || '',
      gioMo: a.gioMoInput,
      gioDong: a.gioDongInput,
      lat: a.lat != null ? String(a.lat) : '',
      lng: a.lng != null ? String(a.lng) : '',
      pinLabel: a.lat != null && a.lng != null ? (a.diaChi || 'Vị trí đã ghim trên bản đồ') : '',
      chiDoanIds: Array.isArray(a.chiDoanIds) ? [...a.chiDoanIds] : [],
    });
    setBranchSearch('');
    setFormErr('');
    setFormOpen(true);
  }

  async function lookupAddress() {
    const q = form.diaChi.trim();
    if (q.length < 3) {
      setFormErr('Vui lòng nhập địa chỉ rõ hơn trước khi tìm trên bản đồ.');
      return;
    }
    setGeoBusy(true);
    setFormErr('');
    try {
      const found = await api(`/api/admin/geocode?q=${encodeURIComponent(q)}`);
      setForm(f => ({
        ...f,
        lat: String(found.lat),
        lng: String(found.lng),
        pinLabel: found.displayName || q,
      }));
    } catch (e) {
      setFormErr(e.message);
    } finally {
      setGeoBusy(false);
    }
  }

  function fillMyLocation() {
    if (!navigator.geolocation) {
      setFormErr('Trình duyệt không hỗ trợ lấy vị trí.');
      return;
    }
    setLocBusy(true);
    setFormErr('');
    navigator.geolocation.getCurrentPosition(
      p => {
        setForm(f => ({
          ...f,
          lat: String(p.coords.latitude),
          lng: String(p.coords.longitude),
          pinLabel: 'Vị trí hiện tại của bạn',
        }));
        setLocBusy(false);
      },
      () => {
        setLocBusy(false);
        setFormErr('Không lấy được GPS hiện tại. Hãy bật định vị và cho phép quyền vị trí.');
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  }

  async function saveForm(e) {
    e.preventDefault();
    setSaving(true);
    setFormErr('');
    try {
      const payload = {
        ten: form.ten,
        loai: form.loai,
        diaChi: form.diaChi.trim(),
        gioMo: form.gioMo,
        gioDong: form.gioDong,
        lat: form.lat.trim(),
        lng: form.lng.trim(),
        chiDoanIds: form.chiDoanIds,
      };
      if (form.id) {
        const res = await api(`/api/admin/hoat-dong/${form.id}`, { method: 'PUT', body: payload });
        let msg = res.keptWithData
          ? `Đã cập nhật (giữ lại ${res.keptWithData} chi đoàn đã có dữ liệu)`
          : 'Đã cập nhật hoạt động';
        if (payload.diaChi && !res.geocoded) {
          msg += ' • Chưa định vị được địa chỉ trên bản đồ';
        }
        onToast(msg);
      } else {
        const res = await api('/api/admin/hoat-dong', { method: 'POST', body: payload });
        let msg = form.loai === 'chung'
          ? `Đã tạo hoạt động chung (gán đủ ${branches.length} chi đoàn)`
          : 'Đã tạo hoạt động thành công';
        if (payload.diaChi && !res.geocoded) {
          msg += ' • Chưa tự định vị được bản đồ';
        }
        onToast(msg);
      }
      setFormOpen(false);
      await loadList();
      if (monitorId) await loadMonitor(monitorId);
      onChanged?.();
    } catch (x) {
      setFormErr(x.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(a) {
    const ok = window.confirm(
      `Xóa hoạt động "${a.ten}"?\nToàn bộ lượt điểm danh và ảnh liên quan sẽ bị xóa vĩnh viễn.`,
    );
    if (!ok) return;
    try {
      await api(`/api/admin/hoat-dong/${a.id}`, { method: 'DELETE' });
      onToast('Đã xóa hoạt động');
      if (monitorId === a.id) setMonitorId(null);
      await loadList();
      onChanged?.();
    } catch (x) {
      setErr(x.message);
    }
  }

  async function handleDecide(diemDanhId, trangThai) {
    try {
      await api(`/api/admin/diem-danh/${diemDanhId}/duyet`, {
        method: 'POST',
        body: { trangThai },
      });
      onToast(trangThai === 'hop_le' ? 'Đã duyệt hợp lệ' : 'Đã từ chối lượt điểm danh');
      await loadMonitor(monitorId);
      await loadList();
      onChanged?.();
    } catch (x) {
      setErr(x.message);
    }
  }

  async function handleMakeupSubmit(e) {
    e.preventDefault();
    if (!makeup) return;
    setMakeupBusy(true);
    setMakeupErr('');
    try {
      await api('/api/admin/diem-danh/bu', {
        method: 'POST',
        body: {
          hoatDongId: monitor.activity.id,
          chiDoanId: makeup.chiDoanId,
          soCoMat: Number(makeupCount),
        },
      });
      onToast(`Đã điểm danh bù cho Chi đoàn ${makeup.ten}`);
      setMakeup(null);
      setMakeupCount('');
      await loadMonitor(monitorId);
      await loadList();
      onChanged?.();
    } catch (x) {
      setMakeupErr(x.message);
    } finally {
      setMakeupBusy(false);
    }
  }

  const filteredList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter(a => {
      if (phaFilter !== 'all' && a.pha !== phaFilter) return false;
      if (q && !a.ten.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [list, phaFilter, query]);

  const pickerBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    return q
      ? branches.filter(b => b.ten.toLowerCase().includes(q) || (b.biThu || '').toLowerCase().includes(q))
      : branches;
  }, [branches, branchSearch]);

  const monRows = useMemo(() => {
    if (!monitor) return [];
    const q = monQuery.trim().toLowerCase();
    return monitor.chiDoans.filter(r => {
      if (monFilter === 'thieu' && (r.trangThai === 'hop_le' || r.trangThai === 'cho_duyet')) return false;
      else if (monFilter !== 'all' && monFilter !== 'thieu' && r.tinhTrang !== monFilter) return false;
      if (q && !r.ten.toLowerCase().includes(q) && !(r.biThu || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [monitor, monFilter, monQuery]);

  // Main content (monitor sub-view vs list view) — modal is rendered for BOTH views
  let mainView;
  if (monitorId) {
    const act = monitor?.activity;
    const rows = monitor?.chiDoans || [];
    const cOk = rows.filter(r => r.trangThai === 'hop_le').length;
    const cWait = rows.filter(r => r.trangThai === 'cho_duyet').length;
    const cRej = rows.filter(r => r.trangThai === 'tu_choi').length;
    const cMiss = rows.filter(r => !r.trangThai).length;

    mainView = (
      <div className="stack">
        <div className="adm-toolbar">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setMonitorId(null)}>
            <IconArrowLeft size={16} /> Danh sách hoạt động
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadMonitor(monitorId)}
            disabled={monLoading}
          >
            <IconRefresh size={15} className={monLoading ? 'spin-once' : ''} /> Làm mới
          </button>
        </div>

        {err && (
          <div className="alert alert-error" role="alert">
            <IconAlert size={18} /> <span>{err}</span>
          </div>
        )}

        {monLoading && !act ? (
          <div className="loading-center"><span className="spinner dark" /> Đang tải theo dõi…</div>
        ) : act && (
          <>
            <div className="adm-panel">
              <div className="adm-panel-head" style={{ marginBottom: 8 }}>
                <div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                    <span className={`chip ${(LOAI_META[act.loai] || LOAI_META.khac).cls}`}>
                      {(LOAI_META[act.loai] || LOAI_META.khac).full}
                    </span>
                    <span className={`badge ${act.pha === 'dang_mo' ? 'badge-success' : act.pha === 'sap_mo' ? 'badge-primary' : 'badge-muted'}`}>
                      {act.pha === 'dang_mo' ? 'Đang mở' : act.pha === 'sap_mo' ? 'Sắp mở' : 'Đã đóng'}
                    </span>
                  </div>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{act.ten}</h3>
                  {act.diaChi && (
                    <div style={{ fontSize: 13.5, color: 'var(--text)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <IconMapPin size={14} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                      <span>{act.diaChi}</span>
                      {act.lat != null && act.lng != null && (
                        <a
                          href={`https://www.google.com/maps?q=${encodeURIComponent(`${act.lat},${act.lng}`)}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: 'var(--brand)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none' }}
                        >
                          (Xem bản đồ)
                        </a>
                      )}
                    </div>
                  )}
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    Mở: {act.gioMo} • Đóng: {act.gioDong}
                  </div>
                </div>
                <button type="button" className="adm-act-btn" onClick={() => {
                  const found = list.find(x => x.id === act.id);
                  openEdit(found || { ...act, chiDoanIds: rows.map(r => r.chiDoanId) });
                }}>
                  <IconEdit size={14} /> Sửa
                </button>
              </div>

              <div className="adm-kpi-grid" style={{ marginTop: 12 }}>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Hợp lệ</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--success)' }}>{cOk}/{rows.length}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Chờ duyệt</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--warning)' }}>{cWait}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Từ chối</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--danger)' }}>{cRej}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Chưa gửi / Vắng</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22 }}>{cMiss}</div>
                </div>
              </div>
            </div>

            <div className="adm-toolbar">
              <div className="chips-row">
                {[
                  ['all', `Tất cả (${rows.length})`],
                  ['thieu', `Còn thiếu (${cMiss + cRej})`],
                  ['cho_duyet', `Chờ duyệt (${cWait})`],
                  ['hop_le', `Hợp lệ (${cOk})`],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`filter-chip ${monFilter === k ? 'active' : ''}`}
                    onClick={() => setMonFilter(k)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="adm-search-wrap">
                <IconSearch size={16} />
                <input
                  className="input"
                  aria-label="Tìm chi đoàn hoặc Bí thư"
                  value={monQuery}
                  onChange={e => setMonQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th className="adm-sticky-col">Chi đoàn</th>
                    <th>Trạng thái</th>
                    <th>Ảnh</th>
                    <th>Giờ gửi</th>
                    <th>Có mặt</th>
                    <th>Khoảng cách</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {monRows.length === 0 ? (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>Không có chi đoàn phù hợp.</td></tr>
                  ) : monRows.map(r => {
                    const st = TRANG_THAI_META[r.tinhTrang] || TRANG_THAI_META.vang;
                    const canMakeup = !r.trangThai || r.trangThai === 'tu_choi';
                    return (
                      <tr key={r.chiDoanId}>
                        <td className="adm-sticky-col">
                          <strong>{r.ten}</strong>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.biThu || '—'}</div>
                        </td>
                        <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                        <td>
                          {r.diemDanhId && r.coAnh ? (
                            <SecurePhoto
                              diemDanhId={r.diemDanhId}
                              coAnh={r.coAnh}
                              token={token}
                              onClick={url => onZoomPhoto(url, `Chi đoàn ${r.ten} — ${act.ten}`)}
                              style={{ width: 52, height: 39, borderRadius: 7, objectFit: 'cover', display: 'block' }}
                            />
                          ) : <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>—</span>}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{r.thoiGian || '—'}</td>
                        <td>{r.soCoMat != null ? `${r.soCoMat}${r.siSo > 0 ? `/${r.siSo}` : ''}` : '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {r.khoangCach != null ? (
                            <span style={{ color: r.khoangCach > act.banKinh ? 'var(--warning)' : 'var(--success)', fontWeight: 600 }}>
                              {formatDistance(r.khoangCach)}
                            </span>
                          ) : '—'}
                        </td>
                        <td>
                          <div className="adm-actions">
                            {r.trangThai === 'cho_duyet' && (
                              <>
                                <button type="button" className="adm-act-btn success" onClick={() => handleDecide(r.diemDanhId, 'hop_le')}>
                                  <IconCheck size={14} /> Duyệt
                                </button>
                                <button type="button" className="adm-act-btn reject" onClick={() => handleDecide(r.diemDanhId, 'tu_choi')}>
                                  <IconX size={14} /> Từ chối
                                </button>
                              </>
                            )}
                            {r.diemDanhId && (r.lat || r.lng) ? (
                              <a
                                href={`https://www.google.com/maps?q=${encodeURIComponent(`${r.lat},${r.lng}`)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="adm-act-btn"
                                title="Xem bản đồ"
                                style={{ textDecoration: 'none' }}
                              >
                                <IconExternal size={13} />
                              </a>
                            ) : null}
                            {canMakeup && (
                              <button
                                type="button"
                                className="adm-act-btn"
                                onClick={() => { setMakeup(r); setMakeupCount(''); setMakeupErr(''); }}
                              >
                                Điểm danh bù
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Make-up modal */}
        {makeup && (
          <div className="adm-modal-backdrop" onClick={() => setMakeup(null)}>
            <div className="adm-modal" style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
              <div className="sheet-header">
                <div>
                  <h3 style={{ margin: 0, fontSize: 17 }}>Điểm danh bù</h3>
                  <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Chi đoàn <strong>{makeup.ten}</strong>
                  </p>
                </div>
                <button type="button" className="icon-btn dark" onClick={() => setMakeup(null)} aria-label="Đóng">
                  <IconX size={18} />
                </button>
              </div>
              <form className="stack" onSubmit={handleMakeupSubmit}>
                {makeupErr && <div className="alert alert-error"><IconAlert size={17} /><span>{makeupErr}</span></div>}
                <div className="alert alert-info" style={{ fontSize: 12.5 }}>
                  <span>Lượt điểm danh bù sẽ được ghi nhận ngay trạng thái <strong>Hợp lệ</strong> theo giờ máy chủ.</span>
                </div>
                <label className="field">
                  <span className="field-label">
                    Số đoàn viên có mặt {makeup.siSo > 0 ? `(tối đa ${makeup.siSo})` : ''}
                  </span>
                  <input
                    className="input"
                    type="number"
                    min="1"
                    max={makeup.siSo > 0 ? makeup.siSo : undefined}
                    value={makeupCount}
                    onChange={e => setMakeupCount(e.target.value)}
                    required
                    autoFocus
                  />
                </label>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" className="btn btn-outline" onClick={() => setMakeup(null)}>Hủy</button>
                  <button type="submit" className="btn btn-primary" disabled={makeupBusy}>
                    {makeupBusy && <span className="spinner" />}
                    Xác nhận bù
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  } else {
    mainView = (
    <div className="stack">
      <div className="adm-toolbar">
        <div className="chips-row">
          {[
            ['all', `Tất cả (${list.length})`],
            ['dang_mo', 'Đang mở'],
            ['sap_mo', 'Sắp mở'],
            ['da_dong', 'Đã đóng'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`filter-chip ${phaFilter === k ? 'active' : ''}`}
              onClick={() => setPhaFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div className="adm-search-wrap" style={{ minWidth: 180 }}>
            <IconSearch size={16} />
            <input
              className="input"
              aria-label="Tìm tên hoạt động"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <IconPlus size={16} /> Tạo hoạt động
          </button>
        </div>
      </div>

      {err && <div className="alert alert-error"><IconAlert size={18} /><span>{err}</span></div>}

      {loading ? (
        <div className="loading-center"><span className="spinner dark" /> Đang tải danh sách hoạt động…</div>
      ) : filteredList.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><IconCalendar size={26} /></div>
          <h3>Chưa có hoạt động nào</h3>
          <p>Nhấn "Tạo hoạt động" để mở đợt điểm danh mới cho chi đoàn.</p>
          <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 14 }} onClick={openCreate}>
            <IconPlus size={16} /> Tạo hoạt động đầu tiên
          </button>
        </div>
      ) : (
        <div className="adm-act-grid">
          {filteredList.map(a => {
            const loai = LOAI_META[a.loai] || LOAI_META.khac;
            const phaCls = a.pha === 'dang_mo' ? 'badge-success' : a.pha === 'sap_mo' ? 'badge-primary' : 'badge-muted';
            const phaLbl = a.pha === 'dang_mo' ? 'Đang mở' : a.pha === 'sap_mo' ? 'Sắp mở' : 'Đã đóng';
            const total = a.tongYeuCau || 1;
            return (
              <div key={a.id} className="activity-card">
                <div className="activity-card-top">
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`chip ${loai.cls}`}>{loai.full}</span>
                    <span className={`badge ${phaCls}`}>{phaLbl}</span>
                  </div>
                  <div className="adm-actions">
                    <button type="button" className="adm-act-btn" title="Sửa" onClick={() => openEdit(a)}>
                      <IconEdit size={14} />
                    </button>
                    <button type="button" className="adm-act-btn danger" title="Xóa" onClick={() => handleDelete(a)}>
                      <IconTrash size={14} />
                    </button>
                  </div>
                </div>

                <h4 className="activity-name">{a.ten}</h4>

                <div className="activity-meta-grid">
                  <span className="meta-item"><IconClock size={14} /> {a.gioMo} → {a.gioDong}</span>
                  <span className="meta-item">
                    <IconMapPin size={14} /> {a.diaChi || (a.lat != null ? 'Đã ghim vị trí' : 'Chưa nhập địa chỉ')}
                  </span>
                  <span className="meta-item"><IconUsers size={14} /> {a.tongYeuCau} chi đoàn yêu cầu</span>
                </div>

                <div>
                  <div className="adm-progress-row">
                    <span>
                      Hợp lệ <strong style={{ color: 'var(--success)' }}>{a.hopLe}</strong> •
                      Chờ <strong style={{ color: 'var(--warning)' }}>{a.choDuyet}</strong> •
                      Thiếu <strong>{a.chuaGui + a.tuChoi}</strong>
                    </span>
                    <strong>{Math.round(((a.hopLe) * 100) / total)}%</strong>
                  </div>
                  <div className="adm-progress-bar">
                    <div className="adm-seg-ok" style={{ width: `${(a.hopLe * 100) / total}%` }} />
                    <div className="adm-seg-wait" style={{ width: `${(a.choDuyet * 100) / total}%` }} />
                    <div className="adm-seg-bad" style={{ width: `${(a.tuChoi * 100) / total}%` }} />
                  </div>
                </div>

                <div className="activity-footer">
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {a.loai === 'chung'
                      ? 'Hoạt động chung'
                      : a.loai === 'rieng'
                      ? 'Hoạt động riêng'
                      : 'Hoạt động khác'}
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMonitorId(a.id)}>
                    Theo dõi & bù
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    );
  }

  return (
    <>
      {mainView}

      {/* Create / Edit Activity Modal (available in both list & monitor views) */}
      {formOpen && (
        <div className="adm-modal-backdrop" onClick={() => setFormOpen(false)}>
          <div className="adm-modal wide" onClick={e => e.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>
                  {form.id ? 'Sửa hoạt động' : 'Tạo hoạt động mới'}
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Hoạt động chung sẽ tự động gán đủ {branches.length} chi đoàn.
                </p>
              </div>
              <button type="button" className="icon-btn dark" onClick={() => setFormOpen(false)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>

            <form className="stack" onSubmit={saveForm}>
              {formErr && <div className="alert alert-error"><IconAlert size={17} /><span>{formErr}</span></div>}

              <label className="field">
                <span className="field-label">Tên hoạt động *</span>
                <input
                  className="input"
                  value={form.ten}
                  onChange={e => setForm(f => ({ ...f, ten: e.target.value }))}
                  required
                />
              </label>

              <label className="field">
                <span className="field-label">Loại hoạt động</span>
                <select
                  className="adm-select"
                  value={form.loai}
                  onChange={e => setForm(f => ({ ...f, loai: e.target.value }))}
                  style={{ minHeight: 48, borderRadius: 14 }}
                >
                  <option value="chung">Hoạt động chung</option>
                  <option value="rieng">Hoạt động riêng</option>
                  <option value="khac">Hoạt động khác</option>
                </select>
              </label>

              <div className="adm-form-grid cols-2">
                <label className="field">
                  <span className="field-label">Giờ mở điểm danh *</span>
                  <input
                    className="input"
                    type="datetime-local"
                    value={form.gioMo}
                    onChange={e => setForm(f => ({ ...f, gioMo: e.target.value }))}
                    required
                  />
                </label>
                <label className="field">
                  <span className="field-label">Giờ đóng điểm danh *</span>
                  <input
                    className="input"
                    type="datetime-local"
                    value={form.gioDong}
                    onChange={e => setForm(f => ({ ...f, gioDong: e.target.value }))}
                    required
                  />
                </label>
              </div>

              <div className="card-flat" style={{ padding: 14 }}>
                <label className="field">
                  <span className="field-label">Địa chỉ / địa điểm tổ chức</span>
                  <input
                    className="input"
                    type="text"
                    value={form.diaChi}
                    onChange={e => setForm(f => ({
                      ...f,
                      diaChi: e.target.value,
                      lat: '',
                      lng: '',
                      pinLabel: '',
                    }))}
                  />
                </label>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  <button
                    type="button"
                    className="adm-act-btn"
                    onClick={lookupAddress}
                    disabled={geoBusy || !form.diaChi.trim()}
                  >
                    <IconSearch size={14} />
                    {geoBusy ? 'Đang tìm…' : 'Tìm vị trí trên bản đồ'}
                  </button>
                  <button
                    type="button"
                    className="adm-act-btn"
                    onClick={fillMyLocation}
                    disabled={locBusy}
                  >
                    <IconCrosshair size={14} />
                    {locBusy ? 'Đang lấy…' : 'Dùng vị trí hiện tại'}
                  </button>
                </div>

                {form.lat && form.lng && (
                  <div className="alert alert-success" style={{ marginTop: 10, padding: '9px 12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12.5 }}>
                      <strong>Đã ghim vị trí bản đồ:</strong> {form.pinLabel || form.diaChi || 'Vị trí đã chọn'}
                    </span>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(`${form.lat},${form.lng}`)}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#0B6B3B', fontSize: 12.5, fontWeight: 700, textDecoration: 'underline' }}
                      >
                        Xem bản đồ
                      </a>
                      <button
                        type="button"
                        onClick={() => setForm(f => ({ ...f, lat: '', lng: '', pinLabel: '' }))}
                        style={{ color: 'var(--text-secondary)', fontSize: 12.5, fontWeight: 600 }}
                      >
                        Bỏ ghim
                      </button>
                    </div>
                  </div>
                )}

                <p className="helper-note" style={{ textAlign: 'left', marginTop: 8 }}>
                  Chỉ cần nhập địa chỉ bằng tay — khi lưu, hệ thống tự thử định vị trên bản đồ. Nếu địa điểm nhỏ chưa có trên bản đồ, hoạt động vẫn lưu bình thường.
                </p>
              </div>

              {form.loai !== 'chung' && (
                <div className="stack-sm">
                  <div className="adm-toolbar">
                    <span className="field-label">Chọn chi đoàn tham gia ({form.chiDoanIds.length}/{branches.length})</span>
                    <div className="adm-actions">
                      <button
                        type="button"
                        className="adm-act-btn"
                        onClick={() => setForm(f => ({ ...f, chiDoanIds: branches.map(b => b.id) }))}
                      >
                        Chọn tất cả
                      </button>
                      <button
                        type="button"
                        className="adm-act-btn"
                        onClick={() => setForm(f => ({ ...f, chiDoanIds: [] }))}
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                  <div className="adm-search-wrap" style={{ maxWidth: 'none' }}>
                    <IconSearch size={16} />
                    <input
                      className="input"
                      aria-label="Tìm chi đoàn"
                      value={branchSearch}
                      onChange={e => setBranchSearch(e.target.value)}
                    />
                  </div>
                  <div className="adm-branch-picker">
                    {pickerBranches.map(b => {
                      const checked = form.chiDoanIds.includes(b.id);
                      return (
                        <label key={b.id} className="adm-pick-item">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={e => {
                              const on = e.target.checked;
                              setForm(f => ({
                                ...f,
                                chiDoanIds: on
                                  ? [...f.chiDoanIds, b.id]
                                  : f.chiDoanIds.filter(id => id !== b.id),
                              }));
                            }}
                          />
                          <span><strong>{b.ten}</strong></span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving && <span className="spinner" />}
                  {form.id ? 'Lưu thay đổi' : 'Tạo hoạt động'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
