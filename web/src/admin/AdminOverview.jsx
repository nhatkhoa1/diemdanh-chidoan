import { formatCountdown, formatDistance, LOAI_META } from '../utils.js';
import SecurePhoto from './SecurePhoto.jsx';
import {
  IconCalendar,
  IconCheck,
  IconCheckCircle,
  IconChevronRight,
  IconClipboardCheck,
  IconClock,
  IconExternal,
  IconPlus,
  IconUsers,
  IconX,
} from '../components/Icons.jsx';

export default function AdminOverview({
  data,
  token,
  onNavigate,
  onOpenCreateActivity,
  onMonitorActivity,
  onReviewDecision,
  onZoomPhoto,
}) {
  if (!data) return null;
  const { counts, openActivities, pending, serverNow } = data;

  return (
    <div className="stack">
      <div className="adm-kpi-grid">
        <div className="adm-kpi">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Tổng chi đoàn</span>
            <span className="adm-kpi-icon" style={{ background: 'var(--brand-soft)', color: 'var(--brand)' }}>
              <IconUsers size={20} />
            </span>
          </div>
          <div className="adm-kpi-num">{counts.tongChiDoan}</div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {counts.daCapNhatSiSo}/{counts.tongChiDoan} đã nhập sĩ số
          </span>
        </div>

        <div className="adm-kpi">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Hoạt động đang mở</span>
            <span className="adm-kpi-icon" style={{ background: 'var(--purple-soft)', color: 'var(--purple)' }}>
              <IconCalendar size={20} />
            </span>
          </div>
          <div className="adm-kpi-num">{counts.dangMo}</div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Tổng cộng {counts.tongHoatDong} hoạt động
          </span>
        </div>

        <div className="adm-kpi">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Đang chờ duyệt</span>
            <span className="adm-kpi-icon" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
              <IconClock size={20} />
            </span>
          </div>
          <div className="adm-kpi-num" style={{ color: counts.choDuyet > 0 ? 'var(--warning)' : undefined }}>
            {counts.choDuyet}
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Cần kiểm tra ảnh & vị trí
          </span>
        </div>

        <div className="adm-kpi">
          <div className="adm-kpi-top">
            <span className="adm-kpi-label">Lượt hợp lệ</span>
            <span className="adm-kpi-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
              <IconCheckCircle size={20} />
            </span>
          </div>
          <div className="adm-kpi-num" style={{ color: 'var(--success)' }}>
            {counts.hopLe}
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {counts.tuChoi} lượt đã từ chối
          </span>
        </div>
      </div>

      {counts.daCapNhatSiSo === 0 && (
        <div className="alert alert-warning" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span>
            <strong>Gợi ý thiết lập:</strong> Hiện chưa có chi đoàn nào được nhập sĩ số. Hãy vào mục <strong>Chi đoàn</strong> để nhập sĩ số hàng loạt nhanh chóng.
          </span>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onNavigate('branches')}>
            Nhập sĩ số ngay
          </button>
        </div>
      )}

      <div className="adm-two-col">
        {/* Open activities live status */}
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h3 className="adm-panel-title">
              <IconCalendar size={18} style={{ color: 'var(--brand)' }} />
              Hoạt động đang mở ({openActivities.length})
            </h3>
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreateActivity}>
              <IconPlus size={16} /> Tạo hoạt động
            </button>
          </div>

          {openActivities.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>
              <div className="empty-icon"><IconCalendar size={24} /></div>
              <h3>Chưa có hoạt động đang mở</h3>
              <p>Tạo hoạt động chung (gán đủ {counts.tongChiDoan} chi đoàn) hoặc hoạt động riêng để bắt đầu nhận điểm danh.</p>
            </div>
          ) : (
            <div className="stack-sm">
              {openActivities.map(a => {
                const loai = LOAI_META[a.loai] || LOAI_META.khac;
                const total = a.tongYeuCau || 1;
                const pctOk = (a.hopLe * 100) / total;
                const pctWait = (a.choDuyet * 100) / total;
                const pctBad = (a.tuChoi * 100) / total;
                const cdText = formatCountdown(a.gioDongMs, serverNow, 'Còn');
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="activity-card clickable"
                    onClick={() => onMonitorActivity(a.id)}
                  >
                    <div className="activity-card-top">
                      <span className={`chip ${loai.cls}`}>{loai.full}</span>
                      <span className="countdown-pill"><IconClock size={13} /> {cdText || 'Sắp đóng'}</span>
                    </div>
                    <h4 className="activity-name">{a.ten}</h4>
                    <div>
                      <div className="adm-progress-row">
                        <span>
                          Hợp lệ <strong>{a.hopLe}</strong> • Chờ duyệt <strong>{a.choDuyet}</strong>
                        </span>
                        <strong>{a.hopLe + a.choDuyet}/{a.tongYeuCau}</strong>
                      </div>
                      <div className="adm-progress-bar">
                        <div className="adm-seg-ok" style={{ width: `${pctOk}%` }} />
                        <div className="adm-seg-wait" style={{ width: `${pctWait}%` }} />
                        <div className="adm-seg-bad" style={{ width: `${pctBad}%` }} />
                      </div>
                    </div>
                    <div className="activity-footer">
                      <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Đóng: {a.gioDong}</span>
                      <span className="cta-inline">Theo dõi trực tiếp <IconChevronRight size={15} /></span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Pending review queue preview */}
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h3 className="adm-panel-title">
              <IconClipboardCheck size={18} style={{ color: 'var(--warning)' }} />
              Chờ duyệt gần đây ({counts.choDuyet})
            </h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('review')}>
              Xem tất cả
            </button>
          </div>

          {pending.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px 16px' }}>
              <div className="empty-icon" style={{ background: 'var(--success-soft)', color: 'var(--success)' }}>
                <IconCheckCircle size={24} />
              </div>
              <h3>Không có lượt nào chờ duyệt</h3>
              <p>Tất cả lượt điểm danh ngoài bán kính sẽ xuất hiện tại đây để BCH Đoàn kiểm tra.</p>
            </div>
          ) : (
            <div className="stack-sm">
              {pending.map(p => (
                <div key={p.id} className="card-flat" style={{ padding: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
                  <SecurePhoto
                    diemDanhId={p.id}
                    coAnh={p.coAnh}
                    token={token}
                    alt={p.tenChiDoan}
                    onClick={url => onZoomPhoto(url, `${p.tenChiDoan} — ${p.tenHoatDong}`)}
                    style={{ width: 78, height: 60, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      Chi đoàn {p.tenChiDoan}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.tenHoatDong}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--warning)', fontWeight: 600, marginTop: 2 }}>
                      Cách {formatDistance(p.khoangCach)} (giới hạn {formatDistance(p.banKinh)})
                    </div>
                  </div>
                  <div className="adm-actions" style={{ flexDirection: 'column' }}>
                    <button
                      type="button"
                      className="adm-act-btn success"
                      style={{ padding: '4px 8px', minHeight: 28 }}
                      title="Chấp nhận"
                      onClick={() => onReviewDecision(p.id, 'hop_le')}
                    >
                      <IconCheck size={14} />
                    </button>
                    <button
                      type="button"
                      className="adm-act-btn reject"
                      style={{ padding: '4px 8px', minHeight: 28 }}
                      title="Từ chối"
                      onClick={() => onReviewDecision(p.id, 'tu_choi')}
                    >
                      <IconX size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {pending.some(p => p.lat || p.lng) && (
                <p className="helper-note" style={{ display: 'flex', justifyContent: 'center', gap: 4, alignItems: 'center' }}>
                  <IconExternal size={12} /> Bấm vào ảnh để phóng to hoặc sang mục Duyệt để mở bản đồ.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
