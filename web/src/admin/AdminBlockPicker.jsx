import { BrandMark, IconLogOut } from '../components/Icons.jsx';
import { DATA_BLOCKS } from '../utils.js';

export default function AdminBlockPicker({ onSelect, onLogout }) {
  return (
    <div className="app-shell">
      <div className="login-screen">
        <section className="login-hero">
          <div className="hero-row">
            <BrandMark size={64} />
            <div style={{ minWidth: 0 }}>
              <h1 className="hero-title">Chọn khối quản lý</h1>
              <div className="hero-eyebrow" style={{ marginTop: 4 }}>Đoàn Phường Phú Xuân</div>
              <div className="hero-org">Thành phố Huế</div>
            </div>
          </div>
          <p className="hero-sub">Chọn khối để mở đúng danh sách chi đoàn, hoạt động và bảng xếp hạng.</p>
        </section>
        <main className="login-card-wrap">
          <section className="card stack">
            {DATA_BLOCKS.map(block => (
              <button
                key={block.value}
                type="button"
                className="btn btn-primary"
                onClick={() => onSelect(block.value)}
              >
                {block.label}
              </button>
            ))}
            <button type="button" className="btn btn-outline" onClick={() => onLogout('')}>
              <IconLogOut size={17} /> Đăng xuất
            </button>
          </section>
        </main>
      </div>
    </div>
  );
}
