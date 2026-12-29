import { useEffect, useState } from 'react';
import CheckIn from './CheckIn.jsx';
import { BrandMark, IconAlert } from './components/Icons.jsx';

const DEVICE_STORAGE_KEY = 'dd_device_id';

function readStoredDeviceId() {
  try {
    return window.localStorage.getItem(DEVICE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveStoredDeviceId(token) {
  if (!token) return;
  try {
    window.localStorage.setItem(DEVICE_STORAGE_KEY, token);
  } catch {
    // ignore storage errors in restricted contexts
  }
}

function buildFallbackProxyMessage(sourceName, targetName, reason) {
  if (reason === 'trung_ip') {
    return `Chi đoàn ${sourceName} điểm danh dùm Chi đoàn ${targetName}. Địa chỉ mạng này đã được Chi đoàn ${sourceName} dùng để điểm danh trong hoạt động này. Nếu đang dùng Wi-Fi chung, vui lòng liên hệ Ban Chấp hành.`;
  }
  return `Chi đoàn ${sourceName} điểm danh dùm Chi đoàn ${targetName}. Thiết bị này đã được Chi đoàn ${sourceName} điểm danh trong hoạt động này nên không được phép điểm danh hộ.`;
}

export default function PublicAttendance({ activityId, ticket }) {
  const [activity, setActivity] = useState(null);
  const [branchId, setBranchId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [proxyWarning, setProxyWarning] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    const storedDeviceId = readStoredDeviceId();
    fetch(`/api/diem-danh/cong-khai/${activityId}?ticket=${encodeURIComponent(ticket)}`, {
      credentials: 'same-origin',
      headers: storedDeviceId ? { 'X-Device-Id': storedDeviceId } : {},
    })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.loi || 'Không tải được thông tin điểm danh');
        return data;
      })
      .then(data => {
        if (data.deviceToken) saveStoredDeviceId(data.deviceToken);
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

  async function handleSelectBranch(nextBranchId) {
    setBranchId(nextBranchId);
    setProxyWarning('');
    if (!nextBranchId || !activity) return;

    const selected = activity.branches.find(item => String(item.id) === nextBranchId);
    const locked = activity.lockedBranch;
    if (!selected || !locked || Number(locked.id) === Number(selected.id)) return;

    setProxyWarning(buildFallbackProxyMessage(locked.ten, selected.ten, locked.reason));
    const storedDeviceId = readStoredDeviceId();
    try {
      const response = await fetch(`/api/diem-danh/cong-khai/${activityId}/canh-bao`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...(storedDeviceId ? { 'X-Device-Id': storedDeviceId } : {}),
        },
        body: JSON.stringify({ ticket, chiDoanId: Number(nextBranchId) }),
      });
      const data = await response.json().catch(() => ({}));
      if (data?.blocked && data.loi) setProxyWarning(data.loi);
    } catch {
      // keep fallback message displayed
    }
  }

  async function submitPublicAttendance(url, form) {
    const storedDeviceId = readStoredDeviceId();
    form.append('ticket', ticket);
    form.append('chiDoanId', branchId);
    if (storedDeviceId) form.append('deviceId', storedDeviceId);
    const response = await fetch(url.replace('/api/diem-danh', '/api/diem-danh/cong-khai'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: storedDeviceId ? { 'X-Device-Id': storedDeviceId } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (data.deviceToken) saveStoredDeviceId(data.deviceToken);
    if (!response.ok) throw new Error(data.loi || 'Không gửi được điểm danh');
    return data;
  }

  const branch = activity?.branches.find(item => String(item.id) === branchId);
  const isBlockedByProxy = Boolean(
    branch && activity?.lockedBranch && Number(activity.lockedBranch.id) !== Number(branch.id),
  );

  if (branch && !isBlockedByProxy) {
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
                {activity.lockedBranch && !isBlockedByProxy && (
                  <div className="alert alert-warning" role="status">
                    <IconAlert size={18} />
                    <span>
                      {activity.lockedBranch.reason === 'trung_ip'
                        ? `Địa chỉ mạng này đã được Chi đoàn ${activity.lockedBranch.ten} dùng điểm danh trong hoạt động này.`
                        : `Thiết bị này đã điểm danh cho Chi đoàn ${activity.lockedBranch.ten} trong hoạt động này.`}
                    </span>
                  </div>
                )}

                {isBlockedByProxy && (
                  <div className="alert alert-error" role="alert" style={{ background: '#FEE2E2', borderColor: '#EF4444' }}>
                    <IconAlert size={20} />
                    <span>
                      <strong>Phát hiện điểm danh hộ:</strong>{' '}
                      {proxyWarning || buildFallbackProxyMessage(
                        activity.lockedBranch.ten,
                        branch.ten,
                        activity.lockedBranch.reason,
                      )}
                    </span>
                  </div>
                )}

                <div className="alert alert-info">
                  <IconAlert size={18} />
                  <span>
                    Chọn đúng chi đoàn. Mỗi thiết bị/địa chỉ mạng chỉ được điểm danh cho một chi đoàn trong hoạt động này.
                  </span>
                </div>
                <label className="field">
                  <span className="field-label">Chi đoàn</span>
                  <select
                    className="input attendance-branch-select"
                    value={branchId}
                    onChange={event => handleSelectBranch(event.target.value)}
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
