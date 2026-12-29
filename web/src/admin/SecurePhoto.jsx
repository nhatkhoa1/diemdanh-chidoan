import { useEffect, useState } from 'react';
import { IconImage } from '../components/Icons.jsx';

export default function SecurePhoto({
  diemDanhId,
  coAnh,
  token,
  block,
  alt = 'Ảnh điểm danh',
  className = '',
  style,
  onClick,
}) {
  const [url, setUrl] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!diemDanhId || !coAnh) {
      setUrl(null);
      setErr(false);
      return;
    }
    let alive = true;
    let objectUrl = null;
    setLoading(true);
    setErr(false);

    fetch(`/api/diem-danh/${diemDanhId}/anh`, {
      headers: { Authorization: `Bearer ${token}`, 'X-Data-Block': block },
    })
      .then(r => {
        if (!r.ok) throw new Error('load failed');
        return r.blob();
      })
      .then(blob => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (alive) setErr(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [diemDanhId, coAnh, token, block]);

  if (!coAnh) {
    return (
      <div className={`adm-photo-empty ${className}`} style={style}>
        <IconImage size={22} />
        <span>Không có ảnh</span>
      </div>
    );
  }
  if (loading) {
    return (
      <div className={`adm-photo-empty ${className}`} style={style}>
        <span className="spinner dark" />
      </div>
    );
  }
  if (err || !url) {
    return (
      <div className={`adm-photo-empty ${className}`} style={style}>
        <IconImage size={22} />
        <span>Không tải được ảnh</span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      className={className}
      style={{ cursor: onClick ? 'zoom-in' : undefined, ...style }}
      onClick={() => onClick?.(url)}
    />
  );
}
