import { useEffect, useState } from 'react';
import { formatDistance, LOAI_META, TRANG_THAI_META } from '../utils.js';
import { IconAlert, IconExternal, IconImage, IconRefresh, IconX } from './Icons.jsx';

export default function HistoryDetailSheet({ item, siSo, token, onClose, onResubmit, onRequestMakeup }) {
  const [imgUrl, setImgUrl] = useState(null);
  const [imgErr, setImgErr] = useState('');
  const [imgLoading, setImgLoading] = useState(false);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (!item?.diemDanhId || !item?.coAnh) {
      setImgUrl(null);
      setImgErr('');
      return;
    }
    let alive = true;
    let objectUrl = null;
    setImgLoading(true);
    setImgErr('');

    fetch(`/api/diem-danh/${item.diemDanhId}/anh`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async r => {
        if (!r.ok) {
          const data = await r.json().catch(() => ({}));
          throw new Error(data.loi || 'Không tải được ảnh đã gửi');
        }
        return r.blob();
      })
      .then(blob => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setImgUrl(objectUrl);
      })
      .catch(e => {
        if (alive) setImgErr(e.message);
      })
      .finally(() => {
        if (alive) setImgLoading(false);
      });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item?.diemDanhId, item?.coAnh, token]);

  if (!item) return null;

  const statusMeta = TRANG_THAI_META[item.tinhTrang] || TRANG_THAI_META.vang;
  const loaiMeta = LOAI_META[item.loai] || LOAI_META.khac;
  const canResubmit = item.trangThai === 'tu_choi' && item.pha === 'dang_mo';
  const hasCoords = item.checkInLat != null && item.checkInLng != null;
  const mapsUrl = hasCoords
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${item.checkInLat},${item.checkInLng}`)}`
    : null;

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="sheet-panel" onClick={e => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className={`chip ${loaiMeta.cls}`}>{loaiMeta.full}</span>
              <span className={`badge ${statusMeta.cls}`}>{statusMeta.label}</span>
            </div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, lineHeight: 1.3 }}>
              {item.ten}
            </h3>
          </div>
          <button type="button" className="icon-btn dark" onClick={onClose} aria-label="Đóng">
            <IconX size={18} />
          </button>
        </div>

        {item.diemDanhId && (
          <div className="sheet-photo-box">
            {imgLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, color: 'var(--text-muted)', padding: 24 }}>
                <span className="spinner dark" />
                <span style={{ fontSize: 13 }}>Đang tải ảnh điểm danh…</span>
              </div>
            ) : imgUrl ? (
              <img className="sheet-photo" src={imgUrl} alt={`Ảnh điểm danh ${item.ten}`} />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: 'var(--text-muted)', padding: 24, textAlign: 'center', fontSize: 13 }}>
                <IconImage size={26} />
                <span>{imgErr || 'Không có ảnh đính kèm'}</span>
              </div>
            )}
          </div>
        )}

        {item.trangThai === 'cho_duyet' && (
          <div className="alert alert-warning" style={{ marginBottom: 14 }}>
            <IconAlert size={18} />
            <span>Lượt điểm danh này đang chờ BCH Đoàn kiểm tra và duyệt.</span>
          </div>
        )}
        {item.trangThai === 'tu_choi' && (
          <div className="alert alert-error" style={{ marginBottom: 14 }}>
            <IconAlert size={18} />
            <span>
              {canResubmit
                ? 'Lượt trước bị từ chối. Hoạt động vẫn đang mở, chi đoàn có thể chụp và gửi lại.'
                : 'Lượt điểm danh này đã bị từ chối.'}
            </span>
          </div>
        )}

        <div className="card-flat">
          <div className="info-list">
            {item.diaChi && (
              <div className="info-row">
                <span>Địa điểm</span>
                <strong>{item.diaChi}</strong>
              </div>
            )}
            <div className="info-row">
              <span>Thời gian mở</span>
              <strong>{item.gioMo}</strong>
            </div>
            <div className="info-row">
              <span>Thời gian đóng</span>
              <strong>{item.gioDong}</strong>
            </div>
            {item.daGui && (
              <div className="info-row">
                <span>Giờ gửi điểm danh</span>
                <strong>{item.daGui}</strong>
              </div>
            )}
            {item.soCoMat != null && (
              <div className="info-row">
                <span>Số đoàn viên có mặt</span>
                <strong>
                  {item.soCoMat}
                  {siSo > 0 ? ` / ${siSo} (${Math.round((item.soCoMat * 100) / siSo)}%)` : ' người'}
                </strong>
              </div>
            )}
            {item.khoangCach != null && (
              <div className="info-row">
                <span>Khoảng cách tới điểm họp</span>
                <strong>
                  {formatDistance(item.khoangCach)} (tối đa {formatDistance(item.banKinh)})
                </strong>
              </div>
            )}
            {item.doChinhXac != null && (
              <div className="info-row">
                <span>Độ chính xác GPS</span>
                <strong>±{Math.round(item.doChinhXac)} m</strong>
              </div>
            )}
          </div>
        </div>

        <div className="stack-sm" style={{ marginTop: 14 }}>
          {item.coTheDangKyBu && onRequestMakeup && (
            <button type="button" className="btn btn-secondary" onClick={() => onRequestMakeup(item)}>
              {item.dkBuTrangThai === 'cho_duyet'
                ? 'Xem / đổi đơn đăng kí đi bù'
                : item.dkBuTrangThai === 'da_duyet'
                ? 'Xem hoạt động đi bù đã duyệt'
                : 'Đăng kí đi bù vào hoạt động khác'}
            </button>
          )}
          {canResubmit && (
            <button type="button" className="btn btn-primary" onClick={() => onResubmit(item)}>
              <IconRefresh size={18} /> Chụp và gửi lại điểm danh
            </button>
          )}
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
              style={{ textDecoration: 'none' }}
            >
              <IconExternal size={17} /> Xem vị trí đã gửi trên bản đồ
            </a>
          )}
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
