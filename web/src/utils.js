export const LOAI_META = {
  chung: { label: 'Chung', full: 'Hoạt động chung', cls: 'chip-blue' },
  rieng: { label: 'Riêng', full: 'Hoạt động riêng', cls: 'chip-purple' },
  dac_thu: { label: 'Đặc thù', full: 'Hoạt động đặc thù', cls: 'chip-amber' },
  khac: { label: 'Khác', full: 'Hoạt động khác', cls: 'chip-slate' },
};

export const DATA_BLOCKS = [
  { value: 'dan_cu', label: 'Khối Dân cư' },
  { value: 'truong_hoc', label: 'Khối Trường học' },
];

export const TRANG_THAI_META = {
  chua_gui: { label: 'Chưa điểm danh', short: 'Chưa gửi', cls: 'badge-primary' },
  hop_le: { label: 'Hợp lệ', short: 'Hợp lệ', cls: 'badge-success' },
  cho_duyet: { label: 'Chờ duyệt', short: 'Chờ duyệt', cls: 'badge-warning' },
  tu_choi: { label: 'Bị từ chối', short: 'Gửi lại', cls: 'badge-danger' },
  admin_ghi_nhan: { label: 'Admin ghi nhận có mặt', short: 'Admin ghi nhận', cls: 'badge-success' },
  sap_mo: { label: 'Sắp mở', short: 'Sắp mở', cls: 'badge-muted' },
  vang: { label: 'Vắng', short: 'Vắng', cls: 'badge-danger-soft' },
};

export function haversineMeters(a, b, c, d) {
  const r = x => (x * Math.PI) / 180;
  const h =
    Math.sin(r(c - a) / 2) ** 2 +
    Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function formatDistance(m) {
  if (m == null || !Number.isFinite(m)) return '—';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formatCountdown(targetMs, nowMs, prefix = 'Còn') {
  const diff = Math.round((targetMs - nowMs) / 1000);
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  if (days > 0) return `${prefix} ${days} ngày ${hours > 0 ? `${hours} giờ` : ''}`.trim();
  if (hours > 0) return `${prefix} ${hours} giờ ${mins > 0 ? `${mins} phút` : ''}`.trim();
  if (mins > 0) return `${prefix} ${mins} phút`;
  return `${prefix} < 1 phút`;
}

export function formatDateTimeVN(ms) {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString('vi-VN');
  }
}

export function detectInAppBrowser() {
  const ua = navigator.userAgent || '';
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/Messenger/i.test(ua)) return 'Messenger';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return 'TikTok';
  if (/Line\//i.test(ua)) return 'Line';
  return null;
}

export function isInsecureCameraContext() {
  if (typeof window === 'undefined') return false;
  return !window.isSecureContext;
}

export function passwordStrength(pw) {
  if (!pw) return { score: 0, label: '', color: 'transparent' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw) && /[^a-zA-Z\d]/.test(pw)) score += 1;
  if (pw.length < 8) return { score: 1, label: 'Quá ngắn', color: '#DC2626' };
  if (score <= 1) return { score: 1, label: 'Yếu', color: '#DC2626' };
  if (score === 2) return { score: 2, label: 'Trung bình', color: '#D97706' };
  if (score === 3) return { score: 3, label: 'Khá tốt', color: '#0A74DA' };
  return { score: 4, label: 'Mạnh', color: '#0F9D58' };
}

export function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CĐ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function canvasToBlob(canvas, quality) {
  return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/jpeg', quality));
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

/**
 * Capture frame from <video>, stamp server timestamp + branch/activity watermark,
 * and compress to ~150 KB JPEG to match storage budget in the project plan.
 */
export async function compressPhotoFromVideo(
  video,
  { cdTen, hdTen, serverTimeMs, coords, mirror = false, maxBytes = 175 * 1024 } = {},
) {
  if (!video || !video.videoWidth || !video.videoHeight) {
    throw new Error('Camera chưa sẵn sàng, vui lòng chờ 1 giây rồi thử lại');
  }
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(320, Math.round(srcW * scale));
  const h = Math.max(240, Math.round(srcH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, w, h);
  if (mirror) ctx.setTransform(1, 0, 0, 1, 0, 0);

  // Subtle dark gradient watermark bar at bottom
  const pad = Math.round(Math.max(12, w * 0.024));
  const fontSizeMain = Math.round(Math.max(14, w * 0.025));
  const fontSizeSub = Math.round(Math.max(11, w * 0.019));

  ctx.font = `700 ${fontSizeMain}px "Be Vietnam Pro", system-ui, sans-serif`;
  const titleLines = wrapText(ctx, `Chi đoàn ${cdTen}`, w - pad * 2);
  ctx.font = `500 ${fontSizeSub}px "Be Vietnam Pro", system-ui, sans-serif`;
  const subParts = [formatDateTimeVN(serverTimeMs || Date.now())];
  if (coords && Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)) {
    subParts.push(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
  }
  const subLine = subParts.join(' • ');
  const actLine = hdTen ? wrapText(ctx, hdTen, w - pad * 2)[0] : '';

  const lineHMain = fontSizeMain * 1.25;
  const lineHSub = fontSizeSub * 1.3;
  const barH =
    pad * 2 +
    titleLines.length * lineHMain +
    (actLine ? lineHSub : 0) +
    lineHSub +
    12;

  const grad = ctx.createLinearGradient(0, h - barH - 28, 0, h);
  grad.addColorStop(0, 'rgba(7, 22, 48, 0)');
  grad.addColorStop(0.32, 'rgba(7, 22, 48, 0.58)');
  grad.addColorStop(1, 'rgba(7, 22, 48, 0.86)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h - barH - 28, w, barH + 28);

  // Red-blue mini youth accent stripe
  ctx.fillStyle = '#0A74DA';
  ctx.fillRect(pad, h - barH + pad, 4, barH - pad * 2);

  let y = h - barH + pad + fontSizeMain * 0.92;
  const textX = pad + 14;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${fontSizeMain}px "Be Vietnam Pro", system-ui, sans-serif`;
  for (const ln of titleLines) {
    ctx.fillText(ln, textX, y);
    y += lineHMain;
  }
  if (actLine) {
    ctx.fillStyle = 'rgba(226, 238, 255, 0.95)';
    ctx.font = `500 ${fontSizeSub}px "Be Vietnam Pro", system-ui, sans-serif`;
    ctx.fillText(actLine, textX, y - 2);
    y += lineHSub;
  }
  ctx.fillStyle = '#FDE047';
  ctx.font = `600 ${fontSizeSub}px "Be Vietnam Pro", system-ui, sans-serif`;
  ctx.fillText(subLine, textX, y);

  let blob = await canvasToBlob(c, 0.72);
  for (const q of [0.6, 0.5, 0.42, 0.34]) {
    if (!blob || blob.size <= maxBytes) break;
    blob = await canvasToBlob(c, q);
  }
  if (!blob) throw new Error('Không thể xử lý ảnh vừa chụp, vui lòng thử lại');
  return {
    blob,
    url: URL.createObjectURL(blob),
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    width: w,
    height: h,
  };
}
