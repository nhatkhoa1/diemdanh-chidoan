import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CheckIn from './CheckIn.jsx';
import PublicAttendance from './PublicAttendance.jsx';
import PublicHome from './PublicHome.jsx';
import PasswordForm from './components/PasswordForm.jsx';
import HistoryDetailSheet from './components/HistoryDetailSheet.jsx';
import LeaderboardView from './components/LeaderboardView.jsx';

const AdminApp = lazy(() => import('./admin/AdminApp.jsx'));
import AdminBlockPicker from './admin/AdminBlockPicker.jsx';
import {
  detectInAppBrowser,
  formatCountdown,
  formatDistance,
  getInitials,
  isInsecureCameraContext,
  LOAI_META,
  TRANG_THAI_META,
} from './utils.js';
import {
  BrandMark,
  IconAlert,
  IconCalendar,
  IconCamera,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconClock,
  IconEye,
  IconEyeOff,
  IconHistory,
  IconHome,
  IconLock,
  IconLogOut,
  IconMapPin,
  IconRefresh,
  IconShield,
  IconTrophy,
  IconUser,
  IconUsers,
  IconX,
} from './components/Icons.jsx';

export default function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('token'));
  const [toi, setToi] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('home');
  const [bxhLoai, setBxhLoai] = useState('chung');
  const [activeHd, setActiveHd] = useState(null);
  const [detailItem, setDetailItem] = useState(null);
  const [pwSheetOpen, setPwSheetOpen] = useState(false);

  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [adminMode, setAdminMode] = useState(false);
  const [adminBlock, setAdminBlock] = useState(null);

  const [typeFilter, setTypeFilter] = useState('all');
  const [histFilter, setHistFilter] = useState('all');
  const [globalErr, setGlobalErr] = useState('');
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const [serverOffset, setServerOffset] = useState(0);
  const [nowTick, setNowTick] = useState(Date.now());

  const inAppBrowser = useMemo(() => detectInAppBrowser(), []);
  const insecureCtx = useMemo(() => isInsecureCameraContext(), []);

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const showToast = useCallback(text => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const logout = useCallback((message = '') => {
    sessionStorage.removeItem('token');
    setToken(null);
    setToi(null);
    setAdminBlock(null);
    setActiveHd(null);
    setDetailItem(null);
    setPwSheetOpen(false);
    setTab('home');
    setAdminMode(false);
    setGlobalErr('');
    setLoginErr(message);
  }, []);

  const api = useCallback(
    async (url, body = {}) => {
      const isForm = body instanceof FormData;
      const r = await fetch(url, {
        method: 'POST',
        body: isForm ? body : JSON.stringify(body),
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(!isForm ? { 'Content-Type': 'application/json' } : {}),
        },
      });
      const data = await r.json().catch(() => ({}));
      if (r.status === 401 && token && url !== '/api/login') {
        logout(data.loi || 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
        throw new Error(data.loi || 'Phiên đăng nhập đã hết hạn');
      }
      if (!r.ok) throw new Error(data.loi || 'Không kết nối được máy chủ');
      return data;
    },
    [token, logout],
  );

  const loadToi = useCallback(
    async ({ silent = false } = {}) => {
      if (!token) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setGlobalErr('');
      try {
        const data = await api('/api/toi');
        setToi(data);
        if (data.serverNow) setServerOffset(data.serverNow - Date.now());
      } catch (x) {
        setGlobalErr(x.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, api],
  );

  useEffect(() => {
    if (token) loadToi();
  }, [token, loadToi]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoginErr('');
    setLoginBusy(true);
    try {
      const r = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ten: loginUser.trim(), matKhau: loginPass }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.loi || 'Không kết nối được máy chủ');
      sessionStorage.setItem('token', data.token);
      setLoginPass('');
      setToken(data.token);
    } catch (x) {
      setLoginErr(x.message);
    } finally {
      setLoginBusy(false);
    }
  }

  async function handlePasswordChange({ cu, moi }) {
    await api('/api/doi-mat-khau', { cu, moi });
    showToast('Đã đổi mật khẩu thành công!');
    setPwSheetOpen(false);
    await loadToi({ silent: true });
  }

  const serverNow = nowTick + serverOffset;

  const filteredOpen = useMemo(() => {
    const list = toi?.hoatDong || [];
    if (typeFilter === 'all') return list;
    return list.filter(h => h.loai === typeFilter);
  }, [toi?.hoatDong, typeFilter]);

  const filteredHistory = useMemo(() => {
    const list = toi?.lichSu || [];
    if (histFilter === 'all') return list;
    return list.filter(h => h.tinhTrang === histFilter);
  }, [toi?.lichSu, histFilter]);

  const envBanners = (
    <>
      {inAppBrowser && (
        <div className="top-banner" role="alert">
          <IconAlert size={18} />
          <span>
            Bạn đang mở web trong <strong>{inAppBrowser}</strong> — camera và GPS có thể bị chặn. Hãy bấm menu <strong>⋮</strong> hoặc <strong>•••</strong> và chọn <strong>Mở bằng Chrome / Safari</strong>.
          </span>
        </div>
      )}
      {insecureCtx && (
        <div className="top-banner banner-danger" role="alert">
          <IconAlert size={18} />
          <span>
            Kết nối hiện tại không phải <strong>HTTPS</strong> nên trình duyệt có thể chặn camera và GPS trên điện thoại.
          </span>
        </div>
      )}
    </>
  );

  const checkInQuery = new URLSearchParams(window.location.search);
  const publicActivityId = Number(checkInQuery.get('checkin'));
  const publicTicket = checkInQuery.get('ticket') || '';
  const showPublicLookup = checkInQuery.get('tra-cuu') === '1';

  if (Number.isInteger(publicActivityId) && publicActivityId > 0 && publicTicket) {
    return <PublicAttendance activityId={publicActivityId} ticket={publicTicket} />;
  }

  if (showPublicLookup) {
    return (
      <PublicHome
        initialBlock={checkInQuery.get('khoi') || 'dan_cu'}
        onAdminLogin={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('tra-cuu');
          window.history.replaceState(null, '', url);
          setAdminMode(true);
        }}
      />
    );
  }

  // 1. Public score lookup and admin login
  if (!token && !adminMode) {
    return <PublicHome onAdminLogin={() => { setLoginErr(''); setAdminMode(true); }} />;
  }

  // 2. Administrator Login Screen
  if (!token) {
    return (
      <div className="app-shell">
        {envBanners}
        <div className="login-screen">
          <section className="login-hero">
            <div className="hero-row">
              <BrandMark size={64} />
              <div style={{ minWidth: 0 }}>
                <h1 className="hero-title">Hệ thống điểm danh</h1>
                <div className="hero-eyebrow" style={{ marginTop: 4 }}>Đoàn Phường Phú Xuân</div>
                <div className="hero-org">Thành phố Huế</div>
              </div>
            </div>
            <p className="hero-sub">
              Chụp ảnh tập thể, xác nhận vị trí GPS và gửi điểm danh nhanh ngay trên điện thoại.
            </p>
          </section>

          <div className="login-card-wrap">
            <form className="card stack" onSubmit={handleLogin}>
              <div>
                <h2 className="card-title">Đăng nhập quản trị</h2>
                <p className="card-desc">Khu vực dành riêng cho Ban Chấp hành Đoàn.</p>
              </div>

              {loginErr && (
                <div className="alert alert-error" role="alert">
                  <IconAlert size={18} />
                  <span>{loginErr}</span>
                </div>
              )}

              <label className="field">
                <span className="field-label">Tên đăng nhập</span>
                <div className="input-wrap">
                  <span className="input-icon"><IconUser size={18} /></span>
                  <input
                    className="input has-icon"
                    name="ten"
                    value={loginUser}
                    onChange={e => setLoginUser(e.target.value)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="username"
                    required
                  />
                </div>
              </label>

              <label className="field">
                <span className="field-label">Mật khẩu</span>
                <div className="input-wrap">
                  <span className="input-icon"><IconLock size={18} /></span>
                  <input
                    className="input has-icon has-action"
                    name="matKhau"
                    type={showPass ? 'text' : 'password'}
                    value={loginPass}
                    onChange={e => setLoginPass(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="input-action"
                    onClick={() => setShowPass(s => !s)}
                    aria-label={showPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showPass ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                  </button>
                </div>
              </label>

              <button type="submit" className="btn btn-primary" disabled={loginBusy}>
                {loginBusy && <span className="spinner" />}
                {loginBusy ? 'Đang đăng nhập…' : 'Đăng nhập'}
              </button>
              <button type="button" className="btn btn-outline" onClick={() => setAdminMode(false)}>
                Quay lại tra cứu điểm
              </button>
            </form>

            <div className="alert alert-info" style={{ marginTop: 14 }}>
              <IconShield size={18} />
              <span style={{ fontSize: 12.5 }}>
                Chi đoàn điểm danh bằng mã QR của hoạt động; tài khoản đăng nhập chỉ dành cho quản trị viên.
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. Loading Screen
  if (loading && !toi) {
    return (
      <div className="app-shell">
        {envBanners}
        <header className="app-header">
          <div className="header-inner">
            <div className="header-brand">
              <BrandMark size={38} />
              <div style={{ minWidth: 0 }}>
                <h1 className="header-title">Hệ thống điểm danh</h1>
                <div className="header-sub">Đoàn Phường Phú Xuân • TP. Huế</div>
              </div>
            </div>
          </div>
        </header>
        <div className="loading-center">
          <span className="spinner dark" style={{ width: 28, height: 28 }} />
          <span>Đang tải thông tin chi đoàn…</span>
        </div>
      </div>
    );
  }

  // 3. First-login Password Change
  if (toi?.doiMk) {
    return (
      <div className="app-shell">
        {envBanners}
        <header className="app-header">
          <div className="header-inner">
            <div className="header-brand">
              <BrandMark size={38} />
              <div style={{ minWidth: 0 }}>
                <h1 className="header-title">Bảo mật tài khoản</h1>
                <div className="header-sub">Đoàn P. Phú Xuân • {toi.tenDangNhap}</div>
              </div>
            </div>
            <button type="button" className="icon-btn" onClick={() => logout()} aria-label="Đăng xuất">
              <IconLogOut size={19} />
            </button>
          </div>
        </header>
        <main className="app-content no-nav">
          <div className="alert alert-warning">
            <IconShield size={19} />
            <span>
              <strong>Lần đăng nhập đầu tiên:</strong> Vui lòng đổi sang mật khẩu riêng trước khi bắt đầu điểm danh.
            </span>
          </div>
          <div className="card">
            <h2 className="card-title">Đổi mật khẩu mới</h2>
            <p className="card-desc">Ghi nhớ mật khẩu mới để dùng cho các lần điểm danh tiếp theo.</p>
            <PasswordForm onSubmit={handlePasswordChange} submitLabel="Xác nhận đổi mật khẩu" />
          </div>
        </main>
        {toast && <div className="toast"><IconCheckCircle size={18} style={{ color: '#4ADE80' }} />{toast}</div>}
      </div>
    );
  }

  // 4. Admin Portal (lazy-loaded responsive desktop + mobile)
  if (toi?.admin) {
    if (!adminBlock) {
      return (
        <AdminBlockPicker
          onSelect={setAdminBlock}
          onLogout={logout}
        />
      );
    }
    return (
      <Suspense
        fallback={
          <div className="loading-center" style={{ minHeight: '100dvh' }}>
            <span className="spinner dark" style={{ width: 28, height: 28 }} />
            <span>Đang mở trang quản trị…</span>
          </div>
        }
      >
        <AdminApp
          token={token}
          userName={toi.tenDangNhap}
          block={adminBlock}
          onSwitchBlock={() => setAdminBlock(null)}
          onLogout={msg => logout(msg)}
        />
      </Suspense>
    );
  }

  // 5. Active Check-In Flow
  if (activeHd && toi) {
    return (
      <CheckIn
        api={api}
        cd={toi}
        hd={activeHd}
        token={token}
        serverNowOffset={serverOffset}
        onLookup={() => window.location.assign(`/?tra-cuu=1&khoi=${encodeURIComponent(activeHd.khoi || 'dan_cu')}`)}
        onBack={() => {
          setActiveHd(null);
          loadToi({ silent: true });
        }}
      />
    );
  }

  // 6. Main User Shell (3 tabs)
  const stats = toi?.thongKe || {
    tongDaDong: 0,
    dangMo: 0,
    chuaGuiDangMo: 0,
    hopLe: 0,
    choDuyet: 0,
    tuChoi: 0,
    vang: 0,
    tyLeThamGia: null,
  };
  const ringPct = stats.tyLeThamGia ?? 0;
  const ringCirc = 2 * Math.PI * 33;
  const ringDash = stats.tyLeThamGia != null ? (ringPct / 100) * ringCirc : 0;

  return (
    <div className="app-shell">
      {envBanners}

      <header className="app-header">
        <div className="header-inner">
          <div className="header-brand">
            <BrandMark size={38} />
            <div style={{ minWidth: 0 }}>
              <h1 className="header-title">Hệ thống điểm danh</h1>
              <div className="header-sub">
                {toi ? `Đoàn P. Phú Xuân • Chi đoàn ${toi.ten}` : 'Đoàn Phường Phú Xuân • TP. Huế'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => loadToi({ silent: true })}
            disabled={refreshing}
            aria-label="Làm mới dữ liệu"
            title="Làm mới"
          >
            <IconRefresh size={18} className={refreshing ? 'spin-once' : ''} />
          </button>
        </div>
      </header>

      <main className="app-content">
        {globalErr && (
          <div className="alert alert-error" role="alert">
            <IconAlert size={18} />
            <span>{globalErr}</span>
          </div>
        )}

        {/* TAB: HOME / ACTIVITIES */}
        {tab === 'home' && toi && (
          <>
            <section className="summary-hero">
              <div className="summary-top">
                <div className="avatar-circle">{getInitials(toi.ten)}</div>
                <div style={{ minWidth: 0 }}>
                  <h2 className="summary-name">Chi đoàn {toi.ten}</h2>
                  <div className="summary-meta">
                    {toi.biThu ? `Bí thư: ${toi.biThu}` : toi.tenDangNhap}
                    {toi.siSo > 0 ? ` • ${toi.siSo} đoàn viên` : ''}
                  </div>
                </div>
              </div>
              <div className="kpi-strip">
                <div className="kpi-pill">
                  <div className="kpi-num">{stats.dangMo}</div>
                  <div className="kpi-label">Đang mở</div>
                </div>
                <div className="kpi-pill">
                  <div className="kpi-num" style={{ color: stats.chuaGuiDangMo > 0 ? '#FDE047' : '#fff' }}>
                    {stats.chuaGuiDangMo}
                  </div>
                  <div className="kpi-label">Cần gửi</div>
                </div>
                <div className="kpi-pill">
                  <div className="kpi-num">{stats.hopLe}</div>
                  <div className="kpi-label">Hợp lệ</div>
                </div>
              </div>
            </section>

            <section>
              <div className="section-head">
                <h3 className="section-title">
                  Hoạt động đang mở
                  <span className="count-dot">{toi.hoatDong.length}</span>
                </h3>
              </div>

              {toi.hoatDong.length > 1 && (
                <div className="chips-row" style={{ marginBottom: 10 }}>
                  {[
                    ['all', 'Tất cả'],
                    ['chung', 'Chung'],
                    ['rieng', 'Riêng'],
                    ['dac_thu', 'Đặc thù'],
                    ['khac', 'Khác'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`filter-chip ${typeFilter === k ? 'active' : ''}`}
                      onClick={() => setTypeFilter(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              {filteredOpen.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon"><IconCalendar size={26} /></div>
                  <h3>Chưa có hoạt động đang mở</h3>
                  <p>
                    Khi BCH Đoàn mở đợt điểm danh mới cho chi đoàn, hoạt động sẽ hiện ngay tại đây.
                  </p>
                </div>
              ) : (
                <div className="stack-sm">
                  {filteredOpen.map(h => {
                    const loaiMeta = LOAI_META[h.loai] || LOAI_META.khac;
                    const stMeta = TRANG_THAI_META[h.tinhTrang] || TRANG_THAI_META.chua_gui;
                    const canSubmit = !h.trangThai || h.trangThai === 'tu_choi';
                    const isRejected = h.trangThai === 'tu_choi';
                    const minsLeft = Math.round((h.gioDongMs - serverNow) / 60000);
                    const isSoon = canSubmit && minsLeft > 0 && minsLeft <= 30;
                    const cdText = formatCountdown(h.gioDongMs, serverNow, 'Còn');

                    return (
                      <button
                        key={h.id}
                        type="button"
                        className={`activity-card clickable ${isRejected ? 'rejected' : isSoon ? 'urgent' : canSubmit ? 'actionable' : ''}`}
                        onClick={() => (canSubmit ? setActiveHd(h) : setDetailItem(h))}
                      >
                        <div className="activity-card-top">
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            <span className={`chip ${loaiMeta.cls}`}>{loaiMeta.full}</span>
                          </div>
                          <span className={`badge ${stMeta.cls}`}>{stMeta.label}</span>
                        </div>

                        <h4 className="activity-name">{h.ten}</h4>
                        <div className="activity-meta-grid">
                          {h.diaChi && (
                            <span className="meta-item" style={{ width: '100%' }}>
                              <IconMapPin size={14} style={{ color: 'var(--brand)' }} /> {h.diaChi}
                            </span>
                          )}
                          <span className="meta-item">
                            <IconClock size={14} /> Đóng: {h.gioDong}
                          </span>
                          {!h.diaChi && h.lat != null && h.lng != null && (
                            <span className="meta-item">
                              <IconMapPin size={14} /> Bán kính {formatDistance(h.banKinh)}
                            </span>
                          )}
                          {h.daGui && (
                            <span className="meta-item">
                              <IconCheck size={14} /> Đã gửi {h.daGui}
                            </span>
                          )}
                        </div>

                        <div className="activity-footer">
                          <span className={`countdown-pill ${isSoon ? 'soon' : ''}`}>
                            <IconClock size={14} /> {cdText || 'Sắp đóng'}
                          </span>
                          {canSubmit ? (
                            <span className={`cta-inline ${isRejected ? 'danger' : ''}`}>
                              <IconCamera size={15} />
                              {isRejected ? 'Gửi lại' : 'Điểm danh ngay'}
                              <IconChevronRight size={15} />
                            </span>
                          ) : (
                            <span className="cta-inline" style={{ color: 'var(--text-secondary)' }}>
                              Xem chi tiết <IconChevronRight size={15} />
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {toi.sapMo?.length > 0 && (
              <section>
                <div className="section-head">
                  <h3 className="section-title">
                    Sắp diễn ra
                    <span className="count-dot">{toi.sapMo.length}</span>
                  </h3>
                </div>
                <div className="stack-sm">
                  {toi.sapMo.map(h => {
                    const loaiMeta = LOAI_META[h.loai] || LOAI_META.khac;
                    const opensIn = formatCountdown(h.gioMoMs, serverNow, 'Mở sau');
                    return (
                      <div key={h.id} className="activity-card">
                        <div className="activity-card-top">
                          <span className={`chip ${loaiMeta.cls}`}>{loaiMeta.full}</span>
                          <span className="badge badge-muted">{opensIn || 'Sắp mở'}</span>
                        </div>
                        <h4 className="activity-name">{h.ten}</h4>
                        <div className="activity-meta-grid">
                          {h.diaChi && (
                            <span className="meta-item" style={{ width: '100%' }}>
                              <IconMapPin size={14} /> {h.diaChi}
                            </span>
                          )}
                          <span className="meta-item">
                            <IconCalendar size={14} /> Mở: {h.gioMo}
                          </span>
                          <span className="meta-item">
                            <IconClock size={14} /> Đóng: {h.gioDong}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}

        {/* TAB: LEADERBOARD (BXH) */}
        {tab === 'bxh' && toi && (
          <LeaderboardView
            token={token}
            isAdmin={false}
            loai={bxhLoai}
            onLoaiChange={setBxhLoai}
            onToast={showToast}
          />
        )}

        {/* TAB: HISTORY */}
        {tab === 'history' && toi && (
          <>
            <section className="rate-card">
              <div className="ring-wrap">
                <svg width="82" height="82" viewBox="0 0 82 82" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="41" cy="41" r="33" fill="none" stroke="#E2EBF6" strokeWidth="8" />
                  <circle
                    cx="41"
                    cy="41"
                    r="33"
                    fill="none"
                    stroke={stats.tyLeThamGia != null && stats.tyLeThamGia < 70 ? '#D97706' : '#0052B4'}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${ringDash} ${ringCirc}`}
                  />
                </svg>
                <div className="ring-center">
                  <span className="ring-pct">
                    {stats.tyLeThamGia != null ? `${stats.tyLeThamGia}%` : '—'}
                  </span>
                  <span className="ring-sub">Tham gia</span>
                </div>
              </div>
              <div className="rate-grid">
                <div className="rate-stat">
                  <strong style={{ color: 'var(--success)' }}>{stats.hopLe}</strong>
                  <span>Hợp lệ</span>
                </div>
                <div className="rate-stat">
                  <strong style={{ color: 'var(--warning)' }}>{stats.choDuyet}</strong>
                  <span>Chờ duyệt</span>
                </div>
                <div className="rate-stat">
                  <strong style={{ color: 'var(--danger)' }}>{stats.vang}</strong>
                  <span>Vắng</span>
                </div>
              </div>
            </section>

            <div className="chips-row">
              {[
                ['all', 'Tất cả'],
                ['hop_le', 'Hợp lệ'],
                ['cho_duyet', 'Chờ duyệt'],
                ['tu_choi', 'Từ chối'],
                ['vang', 'Vắng'],
              ].map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`filter-chip ${histFilter === k ? 'active' : ''}`}
                  onClick={() => setHistFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon"><IconHistory size={26} /></div>
                <h3>Chưa có lịch sử điểm danh</h3>
                <p>
                  Các lượt điểm danh đã gửi và hoạt động đã đóng của chi đoàn sẽ hiển thị tại đây.
                </p>
              </div>
            ) : (
              <div className="stack-sm">
                {filteredHistory.map(h => {
                  const stMeta = TRANG_THAI_META[h.tinhTrang] || TRANG_THAI_META.vang;
                  const loaiMeta = LOAI_META[h.loai] || LOAI_META.khac;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      className="activity-card clickable"
                      onClick={() => setDetailItem(h)}
                    >
                      <div className="activity-card-top">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`chip ${loaiMeta.cls}`}>{loaiMeta.label}</span>
                        </div>
                        <span className={`badge ${stMeta.cls}`}>{stMeta.label}</span>
                      </div>
                      <h4 className="activity-name">{h.ten}</h4>
                      <div className="activity-meta-grid">
                        <span className="meta-item">
                          <IconClock size={14} /> {h.daGui ? `Gửi lúc ${h.daGui}` : `Đóng lúc ${h.gioDong}`}
                        </span>
                        {h.soCoMat != null && (
                          <span className="meta-item">
                            <IconUsers size={14} /> {h.soCoMat}
                            {toi.siSo > 0 ? `/${toi.siSo}` : ''} đoàn viên
                          </span>
                        )}
                      </div>
                      <div className="activity-footer">
                        <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                          {h.khoangCach != null ? `Cách điểm họp ${formatDistance(h.khoangCach)}` : 'Hoạt động đã ghi nhận'}
                        </span>
                        <span className="cta-inline">
                          Chi tiết <IconChevronRight size={15} />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* TAB: PROFILE */}
        {tab === 'profile' && toi && (
          <>
            <section className="profile-card">
              <div className="avatar-circle" style={{ width: 58, height: 58, fontSize: 20 }}>
                {getInitials(toi.ten)}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.07em', opacity: 0.82, fontWeight: 700 }}>
                  Tài khoản chi đoàn
                </div>
                <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 800 }}>Chi đoàn {toi.ten}</h2>
                <div style={{ fontSize: 13, opacity: 0.9 }}>{toi.tenDangNhap}</div>
              </div>
            </section>

            <section className="card-flat">
              <h3 className="section-title" style={{ marginBottom: 12 }}>Thông tin chi đoàn</h3>
              <div className="info-list">
                <div className="info-row">
                  <span>Tên chi đoàn</span>
                  <strong>{toi.ten}</strong>
                </div>
                <div className="info-row">
                  <span>Bí thư</span>
                  <strong>{toi.biThu || 'Chưa cập nhật'}</strong>
                </div>
                <div className="info-row">
                  <span>Sĩ số đoàn viên</span>
                  <strong>{toi.siSo > 0 ? `${toi.siSo} đoàn viên` : 'Chưa cập nhật'}</strong>
                </div>
                <div className="info-row">
                  <span>Tên đăng nhập</span>
                  <strong>{toi.tenDangNhap}</strong>
                </div>
              </div>
              {toi.siSo === 0 && (
                <div className="alert alert-info" style={{ marginTop: 12, fontSize: 12.5 }}>
                  <IconAlert size={16} />
                  <span>Sĩ số hiện chưa được BCH Đoàn cập nhật. Bạn vẫn có thể nhập số đoàn viên có mặt khi điểm danh.</span>
                </div>
              )}
            </section>

            <section className="card-flat stack-sm">
              <h3 className="section-title">Bảo mật & quyền riêng tư</h3>
              <button type="button" className="btn btn-secondary" onClick={() => setPwSheetOpen(true)}>
                <IconLock size={18} /> Đổi mật khẩu
              </button>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, paddingTop: 4 }}>
                <strong style={{ color: 'var(--text)' }}>Bảo vệ dữ liệu cá nhân:</strong> Ảnh tập thể và tọa độ GPS chỉ được thu thập tại thời điểm bấm điểm danh nhằm xác nhận tham gia hoạt động và chỉ BCH Đoàn có quyền kiểm tra (theo Luật BVDLCN số 91/2025/QH15).
              </div>
            </section>

            <section className="card-flat">
              <h3 className="section-title" style={{ marginBottom: 8 }}>Mẹo sử dụng trên điện thoại</h3>
              <ul className="checklist" style={{ color: 'var(--text-secondary)', gap: 7 }}>
                <li><IconCheck size={15} style={{ color: 'var(--brand)', flexShrink: 0 }} /> Mở bằng <strong>Chrome</strong> (Android) hoặc <strong>Safari</strong> (iPhone), tránh mở trực tiếp trong Zalo/Facebook.</li>
                <li><IconCheck size={15} style={{ color: 'var(--brand)', flexShrink: 0 }} /> Bật GPS/Định vị độ chính xác cao trước khi điểm danh.</li>
                <li><IconCheck size={15} style={{ color: 'var(--brand)', flexShrink: 0 }} /> Có thể xoay camera trước/sau để chụp tập thể thuận tiện.</li>
              </ul>
            </section>

            <button
              type="button"
              className="btn btn-danger-soft"
              onClick={() => logout('')}
            >
              <IconLogOut size={18} /> Đăng xuất
            </button>

            <p className="helper-note">Đoàn Phường Phú Xuân – Thành phố Huế • Giờ đồng bộ theo máy chủ</p>
          </>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Điều hướng chính">
        <button
          type="button"
          className={`nav-tab ${tab === 'home' ? 'active' : ''}`}
          onClick={() => setTab('home')}
        >
          <IconHome size={21} />
          <span>Hoạt động</span>
          {stats.chuaGuiDangMo > 0 && <span className="nav-badge">{stats.chuaGuiDangMo}</span>}
        </button>
        <button
          type="button"
          className={`nav-tab ${tab === 'bxh' ? 'active' : ''}`}
          onClick={() => setTab('bxh')}
        >
          <IconTrophy size={21} />
          <span>BXH</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          <IconHistory size={21} />
          <span>Lịch sử</span>
        </button>
        <button
          type="button"
          className={`nav-tab ${tab === 'profile' ? 'active' : ''}`}
          onClick={() => setTab('profile')}
        >
          <IconUser size={21} />
          <span>Tài khoản</span>
        </button>
      </nav>

      {/* History Detail Sheet */}
      {detailItem && (
        <HistoryDetailSheet
          item={detailItem}
          siSo={toi?.siSo || 0}
          token={token}
          onClose={() => setDetailItem(null)}
          onResubmit={it => {
            setDetailItem(null);
            setActiveHd(it);
          }}
        />
      )}

      {/* Password Change Bottom Sheet */}
      {pwSheetOpen && (
        <div className="sheet-backdrop" role="dialog" aria-modal="true" onClick={() => setPwSheetOpen(false)}>
          <div className="sheet-panel" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Đổi mật khẩu</h3>
                <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                  Cập nhật mật khẩu tài khoản {toi?.tenDangNhap}
                </p>
              </div>
              <button type="button" className="icon-btn dark" onClick={() => setPwSheetOpen(false)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            <PasswordForm
              onSubmit={handlePasswordChange}
              onCancel={() => setPwSheetOpen(false)}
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
