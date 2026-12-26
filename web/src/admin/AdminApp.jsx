import { useCallback, useEffect, useRef, useState } from 'react';
import './admin.css';
import AdminOverview from './AdminOverview.jsx';
import AdminActivities from './AdminActivities.jsx';
import AdminReview from './AdminReview.jsx';
import AdminBranches from './AdminBranches.jsx';
import AdminStats from './AdminStats.jsx';
import PasswordForm from '../components/PasswordForm.jsx';
import {
  BrandMark,
  IconAlert,
  IconBarChart,
  IconCalendar,
  IconCheckCircle,
  IconClipboardCheck,
  IconGrid,
  IconLock,
  IconLogOut,
  IconRefresh,
  IconUsers,
  IconX,
} from '../components/Icons.jsx';

const NAV = [
  { key: 'overview', label: 'Tổng quan', title: 'Tổng quan quản trị', sub: 'Theo dõi nhanh tình hình điểm danh toàn phường', Icon: IconGrid },
  { key: 'activities', label: 'Hoạt động', title: 'Quản lý hoạt động', sub: 'Tạo hoạt động chung/riêng, theo dõi trực tiếp và điểm danh bù', Icon: IconCalendar },
  { key: 'review', label: 'Duyệt', title: 'Duyệt điểm danh & đi bù', sub: 'Kiểm tra ảnh chụp, vị trí GPS và duyệt đơn đăng kí đi bù', Icon: IconClipboardCheck },
  { key: 'branches', label: 'Chi đoàn', title: 'Quản lý chi đoàn', sub: 'Cập nhật sĩ số, Bí thư, thêm chi đoàn và đặt lại mật khẩu', Icon: IconUsers },
  { key: 'stats', label: 'BXH', title: 'Bảng xếp hạng & xuất Excel', sub: 'BXH hoạt động chung, BXH hoạt động riêng và xuất Excel', Icon: IconBarChart },
];

export default function AdminApp({ token, userName, onLogout }) {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [monitorId, setMonitorId] = useState(null);
  const [createTrigger, setCreateTrigger] = useState(false);
  const [zoom, setZoom] = useState(null); // { url, caption }
  const [pwOpen, setPwOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const showToast = useCallback(text => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const adminApi = useCallback(
    async (url, { method = 'GET', body } = {}) => {
      const isForm = body instanceof FormData;
      const r = await fetch(url, {
        method,
        body: body !== undefined ? (isForm ? body : JSON.stringify(body)) : undefined,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) {
        onLogout(data.loi || 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
        throw new Error(data.loi || 'Phiên đăng nhập đã hết hạn');
      }
      if (!r.ok) throw new Error(data.loi || 'Không kết nối được máy chủ');
      return data;
    },
    [token, onLogout],
  );

  const reloadAll = useCallback(async () => {
    setErr('');
    try {
      const [ov, cds] = await Promise.all([
        adminApi('/api/admin/overview'),
        adminApi('/api/admin/chi-doan'),
      ]);
      setOverview(ov);
      setBranches(cds);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }, [adminApi]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  async function quickReview(id, trangThai) {
    try {
      await adminApi(`/api/admin/diem-danh/${id}/duyet`, {
        method: 'POST',
        body: { trangThai },
      });
      showToast(trangThai === 'hop_le' ? 'Đã duyệt hợp lệ' : 'Đã từ chối lượt điểm danh');
      await reloadAll();
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleChangePw({ cu, moi }) {
    await adminApi('/api/doi-mat-khau', { method: 'POST', body: { cu, moi } });
    setPwOpen(false);
    showToast('Đã đổi mật khẩu quản trị thành công!');
  }

  const pendingBuCount = overview?.counts?.choDuyetBu || 0;
  const pendingCount = (overview?.counts?.choDuyet || 0) + pendingBuCount;
  const activeNav = NAV.find(n => n.key === tab) || NAV[0];

  return (
    <div className="adm-layout">
      {/* Desktop Sidebar */}
      <aside className="adm-sidebar">
        <div className="adm-side-brand">
          <BrandMark size={44} />
          <div>
            <h1>Hệ thống điểm danh</h1>
            <p>Đoàn Phường Phú Xuân<br />Thành phố Huế</p>
          </div>
        </div>

        <nav className="adm-side-nav" aria-label="Menu quản trị">
          {NAV.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              className={`adm-side-btn ${tab === key ? 'active' : ''}`}
              onClick={() => { setTab(key); if (key !== 'activities') setMonitorId(null); }}
            >
              <Icon size={19} />
              <span>{label}</span>
              {key === 'review' && pendingCount > 0 && (
                <span className="adm-side-badge">{pendingCount}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="adm-side-foot">
          <div className="adm-side-user">
            <strong>Ban Chấp hành Đoàn</strong>
            Tài khoản: {userName}
          </div>
          <button type="button" className="adm-side-btn" onClick={() => setPwOpen(true)}>
            <IconLock size={17} /> <span>Đổi mật khẩu</span>
          </button>
          <button type="button" className="adm-side-btn" onClick={() => onLogout('')}>
            <IconLogOut size={17} /> <span>Đăng xuất</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="adm-main">
        {/* Mobile Header */}
        <header className="adm-mobile-header">
          <div className="header-brand">
            <BrandMark size={36} />
            <div style={{ minWidth: 0 }}>
              <h1 className="header-title">{activeNav.label} • Quản trị</h1>
              <div className="header-sub">Đoàn Phường Phú Xuân – TP. Huế</div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="icon-btn" onClick={() => setPwOpen(true)} aria-label="Đổi mật khẩu">
              <IconLock size={18} />
            </button>
            <button type="button" className="icon-btn" onClick={() => onLogout('')} aria-label="Đăng xuất">
              <IconLogOut size={18} />
            </button>
          </div>
        </header>

        {/* Desktop Topbar */}
        <div className="adm-topbar">
          <div>
            <h2>{activeNav.title}</h2>
            <p>{activeNav.sub}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {overview?.serverNowText && (
              <span className="chip chip-blue">Giờ máy chủ: {overview.serverNowText}</span>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={reloadAll}>
              <IconRefresh size={15} /> Làm mới
            </button>
          </div>
        </div>

        <main className="adm-content">
          {err && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={18} /> <span>{err}</span>
            </div>
          )}

          {loading ? (
            <div className="loading-center">
              <span className="spinner dark" style={{ width: 28, height: 28 }} />
              <span>Đang tải dữ liệu quản trị…</span>
            </div>
          ) : tab === 'overview' ? (
            <AdminOverview
              data={overview}
              token={token}
              onNavigate={setTab}
              onOpenCreateActivity={() => {
                setTab('activities');
                setMonitorId(null);
                setCreateTrigger(true);
              }}
              onMonitorActivity={id => {
                setMonitorId(id);
                setTab('activities');
              }}
              onReviewDecision={quickReview}
              onZoomPhoto={(url, caption) => setZoom({ url, caption })}
            />
          ) : tab === 'activities' ? (
            <AdminActivities
              api={adminApi}
              token={token}
              branches={branches}
              monitorId={monitorId}
              setMonitorId={setMonitorId}
              createTrigger={createTrigger}
              onClearCreateTrigger={() => setCreateTrigger(false)}
              onChanged={reloadAll}
              onToast={showToast}
              onZoomPhoto={(url, caption) => setZoom({ url, caption })}
            />
          ) : tab === 'review' ? (
            <AdminReview
              api={adminApi}
              token={token}
              pendingBuCount={pendingBuCount}
              onChanged={reloadAll}
              onToast={showToast}
              onZoomPhoto={(url, caption) => setZoom({ url, caption })}
            />
          ) : tab === 'branches' ? (
            <AdminBranches
              api={adminApi}
              branches={branches}
              onReload={reloadAll}
              onToast={showToast}
            />
          ) : (
            <AdminStats api={adminApi} token={token} onToast={showToast} />
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="adm-mobile-nav" aria-label="Điều hướng quản trị">
        {NAV.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            className={`nav-tab ${tab === key ? 'active' : ''}`}
            onClick={() => { setTab(key); if (key !== 'activities') setMonitorId(null); }}
          >
            <Icon size={20} />
            <span>{label}</span>
            {key === 'review' && pendingCount > 0 && <span className="nav-badge">{pendingCount}</span>}
          </button>
        ))}
      </nav>

      {/* Photo Zoom Modal */}
      {zoom && (
        <div className="adm-modal-backdrop" onClick={() => setZoom(null)}>
          <div className="adm-modal wide" style={{ padding: 14 }} onClick={e => e.stopPropagation()}>
            <div className="sheet-header" style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: 15 }}>{zoom.caption}</strong>
              <button type="button" className="icon-btn dark" onClick={() => setZoom(null)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            <img src={zoom.url} alt={zoom.caption} className="adm-zoom-img" />
          </div>
        </div>
      )}

      {/* Change Password Modal */}
      {pwOpen && (
        <div className="adm-modal-backdrop" onClick={() => setPwOpen(false)}>
          <div className="adm-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="sheet-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 18 }}>Đổi mật khẩu quản trị</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Tài khoản {userName}
                </p>
              </div>
              <button type="button" className="icon-btn dark" onClick={() => setPwOpen(false)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            <PasswordForm
              onSubmit={handleChangePw}
              onCancel={() => setPwOpen(false)}
              submitLabel="Lưu mật khẩu mới"
            />
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <IconCheckCircle size={18} style={{ color: '#4ADE80', flexShrink: 0 }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
