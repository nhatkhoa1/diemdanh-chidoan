import { formatCountdown, LOAI_META } from '../utils.js';
import {
  IconCalendar,
  IconChevronRight,
  IconClock,
  IconPlus,
  IconUsers,
} from '../components/Icons.jsx';

export default function AdminOverview({
  data,
  onNavigate,
  onOpenCreateActivity,
  onMonitorActivity,
}) {
  if (!data) return null;
  const { counts, openActivities, serverNow } = data;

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

      <div className="stack">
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
              <p>Tạo hoạt động chung (gán đủ {counts.tongChiDoan} chi đoàn), riêng hoặc đặc thù để bắt đầu nhận điểm danh.</p>
            </div>
          ) : (
            <div className="stack-sm">
              {openActivities.map(a => {
                const loai = LOAI_META[a.loai] || LOAI_META.khac;
                const total = a.tongYeuCau || 1;
                const pctOk = (a.hopLe * 100) / total;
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
                          Hợp lệ <strong>{a.hopLe}</strong> • Bị từ chối <strong>{a.tuChoi}</strong>
                        </span>
                        <strong>{a.hopLe + a.tuChoi}/{a.tongYeuCau}</strong>
                      </div>
                      <div className="adm-progress-bar">
                        <div className="adm-seg-ok" style={{ width: `${pctOk}%` }} />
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

      </div>
    </div>
  );
}
