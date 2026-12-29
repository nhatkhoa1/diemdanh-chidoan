import { useEffect, useMemo, useRef, useState } from 'react';
import {
  compressPhotoFromVideo,
  formatCountdown,
  formatDistance,
  haversineMeters,
  isInsecureCameraContext,
  LOAI_META,
} from './utils.js';
import {
  IconAlert,
  IconArrowLeft,
  IconCamera,
  IconCheck,
  IconCheckCircle,
  IconMapPin,
  IconMinus,
  IconPlus,
  IconRefresh,
  IconShield,
  IconSwitchCam,
  IconTrophy,
  IconUsers,
} from './components/Icons.jsx';

export default function CheckIn({ api, cd, hd, serverNowOffset = 0, onBack, onLookup, token = null, ticket = null }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [consent, setConsent] = useState(false);
  const [pos, setPos] = useState(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locErr, setLocErr] = useState('');
  const [positionAddress, setPositionAddress] = useState('');
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressErr, setAddressErr] = useState('');

  const [facing, setFacing] = useState('environment');
  const [camReady, setCamReady] = useState(false);
  const [camErr, setCamErr] = useState('');
  const [flash, setFlash] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [photo, setPhoto] = useState(null);

  const [so, setSo] = useState(hd.soCoMat ? String(hd.soCoMat) : '');
  const [submitErr, setSubmitErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [tick, setTick] = useState(Date.now());

  const serverNow = tick + serverNowOffset;
  const countdown = formatCountdown(hd.gioDongMs, serverNow, 'Đóng sau');
  const loaiMeta = LOAI_META[hd.loai] || LOAI_META.khac;
  const maxSo = cd.siSo > 0 ? cd.siSo : undefined;

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // Revoke object URL when photo changes or unmounts
  useEffect(() => {
    return () => {
      if (photo?.url) URL.revokeObjectURL(photo.url);
    };
  }, [photo?.url]);

  // Camera lifecycle (only active after user consents, no photo yet, and not submitted)
  useEffect(() => {
    if (!consent || photo || result) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      setCamReady(false);
      return;
    }

    if (isInsecureCameraContext()) {
      setCamErr('Camera chỉ hoạt động trên HTTPS hoặc localhost. Hãy mở đúng đường dẫn bảo mật.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamErr('Trình duyệt hiện tại không hỗ trợ mở camera trực tiếp. Hãy mở bằng Chrome hoặc Safari.');
      return;
    }

    let cancelled = false;
    setCamErr('');
    setCamReady(false);

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      })
      .then(stream => {
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            if (!cancelled) setCamReady(true);
          };
        }
      })
      .catch(err => {
        if (cancelled) return;
        if (err?.name === 'NotAllowedError') {
          setCamErr('Bạn đã từ chối quyền camera. Hãy cấp quyền trong cài đặt trình duyệt rồi tải lại.');
        } else if (err?.name === 'NotFoundError') {
          setCamErr('Không tìm thấy camera trên thiết bị này.');
        } else {
          setCamErr('Không mở được camera. Hãy đóng ứng dụng khác đang dùng camera hoặc mở bằng Chrome/Safari.');
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      setCamReady(false);
    };
  }, [consent, photo, result, facing]);

  const distance = useMemo(() => {
    if (!pos || hd.lat == null || hd.lng == null) return null;
    return haversineMeters(hd.lat, hd.lng, pos.latitude, pos.longitude);
  }, [pos, hd.lat, hd.lng]);

  const outOfRange = distance != null && distance > hd.banKinh;
  const soNum = so === '' ? null : Number(so);
  const soValid = soNum === null || (Number.isInteger(soNum) && soNum >= 1 && (!maxSo || soNum <= maxSo));
  const pctAttend = cd.siSo > 0 && soNum !== null && soValid
    ? Math.min(100, Math.round((soNum * 100) / cd.siSo))
    : 0;

  async function lookupAddress(position) {
    const url = ticket
      ? `/api/diem-danh/cong-khai/${hd.id}/vi-tri`
      : `/api/diem-danh/${hd.id}/vi-tri`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(!ticket && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        lat: position.latitude,
        lng: position.longitude,
        ...(ticket ? { ticket } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.loi || 'Không tra được địa chỉ vị trí');
    return data.displayName;
  }

  function locate() {
    setLocErr('');
    setAddressErr('');
    setPositionAddress('');
    if (!navigator.geolocation) {
      setLocErr('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setLocLoading(true);
    navigator.geolocation.getCurrentPosition(
      async p => {
        const nextPosition = {
          latitude: p.coords.latitude,
          longitude: p.coords.longitude,
          accuracy: p.coords.accuracy,
        };
        setPos(nextPosition);
        setLocLoading(false);
        setAddressLoading(true);
        try {
          setPositionAddress(await lookupAddress(nextPosition));
        } catch (error) {
          setAddressErr(error.message);
        } finally {
          setAddressLoading(false);
        }
      },
      err => {
        setLocLoading(false);
        if (err?.code === 1) {
          setLocErr('Bạn chưa cấp quyền vị trí. Hãy bật quyền vị trí cho trình duyệt rồi thử lại.');
        } else if (err?.code === 2) {
          setLocErr('Không xác định được vị trí. Hãy bật GPS/Định vị trên điện thoại và đứng gần cửa sổ.');
        } else if (err?.code === 3) {
          setLocErr('Hết thời gian chờ GPS. Hãy bấm "Thử lại" để lấy vị trí.');
        } else {
          setLocErr('Không lấy được vị trí hiện tại. Vui lòng thử lại.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  async function capture() {
    if (!videoRef.current || capturing || !camReady) return;
    setSubmitErr('');
    setCamErr('');
    setCapturing(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 360);

    try {
      const captured = await compressPhotoFromVideo(videoRef.current, {
        cdTen: cd.ten,
        hdTen: hd.ten,
        serverTimeMs: Date.now() + serverNowOffset,
        coords: pos,
        mirror: facing === 'user',
      });
      setPhoto(captured);
    } catch (e) {
      setCamErr(e.message);
    } finally {
      setCapturing(false);
    }
  }

  function stepCount(delta) {
    const cur = parseInt(so, 10);
    const base = Number.isFinite(cur) && cur >= 0 ? cur : 0;
    let next = Math.max(1, base + delta);
    if (maxSo) next = Math.min(maxSo, next);
    setSo(String(next));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!consent || !pos || !photo || !soValid || busy) return;
    setBusy(true);
    setSubmitErr('');

    const form = new FormData();
    form.append('hoatDongId', String(hd.id));
    form.append('lat', String(pos.latitude));
    form.append('lng', String(pos.longitude));
    form.append('doChinhXac', String(pos.accuracy || ''));
    if (soNum !== null) form.append('soCoMat', String(soNum));
    form.append('anh', photo.blob, 'diem-danh.jpg');

    try {
      const data = await api('/api/diem-danh', form);
      setResult(data);
    } catch (x) {
      setSubmitErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  const missing = [];
  if (!consent) missing.push('đồng ý chính sách');
  if (!pos) missing.push('vị trí GPS');
  if (outOfRange) missing.push('đứng trong bán kính hoạt động');
  if (!photo) missing.push('ảnh chụp');
  if (!soValid) missing.push('số đoàn viên hợp lệ');
  const canSend = missing.length === 0 && !busy;

  if (result) {
    return (
      <div className="app-shell">
        <header className="checkin-header">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Về danh sách">
            <IconArrowLeft size={20} />
          </button>
          <div className="checkin-head-text">
            <h1 className="checkin-head-title">Xác nhận điểm danh</h1>
            <div className="checkin-head-sub">Chi đoàn {cd.ten}</div>
          </div>
        </header>

        <main className="app-content no-nav">
          <div className="card">
            <div className="success-hero">
              <div className="success-circle">
                <IconCheckCircle size={40} />
              </div>
              <span className="badge badge-success">Điểm danh hợp lệ</span>
              <h2 style={{ margin: '10px 0 4px', fontSize: 21, fontWeight: 800 }}>
                Gửi điểm danh thành công!
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Hệ thống đã lưu giờ máy chủ, ảnh chụp và vị trí của chi đoàn.
              </p>
            </div>

            {result.ipWarning && (
              <div className="alert alert-warning" role="status" style={{ marginBottom: 14 }}>
                <IconAlert size={18} />
                <span>{result.ipWarning}</span>
              </div>
            )}

            <div className="receipt-rows">
              <div className="receipt-row">
                <span>Chi đoàn</span>
                <strong>{cd.ten}</strong>
              </div>
              <div className="receipt-row">
                <span>Hoạt động</span>
                <strong>{hd.ten}</strong>
              </div>
              <div className="receipt-row">
                <span>Giờ điểm danh (máy chủ)</span>
                <strong style={{ color: 'var(--brand)' }}>{result.gio}</strong>
              </div>
              {result.soCoMat != null && (
                <div className="receipt-row">
                  <span>Số đoàn viên có mặt</span>
                  <strong>{result.soCoMat}{cd.siSo > 0 ? ` / ${cd.siSo}` : ' người'}</strong>
                </div>
              )}
              {result.khoangCach != null && (
                <div className="receipt-row">
                  <span>Khoảng cách tới điểm họp</span>
                  <strong>
                    {formatDistance(result.khoangCach)} (giới hạn {formatDistance(result.banKinh)})
                  </strong>
                </div>
              )}
            </div>
          </div>

          <div className="stack-sm">
            <button type="button" className="btn btn-primary" onClick={onLookup}>
              <IconTrophy size={18} /> Tra cứu điểm thi đua
            </button>
            <button type="button" className="btn btn-outline" onClick={onBack}>
              Về danh sách hoạt động
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="checkin-header">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Quay lại">
          <IconArrowLeft size={20} />
        </button>
        <div className="checkin-head-text">
          <h1 className="checkin-head-title">{hd.ten}</h1>
          <div className="checkin-head-sub">
            <span>{loaiMeta.label}</span>
            <span>•</span>
            <span>{countdown || 'Đang đóng'}</span>
          </div>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="app-content" style={{ paddingBottom: 'calc(132px + var(--safe-bottom))' }}>
        {hd.trangThai === 'tu_choi' && (
          <div className="alert alert-error" role="alert">
            <IconAlert size={18} />
            <span>Lượt gửi trước bị từ chối. Vui lòng lấy lại vị trí và chụp ảnh mới rõ nét để gửi lại.</span>
          </div>
        )}

        {submitErr && (
          <div className="alert alert-error" role="alert">
            <IconAlert size={18} />
            <span>{submitErr}</span>
          </div>
        )}

        {/* Progress Steps */}
        <div className="step-strip" aria-label="Tiến độ điểm danh">
          <div className={`step-item ${pos ? 'done' : consent ? 'current' : ''}`}>
            <span className="step-num">{pos ? <IconCheck size={13} /> : '1'}</span>
            <span>Vị trí</span>
          </div>
          <div className={`step-item ${photo ? 'done' : pos ? 'current' : ''}`}>
            <span className="step-num">{photo ? <IconCheck size={13} /> : '2'}</span>
            <span>Chụp ảnh</span>
          </div>
          <div className="step-item done">
            <span className="step-num"><IconCheck size={13} /></span>
            <span>Sĩ số tùy chọn</span>
          </div>
        </div>

        {/* Consent (Law 91/2025/QH15) */}
        <label className={`consent-box ${consent ? 'checked' : ''}`}>
          <input
            type="checkbox"
            checked={consent}
            onChange={e => {
              const accepted = e.target.checked;
              setConsent(accepted);
              if (accepted && !pos && !locLoading) locate();
            }}
          />
          <span className="consent-text">
            <strong>Đồng ý cung cấp ảnh, vị trí và kiểm tra chống điểm danh hộ</strong>
            Hệ thống chỉ ghi nhận ảnh và tọa độ tại thời điểm điểm danh; mã thiết bị ngẫu nhiên dùng để chặn 1 máy điểm danh nhiều chi đoàn, mã băm IP chỉ để ghi chú dùng chung mạng/hotspot cho Ban Chấp hành (không lưu IP gốc, không chặn Wi-Fi chung).
          </span>
        </label>

        {/* Step 1: GPS */}
        <section className="card-flat stack-sm">
          <div className="section-head" style={{ marginBottom: 2 }}>
            <h2 className="section-title">
              <IconMapPin size={18} style={{ color: 'var(--brand)' }} />
              1. Vị trí hiện tại
            </h2>
            {hd.lat != null && hd.lng != null && (
              <span className="chip chip-blue">Bán kính {formatDistance(hd.banKinh)}</span>
            )}
          </div>
          {hd.diaChi && (
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Địa điểm: <strong style={{ color: 'var(--text)' }}>{hd.diaChi}</strong>
            </div>
          )}

          {locErr && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={17} />
              <span>{locErr}</span>
            </div>
          )}
          {addressErr && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={17} />
              <span>Đã lấy được GPS nhưng chưa tra được địa chỉ: {addressErr}</span>
            </div>
          )}

          {pos ? (
            <div className={`gps-status-box ${outOfRange ? 'warn' : 'ok'}`}>
              <div className="gps-row">
                <span>Trạng thái</span>
                <span className={`badge ${outOfRange ? 'badge-warning' : 'badge-success'}`}>
                  {outOfRange ? 'Ngoài bán kính • Không thể điểm danh' : 'Vị trí hợp lệ'}
                </span>
              </div>
              {distance != null && (
                <div className="gps-row">
                  <span>Cách địa điểm hoạt động</span>
                  <strong className="gps-value">{formatDistance(distance)}</strong>
                </div>
              )}
              <div className="gps-row">
                <span>Độ chính xác GPS</span>
                <strong className="gps-value">±{Math.round(pos.accuracy)} m</strong>
              </div>
              <div className="gps-row">
                <span>Địa chỉ</span>
                <strong className="gps-value gps-address-value">
                  {addressLoading ? 'Đang xác định địa chỉ…' : positionAddress || 'Chưa tra được địa chỉ'}
                </strong>
              </div>
            </div>
          ) : (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Sau khi đồng ý, trình duyệt tự lấy vị trí GPS của thiết bị. Không thể nhập tọa độ thủ công; nếu chưa lấy được, hãy bật GPS rồi thử lại.
            </p>
          )}

          <button
            type="button"
            className={pos ? 'btn btn-outline btn-sm' : 'btn btn-secondary'}
            onClick={locate}
            disabled={locLoading || addressLoading}
            style={pos ? { width: '100%' } : undefined}
          >
            {locLoading ? <span className="spinner dark" /> : <IconMapPin size={18} />}
            {locLoading ? 'Đang lấy vị trí…' : addressLoading ? 'Đang xác định địa chỉ…' : pos ? 'Lấy lại vị trí hiện tại' : 'Lấy vị trí hiện tại'}
          </button>
        </section>

        {/* Step 2: Live Camera */}
        <section className="card-flat stack-sm">
          <div className="section-head" style={{ marginBottom: 2 }}>
            <h2 className="section-title">
              <IconCamera size={18} style={{ color: 'var(--brand)' }} />
              2. Ảnh tập thể chi đoàn
            </h2>
            {photo && (
              <span className="badge badge-success">{photo.sizeKb} KB</span>
            )}
          </div>

          {camErr && (
            <div className="alert alert-error" role="alert">
              <IconAlert size={17} />
              <span>{camErr}</span>
            </div>
          )}

          <div className="camera-frame">
            {photo ? (
              <img src={photo.url} alt="Ảnh tập thể chi đoàn vừa chụp" />
            ) : !consent ? (
              <div className="camera-fallback">
                <IconShield size={34} style={{ color: '#93C5FD' }} />
                <strong>Vui lòng tích đồng ý ở trên</strong>
                <span style={{ opacity: 0.85, fontSize: 12.5 }}>
                  Camera trực tiếp sẽ mở ngay sau khi bạn đồng ý chính sách ảnh & vị trí.
                </span>
              </div>
            ) : camErr ? (
              <div className="camera-fallback">
                <IconCamera size={32} style={{ color: '#FCA5A5' }} />
                <span>Chưa thể hiển thị camera</span>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={facing === 'user' ? 'mirrored' : ''}
                />
                <div className="camera-corners" aria-hidden="true">
                  <span className="tl" />
                  <span className="tr" />
                  <span className="bl" />
                  <span className="br" />
                </div>
                <div className="camera-overlay-top">
                  <span className="cam-pill">
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#4ADE80' }} />
                    {camReady ? 'Trực tiếp' : 'Đang mở…'}
                  </span>
                  <button
                    type="button"
                    className="cam-switch-btn"
                    onClick={() => setFacing(f => (f === 'environment' ? 'user' : 'environment'))}
                    aria-label="Đổi camera trước hoặc sau"
                    title="Đổi camera"
                  >
                    <IconSwitchCam size={18} />
                  </button>
                </div>
              </>
            )}
            {flash && <div className="camera-flash" />}
          </div>

          {photo ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setPhoto(null)}
            >
              <IconRefresh size={18} /> Chụp lại ảnh khác
            </button>
          ) : (
            <div className="camera-controls">
              <button
                type="button"
                className="shutter-btn"
                onClick={capture}
                disabled={!consent || !camReady || capturing}
                aria-label="Chụp ảnh tập thể"
              >
                <span className="shutter-inner">
                  {capturing ? <span className="spinner" /> : <IconCamera size={24} />}
                </span>
              </button>
            </div>
          )}

          <p className="helper-note">
            Ảnh tự động đóng dấu tên chi đoàn, giờ máy chủ và nén gọn (~150 KB). Không dùng ảnh cũ từ thư viện.
          </p>
        </section>

        {/* Step 3: Attendance Count */}
        <section className="card-flat stack-sm">
          <div className="section-head" style={{ marginBottom: 2 }}>
            <h2 className="section-title">
              <IconUsers size={18} style={{ color: 'var(--brand)' }} />
              3. Số đoàn viên có mặt (tùy chọn)
            </h2>
            {cd.siSo > 0 ? (
              <span className="chip chip-blue">Sĩ số {cd.siSo}</span>
            ) : (
              <span className="chip chip-slate">Chưa cập nhật sĩ số</span>
            )}
          </div>

          <div className="stepper">
            <button
              type="button"
              className="step-ctrl"
              onClick={() => stepCount(-1)}
              disabled={!so || soNum <= 1}
              aria-label="Giảm 1"
            >
              <IconMinus size={20} />
            </button>
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min="1"
              max={maxSo}
              value={so}
              onChange={e => setSo(e.target.value)}
              aria-label="Số đoàn viên có mặt"
            />
            <button
              type="button"
              className="step-ctrl"
              onClick={() => stepCount(1)}
              disabled={maxSo ? soNum >= maxSo : false}
              aria-label="Tăng 1"
            >
              <IconPlus size={20} />
            </button>
          </div>

          {cd.siSo > 0 && soNum !== null && (
            <div>
              <div className="pw-meta">
                <span>Tỷ lệ đoàn viên tham dự</span>
                <strong style={{ color: 'var(--brand)' }}>{soValid ? `${pctAttend}%` : '—'}</strong>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pctAttend}%` }} />
              </div>
            </div>
          )}

          {so !== '' && !soValid && (
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--danger)', fontWeight: 600 }}>
              {maxSo
                ? `Vui lòng nhập số nguyên từ 1 đến ${maxSo}.`
                : 'Vui lòng nhập số nguyên lớn hơn hoặc bằng 1.'}
            </p>
          )}
        </section>

        {/* Sticky Bottom Submit */}
        <div className="sticky-submit">
          <div className="ready-hint">
            {canSend
              ? 'Đã đủ thông tin, sẵn sàng gửi điểm danh!'
              : `Còn thiếu: ${missing.join(', ')}`}
          </div>
          <button type="submit" className="btn btn-primary" disabled={!canSend}>
            {busy && <span className="spinner" />}
            {busy ? 'Đang gửi điểm danh…' : hd.trangThai === 'tu_choi' ? 'Gửi lại điểm danh' : 'Gửi điểm danh'}
          </button>
        </div>
      </form>
    </div>
  );
}
