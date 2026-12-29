import { useEffect, useState } from 'react';
import { BrandMark, IconAlert, IconSearch, IconTrophy } from './components/Icons.jsx';
import { DATA_BLOCKS, TRANG_THAI_META } from './utils.js';

async function getJson(url, options) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.loi || 'Không tải được dữ liệu');
  return data;
}

export default function PublicHome({ onAdminLogin, initialBlock = 'dan_cu' }) {
  const [khoi, setKhoi] = useState(
    DATA_BLOCKS.some(block => block.value === initialBlock) ? initialBlock : 'dan_cu',
  );
  const [query, setQuery] = useState('');
  const [branches, setBranches] = useState([]);
  const [branch, setBranch] = useState(null);
  const [scoreType, setScoreType] = useState('chung');
  const [score, setScore] = useState(null);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [loadingScore, setLoadingScore] = useState(false);
  const [error, setError] = useState('');
  const [makeupStatus, setMakeupStatus] = useState(null);
  const [loadingMakeup, setLoadingMakeup] = useState(false);
  const [makeupBusy, setMakeupBusy] = useState(false);
  const [makeupError, setMakeupError] = useState('');

  async function searchBranches(event) {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 2) {
      setError('Nhập ít nhất 2 ký tự tên chi đoàn.');
      setBranches([]);
      return;
    }
    setLoadingBranches(true);
    setError('');
    setBranch(null);
    setScore(null);
    try {
      const rows = await getJson(`/api/tra-cuu/chi-doan?q=${encodeURIComponent(text)}&khoi=${khoi}`);
      setBranches(rows);
      if (rows.length === 0) setError('Không tìm thấy chi đoàn phù hợp.');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingBranches(false);
    }
  }

  useEffect(() => {
    if (!branch) return;
    let active = true;
    setLoadingScore(true);
    setError('');
    getJson(`/api/tra-cuu/chi-doan/${branch.id}?loai=${scoreType}&khoi=${khoi}`)
      .then(data => {
        if (active) setScore(data);
      })
      .catch(e => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoadingScore(false);
      });
    return () => {
      active = false;
    };
  }, [branch, scoreType, khoi]);

  useEffect(() => {
    if (!branch) {
      setMakeupStatus(null);
      return undefined;
    }
    let active = true;
    setLoadingMakeup(true);
    setMakeupError('');
    getJson(`/api/tra-cuu/chi-doan/${branch.id}/dang-ky-bu?khoi=${khoi}`)
      .then(data => {
        if (active) setMakeupStatus(data);
      })
      .catch(e => {
        if (active) setMakeupError(e.message);
      })
      .finally(() => {
        if (active) setLoadingMakeup(false);
      });
    return () => {
      active = false;
    };
  }, [branch, khoi]);

  async function registerMakeup() {
    if (!branch || !window.confirm(`Xác nhận đăng ký đi bù cho chi đoàn ${branch.ten}?`)) return;
    setMakeupBusy(true);
    setMakeupError('');
    try {
      const data = await getJson(`/api/tra-cuu/chi-doan/${branch.id}/dang-ky-bu`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, khoi }),
      });
      setMakeupStatus(data);
    } catch (e) {
      setMakeupError(e.message);
    } finally {
      setMakeupBusy(false);
    }
  }

  return (
    <div className="app-shell">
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
          <p className="hero-sub">Tra cứu điểm chi đoàn hoặc quét QR của hoạt động để điểm danh.</p>
        </section>

        <main className="login-card-wrap">
          <section className="card stack">
            <div>
              <h2 className="card-title">Tra cứu điểm chi đoàn</h2>
              <p className="card-desc">Chọn khối, sau đó nhập tên chi đoàn để xem điểm và trạng thái hoạt động.</p>
            </div>
            <form className="stack-sm" onSubmit={searchBranches}>
              <label className="field">
                <span className="field-label">Khối</span>
                <select
                  className="input"
                  value={khoi}
                  onChange={event => {
                    setKhoi(event.target.value);
                    setBranches([]);
                    setBranch(null);
                    setScore(null);
                    setQuery('');
                    setError('');
                  }}
                >
                  {DATA_BLOCKS.map(block => (
                    <option key={block.value} value={block.value}>{block.label}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tên chi đoàn</span>
                <div className="input-wrap">
                  <span className="input-icon"><IconSearch size={18} /></span>
                  <input
                    className="input has-icon"
                    value={query}
                    onChange={event => setQuery(event.target.value)}
                    autoComplete="organization"
                    required
                  />
                </div>
              </label>
              <button type="submit" className="btn btn-primary" disabled={loadingBranches}>
                {loadingBranches ? <span className="spinner" /> : <IconSearch size={17} />}
                {loadingBranches ? 'Đang tìm…' : 'Tìm chi đoàn'}
              </button>
            </form>

            {branches.length > 0 && !branch && (
              <div className="stack-sm" aria-label="Kết quả tìm kiếm chi đoàn">
                {branches.map(item => (
                  <button
                    type="button"
                    key={item.id}
                    className="btn btn-outline"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => {
                      setBranch(item);
                      setBranches([]);
                    }}
                  >
                    <span>{item.ten}</span>
                    <span aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            )}

            {branch && (
              <div className="stack-sm">
                <div className="activity-card">
                  <div className="activity-card-top">
                    <strong>Chi đoàn {branch.ten}</strong>
                    {score && <strong>{score.tongDiem > 0 ? `+${score.tongDiem}` : score.tongDiem} điểm</strong>}
                  </div>
                  {score && (
                    <div className="activity-meta-grid">
                      <span className="meta-item">Hạng: {score.hang}</span>
                      <span className="meta-item">Hợp lệ: {score.soCoMat}</span>
                      <span className="meta-item">Vắng: {score.soVang}</span>
                      {score.soChoDuyet > 0 && <span className="meta-item">Chờ duyệt: {score.soChoDuyet}</span>}
                    </div>
                  )}
                  <div className="bxh-switch" role="tablist" aria-label="Chọn bảng điểm">
                    {[
                      ['chung', 'Hoạt động chung'],
                      ['rieng', 'Hoạt động riêng'],
                      ['dac_thu', 'Hoạt động đặc thù'],
                    ].map(([value, label]) => (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={scoreType === value}
                        className={`bxh-switch-btn ${scoreType === value ? 'active' : ''}`}
                        key={value}
                        onClick={() => setScoreType(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {loadingScore ? (
                    <div className="loading-center"><span className="spinner dark" /> Đang tải điểm…</div>
                  ) : score?.activities.length ? (
                    <div className="stack-sm">
                      {score.activities.map(item => {
                        const status = TRANG_THAI_META[item.cell.status] || TRANG_THAI_META.chua_gui;
                        return (
                          <div key={item.id} className="activity-meta-grid" style={{ justifyContent: 'space-between' }}>
                            <span className="meta-item">{item.ten}</span>
                            <span className={`badge ${status.cls}`}>{item.cell.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : !loadingScore ? (
                    <p className="helper-note">Chưa có hoạt động thuộc bảng điểm này.</p>
                  ) : null}
                </div>
                <section className="card-flat stack-sm" aria-label="Đăng ký đi bù">
                  <div>
                    <h3 className="section-title" style={{ marginBottom: 4 }}>Đăng ký đi bù</h3>
                    <p className="helper-note" style={{ margin: 0 }}>
                      Mỗi chi đoàn chỉ có một lượt đăng ký đang chờ. Khi hoàn thành điểm danh ở hoạt động được xếp, chi đoàn có thể đăng ký lượt tiếp theo.
                    </p>
                  </div>
                  {loadingMakeup ? (
                    <div className="loading-center"><span className="spinner dark" /> Đang kiểm tra đăng ký…</div>
                  ) : makeupStatus?.trangThai === 'cho_xep_lich' ? (
                    <div className="alert alert-warning" style={{ margin: 0 }}>
                      <span>Đã đăng ký; chi đoàn sẽ được ưu tiên khi admin chọn chi đoàn cho hoạt động.</span>
                    </div>
                  ) : makeupStatus?.trangThai === 'da_xep_lich' ? (
                    <div className="alert alert-info" style={{ margin: 0 }}>
                      <span>Đã được xếp tham gia hoạt động: <strong>{makeupStatus.hoatDongTen}</strong>. Điểm danh để hoàn tất lượt bù.</span>
                    </div>
                  ) : (
                    <>
                      {makeupStatus?.trangThai === 'hoan_tat' && (
                        <div className="alert alert-success" style={{ margin: 0 }}>
                          <span>Đã hoàn thành lượt bù trước; chi đoàn có thể đăng ký lượt tiếp theo.</span>
                        </div>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={registerMakeup}
                        disabled={makeupBusy}
                      >
                        {makeupBusy && <span className="spinner" />}
                        {makeupBusy ? 'Đang đăng ký…' : 'Đăng ký đi bù'}
                      </button>
                    </>
                  )}
                  {makeupError && (
                    <div className="alert alert-error" role="alert" style={{ margin: 0 }}>
                      <IconAlert size={18} /> <span>{makeupError}</span>
                    </div>
                  )}
                </section>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setBranch(null);
                    setScore(null);
                  }}
                >
                  Tìm chi đoàn khác
                </button>
              </div>
            )}

            {error && (
              <div className="alert alert-error" role="alert">
                <IconAlert size={18} /> <span>{error}</span>
              </div>
            )}
          </section>

          <div className="alert alert-info" style={{ marginTop: 14 }}>
            <IconTrophy size={18} />
            <span style={{ fontSize: 12.5 }}>
              Trang tra cứu chỉ hiển thị điểm và trạng thái; ảnh điểm danh, tọa độ GPS và dữ liệu cá nhân không công khai.
            </span>
          </div>
          <button type="button" className="btn btn-outline" style={{ marginTop: 14 }} onClick={onAdminLogin}>
            Quản trị viên đăng nhập
          </button>
        </main>
      </div>
    </div>
  );
}
