import { useEffect, useState } from 'react';
import CheckIn from './CheckIn.jsx';
import { BrandMark, IconAlert } from './components/Icons.jsx';

export default function PublicAttendance({ activityId, ticket }) {
  const [activity, setActivity] = useState(null);
  const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/diem-danh/cong-khai/${activityId}?ticket=${encodeURIComponent(ticket)}`)
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.loi || 'Không tải được thông tin điểm danh');
        return data;
      })
      .then(data => {
        if (active) setActivity(data);
      })
      .catch(e => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activityId, ticket]);

  async function submitPublicAttendance(url, form) {
    form.append('ticket', ticket);
    form.append('chiDoanId', branchId);
    const response = await fetch(url.replace('/api/diem-danh', '/api/diem-danh/cong-khai'), {
      method: 'POST',
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.loi || 'Không gửi được điểm danh');
    return data;
  }

  const branch = activity?.branches.find(item => String(item.id) === branchId);
  if (branch) {
    return (
      <CheckIn
        api={submitPublicAttendance}
        cd={branch}
        hd={activity}
        ticket={ticket}
        serverNowOffset={activity.serverNow - Date.now()}
        onLookup={() => window.location.assign(`/?tra-cuu=1&khoi=${encodeURIComponent(activity.khoi)}`)}
        onBack={() => setBranchId('')}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-inner">
          <div className="header-brand">
            <BrandMark size={38} />
            <div style={{ minWidth: 0 }}>
              <h1 className="header-title">Điểm danh hoạt động</h1>
              <div className="header-sub">Đoàn Phường Phú Xuân • TP. Huế</div>
            </div>
          </div>
        </div>
      </header>
      <main className="app-content no-nav">
        {loading ? (
          <div className="loading-center"><span className="spinner dark" /> Đang kiểm tra mã QR…</div>
        ) : error ? (
          <div className="alert alert-error" role="alert"><IconAlert size={18} /> <span>{error}</span></div>
        ) : activity ? (
          <div className="card stack">
            <div>
              <h2 className="card-title">{activity.ten}</h2>
              <p className="card-desc">
                {activity.diaChi || 'Địa điểm hoạt động đã được ghim GPS'}
                <br />
                Thời gian: {activity.gioMo} – {activity.gioDong}
              </p>
            </div>

            {activity.pha !== 'dang_mo' && (
              <div className="alert alert-warning" role="status">
                <IconAlert size={18} />
                <span>
                  {activity.pha === 'sap_mo'
                    ? `Điểm danh chưa mở. Thời gian mở: ${activity.gioMo}.`
                    : 'Hoạt động đã đóng, hiện không nhận điểm danh.'}
                </span>
              </div>
            )}

            {activity.pha === 'dang_mo' && (
              <>
                <div className="alert alert-info">
                  <IconAlert size={18} />
                  <span>
                    Chọn đúng chi đoàn. Hệ thống ghi nhận ảnh chụp và GPS tại thời điểm gửi; vị trí được đối chiếu với địa điểm hoạt động.
                  </span>
                </div>
                <label className="field">
                  <span className="field-label">Chi đoàn</span>
                  <select
                    className="input attendance-branch-select"
                    value={branchId}
                    onChange={event => setBranchId(event.target.value)}
                    required
                  >
                    <option value="">Chọn chi đoàn…</option>
                    {activity.branches.map(item => (
                      <option key={item.id} value={item.id}>
                        Chi đoàn {item.ten}
                      </option>
                    ))}
                  </select>
                </label>
                {activity.branches.length === 0 && (
                  <div className="alert alert-warning">
                    <IconAlert size={18} />
                    <span>Hoạt động chưa được gán cho chi đoàn nào. Vui lòng liên hệ Ban Chấp hành.</span>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
