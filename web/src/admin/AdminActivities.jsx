import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { formatDistance, LOAI_META, TRANG_THAI_META } from '../utils.js';
import SecurePhoto from './SecurePhoto.jsx';
import {
  IconAlert,
  IconArrowLeft,
  IconCalendar,
  IconClock,
  IconCopy,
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
    diemCoMat: '',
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
  block,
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
  const [geoCandidates, setGeoCandidates] = useState([]);
  const [geoMeta, setGeoMeta] = useState(null);
  const [showApproxCandidates, setShowApproxCandidates] = useState(false);
  const [mapInputOpen, setMapInputOpen] = useState(false);
  const [mapInputVal, setMapInputVal] = useState('');
  const [mapParseBusy, setMapParseBusy] = useState(false);

  // Live Monitor
  const [monitor, setMonitor] = useState(null);
  const [monLoading, setMonLoading] = useState(false);
  const [monFilter, setMonFilter] = useState('all');
  const [monQuery, setMonQuery] = useState('');
  const [makeupBusyId, setMakeupBusyId] = useState(null);
  const [makeupQueue, setMakeupQueue] = useState([]);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const [alertsHidden, setAlertsHidden] = useState(false);
  const [alertBusy, setAlertBusy] = useState(false);

  const [qrDialog, setQrDialog] = useState(null);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrError, setQrError] = useState('');
  const [qrCopyError, setQrCopyError] = useState('');

  async function openQr(activity) {
    setQrDialog({ activity, image: '', url: '' });
    setQrBusy(true);
    setQrError('');
    setQrCopyError('');
    try {
      const { ticket } = await api(`/api/admin/hoat-dong/${activity.id}/qr`);
      const link = new URL(window.location.href);
      link.pathname = '/';
      link.search = '';
      link.searchParams.set('checkin', String(activity.id));
      link.searchParams.set('ticket', ticket);
      const url = link.toString();
      const image = await QRCode.toDataURL(url, {
        width: 280,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      setQrDialog({ activity, image, url });
    } catch (e) {
      setQrError(e.message);
    } finally {
      setQrBusy(false);
    }
  }

  async function copyQrLink() {
    if (!qrDialog?.url) return;
    try {
      await navigator.clipboard.writeText(qrDialog.url);
      setQrCopyError('');
      onToast('Đã sao chép liên kết điểm danh');
    } catch {
      setQrCopyError('Không sao chép được tự động; hãy chọn và sao chép liên kết bên trên.');
    }
  }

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

  async function toggleAdminAttendance(row) {
    const undo = row.adminAttendance;
    if (undo && !window.confirm(`Hoàn tác ghi nhận có mặt của chi đoàn ${row.ten}? Điểm sẽ được tính lại theo dữ liệu trước đó.`)) {
      return;
    }

    setMakeupBusyId(row.chiDoanId);
    setErr('');
    try {
      await api(
        `/api/admin/hoat-dong/${monitorId}/chi-doan/${row.chiDoanId}/ghi-nhan-co-mat`,
        { method: undo ? 'DELETE' : 'POST' },
      );
      onToast(undo ? 'Đã hoàn tác ghi nhận có mặt' : 'Đã ghi nhận chi đoàn có mặt');
      await loadMonitor(monitorId);
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setMakeupBusyId(null);
    }
  }

  async function deleteAttendance(row) {
    if (!window.confirm(`Hủy lượt điểm danh của chi đoàn ${row.ten}? Ảnh và khóa thiết bị/IP liên quan sẽ được gỡ để chi đoàn có thể điểm danh lại.`)) {
      return;
    }

    setMakeupBusyId(row.chiDoanId);
    setErr('');
    try {
      await api(
        `/api/admin/hoat-dong/${monitorId}/chi-doan/${row.chiDoanId}/diem-danh`,
        { method: 'DELETE' },
      );
      onToast(`Đã hủy lượt điểm danh của chi đoàn ${row.ten}`);
      await loadMonitor(monitorId);
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setMakeupBusyId(null);
    }
  }

  async function clearAllAlerts(loai = null) {
    const label = loai === 'trung_thiet_bi'
      ? 'tất cả cảnh báo trùng thiết bị'
      : loai === 'trung_ip'
      ? 'tất cả lưu ý dùng chung mạng / hotspot'
      : 'tất cả cảnh báo';
    if (!window.confirm(`Xóa ${label} của hoạt động này?`)) return;
    setAlertBusy(true);
    setErr('');
    try {
      const qs = loai ? `?loai=${encodeURIComponent(loai)}` : '';
      await api(`/api/admin/hoat-dong/${monitorId}/canh-bao${qs}`, { method: 'DELETE' });
      onToast(`Đã xóa ${label}`);
      await loadMonitor(monitorId);
    } catch (e) {
      setErr(e.message);
    } finally {
      setAlertBusy(false);
    }
  }

  async function deleteSingleAlert(alertId) {
    setAlertBusy(true);
    setErr('');
    try {
      await api(`/api/admin/hoat-dong/${monitorId}/canh-bao/${alertId}`, { method: 'DELETE' });
      onToast('Đã xóa cảnh báo');
      await loadMonitor(monitorId);
    } catch (e) {
      setErr(e.message);
    } finally {
      setAlertBusy(false);
    }
  }

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    setAlertsExpanded(false);
    setAlertsHidden(false);
    if (monitorId) loadMonitor(monitorId);
    else setMonitor(null);
  }, [monitorId, loadMonitor]);

  useEffect(() => {
    if (!formOpen) return undefined;
    let active = true;
    api('/api/admin/dang-ky-bu')
      .then(rows => {
        if (active) setMakeupQueue(rows);
      })
      .catch(e => {
        if (active) setFormErr(e.message);
      });
    return () => {
      active = false;
    };
  }, [formOpen, api]);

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
    setGeoCandidates([]);
    setGeoMeta(null);
    setShowApproxCandidates(false);
    setMapInputOpen(false);
    setMapInputVal('');
    setFormOpen(true);
  }

  function openEdit(a) {
    setForm({
      id: a.id,
      ten: a.ten,
      loai: a.loai,
      diemCoMat: a.diemCoMat != null ? String(a.diemCoMat) : '',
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
    setGeoCandidates([]);
    setGeoMeta(null);
    setShowApproxCandidates(false);
    setMapInputOpen(false);
    setMapInputVal('');
    setFormOpen(true);
  }

  function selectGeoCandidate(candidate) {
    setForm(f => ({
      ...f,
      lat: String(candidate.lat),
      lng: String(candidate.lng),
      pinLabel: candidate.displayName || candidate.title || f.diaChi,
    }));
    setGeoCandidates([]);
  }

  async function lookupAddress() {
    const q = form.diaChi.trim();
    if (q.length < 3) {
      setFormErr('Vui lòng nhập địa chỉ rõ hơn trước khi tìm trên bản đồ.');
      return;
    }
    setGeoBusy(true);
    setFormErr('');
    setGeoCandidates([]);
    setGeoMeta(null);
    setShowApproxCandidates(false);
    try {
      const data = await api(`/api/admin/geocode?q=${encodeURIComponent(q)}`);
      const results = Array.isArray(data.results) ? data.results : [];
      const approxOnly = Boolean(data.hasHouseNumber && !results.some(item => item.exactHouseNumber));
      setGeoMeta({
        hasHouseNumber: Boolean(data.hasHouseNumber),
        fallbackUsed: Boolean(data.fallbackUsed),
        approxOnly,
        source: data.source || 'osm',
        providerNote: data.providerNote || '',
        count: results.length,
      });
      if (results.length === 1 && results[0].inHue && !approxOnly) {
        selectGeoCandidate(results[0]);
      } else {
        setForm(f => ({ ...f, lat: '', lng: '', pinLabel: '' }));
        setGeoCandidates(results);
        if (approxOnly) setMapInputOpen(true);
      }
    } catch (e) {
      setFormErr(e.message);
    } finally {
      setGeoBusy(false);
    }
  }

  async function applyMapInput() {
    const value = mapInputVal.trim();
    if (!value) return;
    setMapParseBusy(true);
    setFormErr('');
    try {
      const found = await api(`/api/admin/geocode/parse?value=${encodeURIComponent(value)}`);
      setForm(f => ({
        ...f,
        diaChi: f.diaChi.trim() || found.displayName,
        lat: String(found.lat),
        lng: String(found.lng),
        pinLabel: found.displayName,
      }));
      setGeoCandidates([]);
      setGeoMeta({
        hasHouseNumber: false,
        fallbackUsed: false,
        source: found.source || 'coords',
        providerNote: '',
        count: 1,
      });
      setMapInputVal('');
      setMapInputOpen(false);
    } catch (e) {
      setFormErr(e.message);
    } finally {
      setMapParseBusy(false);
    }
  }

  function fillMyLocation() {
    if (!navigator.geolocation) {
      setFormErr('Trình duyệt không hỗ trợ lấy vị trí.');
      return;
    }
    setLocBusy(true);
    setFormErr('');
    setGeoCandidates([]);
    setGeoMeta(null);
    navigator.geolocation.getCurrentPosition(
      async p => {
        const lat = String(p.coords.latitude);
        const lng = String(p.coords.longitude);
        setForm(f => ({
          ...f,
          diaChi: '',
          lat,
          lng,
          pinLabel: 'Vị trí hiện tại của bạn',
        }));
        try {
          const found = await api(`/api/admin/geocode/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`);
          setForm(f => ({
            ...f,
            diaChi: found.displayName,
            lat,
            lng,
            pinLabel: found.displayName,
          }));
        } catch (e) {
          setFormErr(`Đã ghim tọa độ GPS nhưng chưa tra được địa chỉ: ${e.message}`);
        } finally {
          setLocBusy(false);
        }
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
        diemCoMat: form.diemCoMat,
        diaChi: form.diaChi.trim(),
        gioMo: form.gioMo,
        gioDong: form.gioDong,
        lat: form.lat.trim(),
        lng: form.lng.trim(),
        chiDoanIds: form.chiDoanIds,
      };
      if (form.id) {
        const res = await api(`/api/admin/hoat-dong/${form.id}`, { method: 'PUT', body: payload });
        const keptCount = (res.keptWithData || 0) + (res.keptForMakeup || 0);
        let msg = keptCount
          ? `Đã cập nhật (giữ lại ${keptCount} chi đoàn đã có dữ liệu hoặc đăng ký đi bù)`
          : 'Đã cập nhật hoạt động';
        if (payload.diaChi && !res.geocoded) {
          msg += ' • Chưa ghim vị trí bản đồ (chưa thể tạo QR)';
        }
        onToast(msg);
      } else {
        const res = await api('/api/admin/hoat-dong', { method: 'POST', body: payload });
        let msg = form.loai === 'chung'
          ? `Đã tạo hoạt động chung (gán đủ ${branches.length} chi đoàn)`
          : 'Đã tạo hoạt động thành công';
        if (payload.diaChi && !res.geocoded) {
          msg += ' • Chưa ghim vị trí bản đồ (chưa thể tạo QR)';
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
    const matches = q
      ? branches.filter(b => b.ten.toLowerCase().includes(q) || (b.biThu || '').toLowerCase().includes(q))
      : branches;
    return [...matches].sort((a, b) => {
      const aPending = makeupQueue.some(item => item.chiDoanId === a.id && item.trangThai === 'cho_xep_lich');
      const bPending = makeupQueue.some(item => item.chiDoanId === b.id && item.trangThai === 'cho_xep_lich');
      if (aPending !== bPending) return aPending ? -1 : 1;
      return a.ten.localeCompare(b.ten, 'vi');
    });
  }, [branches, branchSearch, makeupQueue]);
  const makeupQueueByBranch = useMemo(
    () => new Map(makeupQueue.map(item => [item.chiDoanId, item])),
    [makeupQueue],
  );
  const selectedBranches = useMemo(
    () => branches.filter(branch => form.chiDoanIds.includes(branch.id)),
    [branches, form.chiDoanIds],
  );

  const monRows = useMemo(() => {
    if (!monitor) return [];
    const q = monQuery.trim().toLowerCase();
    return monitor.chiDoans.filter(r => {
      if (monFilter === 'thieu' && (r.trangThai === 'hop_le' || r.trangThai === 'cho_duyet' || r.adminAttendance)) return false;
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
    const cRej = rows.filter(r => r.trangThai === 'tu_choi').length;
    const cAdmin = rows.filter(r => r.adminAttendance).length;
    const cMiss = rows.filter(r => !r.trangThai && !r.adminAttendance).length;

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
                <div className="adm-actions">
                  <button type="button" className="adm-act-btn" onClick={() => openQr(act)}>
                    QR điểm danh
                  </button>
                  <button type="button" className="adm-act-btn" onClick={() => {
                    const found = list.find(x => x.id === act.id);
                    openEdit(found || { ...act, chiDoanIds: rows.map(r => r.chiDoanId) });
                  }}>
                    <IconEdit size={14} /> Sửa
                  </button>
                </div>
              </div>

              <div className="adm-kpi-grid" style={{ marginTop: 12 }}>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Hợp lệ</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--success)' }}>{cOk}/{rows.length}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Từ chối</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--danger)' }}>{cRej}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Chưa gửi / Vắng</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22 }}>{cMiss}</div>
                </div>
                <div className="adm-kpi" style={{ padding: 12 }}>
                  <span className="adm-kpi-label">Admin ghi nhận có mặt</span>
                  <div className="adm-kpi-num" style={{ fontSize: 22, color: 'var(--success)' }}>{cAdmin}</div>
                </div>
              </div>
            </div>

            {monitor?.alerts?.length > 0 && (() => {
              const deviceAlerts = monitor.alerts.filter(a => a.loai === 'trung_thiet_bi');
              const ipAlerts = monitor.alerts.filter(a => a.loai === 'trung_ip');
              const hasDeviceAlert = deviceAlerts.length > 0;
              if (alertsHidden) return null;
              return (
                <div
                  className="adm-panel"
                  style={{
                    padding: alertsExpanded ? 14 : '10px 14px',
                    borderColor: hasDeviceAlert ? '#FCA5A5' : '#FCD34D',
                    background: hasDeviceAlert ? '#FEF2F2' : '#FFFBEB',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
                      <IconAlert size={17} style={{ color: hasDeviceAlert ? '#991B1B' : '#92400E', flexShrink: 0 }} />
                      <strong style={{ color: hasDeviceAlert ? '#991B1B' : '#92400E', fontSize: 13.5 }}>
                        {hasDeviceAlert ? 'Cảnh báo điểm danh hộ' : 'Lưu ý dùng chung mạng / hotspot'}
                      </strong>
                      {deviceAlerts.length > 0 && (
                        <span className="badge badge-danger">{deviceAlerts.length} trùng thiết bị</span>
                      )}
                      {ipAlerts.length > 0 && (
                        <span className="badge badge-warning">{ipAlerts.length} cùng mạng / hotspot</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="adm-act-btn"
                        onClick={() => setAlertsExpanded(v => !v)}
                      >
                        {alertsExpanded ? 'Thu gọn' : 'Xem chi tiết'}
                      </button>
                      <button
                        type="button"
                        className="adm-act-btn danger"
                        onClick={() => clearAllAlerts(null)}
                        disabled={alertBusy}
                        title="Xóa toàn bộ cảnh báo của hoạt động này"
                      >
                        <IconTrash size={13} /> Xóa hết
                      </button>
                      <button
                        type="button"
                        className="icon-btn dark"
                        style={{ width: 30, height: 30 }}
                        onClick={() => setAlertsHidden(true)}
                        aria-label="Ẩn thông báo cảnh báo"
                        title="Tạm ẩn thông báo"
                      >
                        <IconX size={16} />
                      </button>
                    </div>
                  </div>

                  {alertsExpanded && (
                    <div className="stack-sm" style={{ marginTop: 12 }}>
                      {deviceAlerts.length > 0 && (
                        <div className="stack-sm">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#991B1B' }}>
                              Trùng thiết bị — Đã chặn ({deviceAlerts.length})
                            </span>
                            {ipAlerts.length > 0 && (
                              <button
                                type="button"
                                className="adm-act-btn danger"
                                onClick={() => clearAllAlerts('trung_thiet_bi')}
                                disabled={alertBusy}
                              >
                                Xóa nhóm này
                              </button>
                            )}
                          </div>
                          {deviceAlerts.map(alert => (
                            <div
                              key={alert.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 10,
                                flexWrap: 'wrap',
                                padding: '8px 12px',
                                borderRadius: 10,
                                background: '#fff',
                                border: '1px solid #FECACA',
                              }}
                            >
                              <strong style={{ color: '#991B1B', fontSize: 13 }}>{alert.message}</strong>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                {alert.soLan > 1 && (
                                  <span className="badge badge-warning">Thử {alert.soLan} lần</span>
                                )}
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{alert.updatedAt}</span>
                                <button
                                  type="button"
                                  className="icon-btn dark"
                                  style={{ width: 26, height: 26 }}
                                  onClick={() => deleteSingleAlert(alert.id)}
                                  disabled={alertBusy}
                                  aria-label="Xóa cảnh báo này"
                                  title="Xóa cảnh báo này"
                                >
                                  <IconX size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {ipAlerts.length > 0 && (
                        <div className="stack-sm">
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#92400E' }}>
                              Cùng mạng / hotspot 4G ({ipAlerts.length})
                            </span>
                            {deviceAlerts.length > 0 && (
                              <button
                                type="button"
                                className="adm-act-btn"
                                onClick={() => clearAllAlerts('trung_ip')}
                                disabled={alertBusy}
                              >
                                Xóa nhóm này
                              </button>
                            )}
                          </div>
                          {ipAlerts.map(alert => (
                            <div
                              key={alert.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: 10,
                                flexWrap: 'wrap',
                                padding: '8px 12px',
                                borderRadius: 10,
                                background: '#fff',
                                border: '1px solid #FDE68A',
                              }}
                            >
                              <strong style={{ color: '#92400E', fontSize: 13 }}>{alert.message}</strong>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                {alert.soLan > 1 && (
                                  <span className="badge badge-warning">Thử {alert.soLan} lần</span>
                                )}
                                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{alert.updatedAt}</span>
                                <button
                                  type="button"
                                  className="icon-btn dark"
                                  style={{ width: 26, height: 26 }}
                                  onClick={() => deleteSingleAlert(alert.id)}
                                  disabled={alertBusy}
                                  aria-label="Xóa lưu ý này"
                                  title="Xóa lưu ý này"
                                >
                                  <IconX size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="adm-toolbar">
              <div className="chips-row">
                {[
                  ['all', `Tất cả (${rows.length})`],
                  ['thieu', `Còn thiếu (${cMiss + cRej})`],
                  ['hop_le', `Hợp lệ (${cOk})`],
                  ['admin_ghi_nhan', `Admin ghi nhận (${cAdmin})`],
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
                {alertsHidden && monitor?.alerts?.length > 0 && (
                  <button
                    type="button"
                    className="filter-chip"
                    style={{ borderColor: '#FCA5A5', color: '#991B1B', background: '#FEF2F2' }}
                    onClick={() => setAlertsHidden(false)}
                  >
                    <IconAlert size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                    Cảnh báo ({monitor.alerts.length})
                  </button>
                )}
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
                    return (
                      <tr key={r.chiDoanId} className={r.diBu ? 'adm-makeup-row' : undefined}>
                        <td className="adm-sticky-col">
                          <strong>{r.ten}</strong>
                          {r.adminAttendance ? (
                            <span className="badge badge-success">Admin ghi nhận có mặt</span>
                          ) : r.diBu ? (
                            <span className="adm-makeup-tag">Đi bù</span>
                          ) : null}
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{r.biThu || '—'}</div>
                        </td>
                        <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                        <td>
                          {r.diemDanhId && r.coAnh ? (
                            <SecurePhoto
                              diemDanhId={r.diemDanhId}
                              coAnh={r.coAnh}
                              token={token}
                              block={block}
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
                            {r.adminAttendance ? (
                              <button
                                type="button"
                                className="adm-act-btn"
                                onClick={() => toggleAdminAttendance(r)}
                                disabled={makeupBusyId === r.chiDoanId}
                                title="Hoàn tác ghi nhận có mặt"
                              >
                                {makeupBusyId === r.chiDoanId ? 'Đang xử lý…' : 'Hoàn tác'}
                              </button>
                            ) : act.pha !== 'sap_mo'
                              && ['chung', 'rieng'].includes(act.loai)
                              && (!r.trangThai || r.trangThai === 'tu_choi') ? (
                              <button
                                type="button"
                                className="adm-act-btn"
                                onClick={() => toggleAdminAttendance(r)}
                                disabled={makeupBusyId === r.chiDoanId}
                                title="Ghi nhận chi đoàn có mặt khi không có điện thoại"
                              >
                                {makeupBusyId === r.chiDoanId ? 'Đang xử lý…' : 'Ghi nhận có mặt'}
                              </button>
                            ) : null}
                            {r.diemDanhId ? (
                              <button
                                type="button"
                                className="adm-act-btn danger"
                                onClick={() => deleteAttendance(r)}
                                disabled={makeupBusyId === r.chiDoanId}
                                title="Hủy lượt điểm danh và gỡ khóa thiết bị/IP"
                              >
                                <IconTrash size={13} /> Hủy lượt
                              </button>
                            ) : null}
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
                      Từ chối <strong style={{ color: 'var(--danger)' }}>{a.tuChoi}</strong> •
                      Chưa gửi <strong>{a.chuaGui}</strong>
                    </span>
                    <strong>{Math.round(((a.hopLe) * 100) / total)}%</strong>
                  </div>
                  <div className="adm-progress-bar">
                    <div className="adm-seg-ok" style={{ width: `${(a.hopLe * 100) / total}%` }} />
                    <div className="adm-seg-bad" style={{ width: `${(a.tuChoi * 100) / total}%` }} />
                  </div>
                </div>

                <div className="activity-footer">
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {a.loai === 'chung'
                      ? 'Hoạt động chung'
                      : a.loai === 'rieng'
                      ? 'Hoạt động riêng'
                      : a.loai === 'dac_thu'
                      ? 'Hoạt động đặc thù'
                      : 'Hoạt động khác'}
                  </span>
                  <div className="adm-actions">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openQr(a)}>
                      QR điểm danh
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMonitorId(a.id)}>
                      Theo dõi
                    </button>
                  </div>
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

      {qrDialog && (
        <div className="adm-modal-backdrop" onClick={() => setQrDialog(null)}>
          <div className="adm-modal" style={{ maxWidth: 430 }} onClick={event => event.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>QR điểm danh</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  {qrDialog.activity.ten}
                </p>
              </div>
              <button type="button" className="icon-btn dark" onClick={() => setQrDialog(null)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            {qrBusy ? (
              <div className="loading-center"><span className="spinner dark" /> Đang tạo mã QR…</div>
            ) : qrError ? (
              <div className="alert alert-error" role="alert"><IconAlert size={18} /><span>{qrError}</span></div>
            ) : (
              <div className="stack-sm">
                <img
                  src={qrDialog.image}
                  alt={`Mã QR điểm danh ${qrDialog.activity.ten}`}
                  style={{ width: 280, maxWidth: '100%', alignSelf: 'center', imageRendering: 'pixelated' }}
                />
                <div className="alert alert-info" style={{ fontSize: 12.5 }}>
                  <IconAlert size={17} />
                  <span>Mã chỉ dùng cho hoạt động này và hết hạn sau giờ đóng điểm danh. Hãy chỉ chia sẻ cho người tham gia.</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Hạn điểm danh: {qrDialog.activity.gioDong}
                </div>
                <input className="input" value={qrDialog.url} readOnly aria-label="Liên kết điểm danh" />
                <button type="button" className="btn btn-outline" onClick={copyQrLink}>
                  <IconCopy size={16} /> Sao chép liên kết
                </button>
                {qrCopyError && <p className="helper-note">{qrCopyError}</p>}
              </div>
            )}
          </div>
        </div>
      )}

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
                  <option value="dac_thu">Hoạt động đặc thù</option>
                  <option value="khac">Hoạt động khác</option>
                </select>
              </label>

              {form.loai === 'chung' && makeupQueue.some(item => item.trangThai === 'cho_xep_lich') && (
                <div className="alert alert-warning">
                  <IconAlert size={17} />
                  <span>
                    Có {makeupQueue.filter(item => item.trangThai === 'cho_xep_lich').length} chi đoàn đăng ký bù;
                    hoạt động chung sẽ tự gán các chi đoàn này vì bao gồm toàn bộ chi đoàn.
                  </span>
                </div>
              )}

              {form.loai === 'dac_thu' && (
                <div className="card-flat stack-sm" style={{ padding: 14 }}>
                  <label className="field">
                    <span className="field-label">Điểm cộng khi tham gia *</span>
                    <input
                      className="input"
                      type="number"
                      min="1"
                      max="2147483647"
                      step="1"
                      value={form.diemCoMat}
                      onChange={e => setForm(f => ({ ...f, diemCoMat: e.target.value }))}
                      required
                    />
                  </label>
                  <p className="helper-note" style={{ margin: 0 }}>
                    Điểm này áp dụng cho chi đoàn được chọn; hoạt động đặc thù không trừ điểm khi vắng.
                  </p>
                </div>
              )}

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
                    placeholder="Ví dụ: 25 Lê Lợi, Huế hoặc Chợ Đông Ba"
                    value={form.diaChi}
                    onChange={e => {
                      setGeoCandidates([]);
                      setGeoMeta(null);
                      setForm(f => ({
                        ...f,
                        diaChi: e.target.value,
                        lat: '',
                        lng: '',
                        pinLabel: '',
                      }));
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        lookupAddress();
                      }
                    }}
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
                  <button
                    type="button"
                    className="adm-act-btn"
                    onClick={() => setMapInputOpen(o => !o)}
                  >
                    <IconMapPin size={14} />
                    {mapInputOpen ? 'Ẩn ô dán link' : 'Dán link Google Maps / tọa độ'}
                  </button>
                </div>

                {mapInputOpen && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    <input
                      className="input"
                      type="text"
                      style={{ flex: '1 1 220px' }}
                      placeholder="16.47244, 107.58864 hoặc link https://www.google.com/maps/..."
                      value={mapInputVal}
                      onChange={e => setMapInputVal(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          applyMapInput();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={applyMapInput}
                      disabled={mapParseBusy || !mapInputVal.trim()}
                    >
                      {mapParseBusy ? 'Đang đọc…' : 'Áp dụng'}
                    </button>
                  </div>
                )}

                {geoCandidates.length > 0 && (() => {
                  const approxOnly = Boolean(geoMeta?.approxOnly);
                  const googleSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    /huế|hue/i.test(form.diaChi) ? form.diaChi : `${form.diaChi}, Thành phố Huế`,
                  )}`;
                  const visibleList = approxOnly && !showApproxCandidates ? [] : geoCandidates;
                  return (
                    <div className="stack-sm" style={{ marginTop: 10 }}>
                      {geoMeta?.providerNote && (
                        <div className="alert alert-warning" style={{ padding: '8px 12px', fontSize: 12.5 }}>
                          <IconAlert size={16} />
                          <span>{geoMeta.providerNote}</span>
                        </div>
                      )}
                      {approxOnly ? (
                        <div className="alert alert-warning" style={{ padding: '10px 12px', fontSize: 12.5, flexDirection: 'column', alignItems: 'flex-start', gap: 8 }}>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                            <IconAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                            <span>
                              <strong>{geoMeta?.source === 'google' ? 'Google Maps' : 'OpenStreetMap'} chưa tìm được đúng số nhà</strong> cho <strong>{form.diaChi}</strong> (chỉ có đoạn đường nên dễ lệch vị trí).
                              {geoMeta?.source !== 'google' && ' Bạn có thể bật Google Maps Geocoding API (thêm GOOGLE_MAPS_API_KEY trên Vercel) hoặc mở Google Maps bên dưới để copy đúng link / tọa độ dán vào ô phía trên.'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <a
                              href={googleSearchUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="adm-act-btn"
                              style={{ textDecoration: 'none' }}
                            >
                              <IconExternal size={13} /> Mở Google Maps tìm đúng số nhà
                            </a>
                            <button
                              type="button"
                              className="adm-act-btn"
                              onClick={() => setShowApproxCandidates(v => !v)}
                            >
                              {showApproxCandidates ? 'Ẩn gợi ý đoạn đường' : `Xem ${geoCandidates.length} đoạn đường gần đúng`}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="alert alert-info" style={{ padding: '8px 12px', fontSize: 12.5 }}>
                          <IconAlert size={16} />
                          <span>
                            Tìm thấy <strong>{geoCandidates.length}</strong> vị trí
                            {geoMeta?.source === 'google' ? ' (Google Maps)' : ' (OpenStreetMap)'}
                            {' '}— hãy chọn đúng địa điểm tổ chức:
                          </span>
                        </div>
                      )}
                      {visibleList.map((c, idx) => (
                        <div
                          key={`${c.lat}-${c.lng}-${idx}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            flexWrap: 'wrap',
                            padding: '9px 12px',
                            borderRadius: 10,
                            background: '#fff',
                            border: '1px solid var(--border-strong)',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                            <div style={{ fontWeight: 700, fontSize: 13.5, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <span>{c.title}</span>
                              {!c.inHue && <span className="badge badge-danger">Ngoài TP. Huế</span>}
                              {geoMeta?.hasHouseNumber && !c.exactHouseNumber && (
                                <span className="badge badge-warning">Gần đúng cấp đường</span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                              {c.displayName}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <a
                              href={`https://www.google.com/maps?q=${encodeURIComponent(`${c.lat},${c.lng}`)}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ color: 'var(--brand)', fontSize: 12, fontWeight: 600, textDecoration: 'underline', whiteSpace: 'nowrap' }}
                            >
                              Xem Map
                            </a>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => selectGeoCandidate(c)}
                            >
                              Chọn
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {form.lat && form.lng && (() => {
                  const latNum = Number(form.lat);
                  const lngNum = Number(form.lng);
                  const validCoords = Number.isFinite(latNum) && Number.isFinite(lngNum);
                  const embedUrl = validCoords
                    ? `https://www.openstreetmap.org/export/embed.html?bbox=${lngNum - 0.0035}%2C${latNum - 0.0022}%2C${lngNum + 0.0035}%2C${latNum + 0.0022}&layer=mapnik&marker=${latNum}%2C${lngNum}`
                    : '';
                  return (
                    <div className="stack-sm" style={{ marginTop: 10 }}>
                      <div className="alert alert-success" style={{ padding: '9px 12px', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12.5 }}>
                          <strong>Đã ghim vị trí bản đồ:</strong> {form.pinLabel || form.diaChi || 'Vị trí đã chọn'}
                          {geoMeta?.source === 'google' && (
                            <span className="badge badge-success" style={{ marginLeft: 6 }}>Google Maps</span>
                          )}
                          {geoMeta?.source === 'osm' && (
                            <span className="badge badge-muted" style={{ marginLeft: 6 }}>OpenStreetMap</span>
                          )}
                          {geoMeta?.providerNote && (
                            <span style={{ display: 'block', color: '#92400E', marginTop: 2 }}>
                              {geoMeta.providerNote}
                            </span>
                          )}
                          {geoMeta?.fallbackUsed && geoMeta?.hasHouseNumber && (
                            <span style={{ display: 'block', color: '#92400E', marginTop: 2 }}>
                              Lưu ý: bản đồ chưa có số nhà chính xác, hãy đối chiếu khung bản đồ bên dưới (hoặc dán link Google Maps).
                            </span>
                          )}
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
                            onClick={() => {
                              setGeoMeta(null);
                              setForm(f => ({ ...f, lat: '', lng: '', pinLabel: '' }));
                            }}
                            style={{ color: 'var(--text-secondary)', fontSize: 12.5, fontWeight: 600 }}
                          >
                            Bỏ ghim
                          </button>
                        </div>
                      </div>
                      {embedUrl && (
                        <iframe
                          title="Xem trước vị trí hoạt động"
                          src={embedUrl}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          style={{
                            width: '100%',
                            height: 190,
                            border: '1px solid var(--border-strong)',
                            borderRadius: 12,
                            background: '#EEF3FA',
                          }}
                        />
                      )}
                    </div>
                  );
                })()}

                <p className="helper-note" style={{ textAlign: 'left', marginTop: 8 }}>
                  Khi nhập tay, hệ thống hiển thị nhiều kết quả phù hợp ở TP. Huế để bạn chọn đúng vị trí (không tự đoán bừa). Nếu hẻm/kiệt chưa có trên OpenStreetMap, hãy mở Google Maps, copy tọa độ hoặc link đầy đủ rồi bấm <strong>Dán link Google Maps / tọa độ</strong>.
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
                      placeholder="Gõ để lọc — cần bấm thẻ để chọn"
                      value={branchSearch}
                      onChange={e => setBranchSearch(e.target.value)}
                    />
                  </div>
                  {selectedBranches.length > 0 && (
                    <div className="adm-selected-branches" aria-label="Chi đoàn đã chọn">
                      {selectedBranches.map(branch => (
                        <button
                          key={branch.id}
                          type="button"
                          className="adm-selected-branch"
                          onClick={() => setForm(f => ({
                            ...f,
                            chiDoanIds: f.chiDoanIds.filter(id => id !== branch.id),
                          }))}
                          aria-label={`Bỏ chọn ${branch.ten}`}
                          title={`Bỏ chọn ${branch.ten}`}
                        >
                          <span>{branch.ten}</span>
                          {makeupQueueByBranch.get(branch.id)?.trangThai === 'cho_xep_lich' && (
                            <span className="adm-makeup-priority-tag">Ưu tiên bù</span>
                          )}
                          <IconX size={14} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="adm-branch-picker">
                    {pickerBranches.map(b => {
                      const checked = form.chiDoanIds.includes(b.id);
                      const request = makeupQueueByBranch.get(b.id);
                      const waitingForActivity = request?.trangThai === 'cho_xep_lich';
                      const assignedHere = request?.trangThai === 'da_xep_lich' && request.hoatDongId === form.id;
                      return (
                        <label
                          key={b.id}
                          className={`adm-pick-item ${checked ? 'selected' : ''} ${waitingForActivity || assignedHere ? 'makeup-priority' : ''}`}
                        >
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
                          <span className="adm-pick-copy">
                            <strong>{b.ten}</strong>
                            <small>{b.ma || 'Chi đoàn'}{b.siSo > 0 ? ` · ${b.siSo} đoàn viên` : ''}</small>
                            {waitingForActivity && <small className="adm-makeup-priority-tag">Đã đăng ký bù — ưu tiên</small>}
                            {assignedHere && <small className="adm-makeup-priority-tag">Đã xếp vào hoạt động này</small>}
                            {request?.trangThai === 'da_xep_lich' && !assignedHere && (
                              <small>Đang xếp: {request.hoatDongTen || 'hoạt động khác'}</small>
                            )}
                          </span>
                        </label>
                      );
                    })}
                    {pickerBranches.length === 0 && (
                      <div className="adm-picker-empty">Không có chi đoàn khớp từ khóa.</div>
                    )}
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
