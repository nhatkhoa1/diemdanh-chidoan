import { useMemo, useState } from 'react';
import {
  IconAlert,
  IconCheck,
  IconCopy,
  IconEdit,
  IconKey,
  IconSearch,
  IconUserPlus,
  IconX,
} from '../components/Icons.jsx';

export default function AdminBranches({ api, branches, onReload, onToast }) {
  const [query, setQuery] = useState('');
  const [dirtySiSo, setDirtySiSo] = useState({});
  const [savingBatch, setSavingBatch] = useState(false);
  const [err, setErr] = useState('');

  // Add / Edit modal
  const [modal, setModal] = useState(null); // { mode: 'create' | 'edit', ... }
  const [formErr, setFormErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Temp password modal (shown once)
  const [cred, setCred] = useState(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter(
      b =>
        b.ten.toLowerCase().includes(q) ||
        (b.biThu || '').toLowerCase().includes(q) ||
        (b.tenDangNhap || '').toLowerCase().includes(q) ||
        (b.ma || '').toLowerCase().includes(q),
    );
  }, [branches, query]);

  const dirtyEntries = Object.entries(dirtySiSo);

  function setInlineSiSo(id, originalVal, raw) {
    const trimmed = raw.trim();
    const num = trimmed === '' ? 0 : Number(trimmed);
    setDirtySiSo(prev => {
      const next = { ...prev };
      if (num === originalVal) delete next[id];
      else next[id] = trimmed;
      return next;
    });
  }

  async function saveBatchSiSo() {
    setSavingBatch(true);
    setErr('');
    try {
      const items = dirtyEntries.map(([id, v]) => ({ id: Number(id), siSo: v === '' ? 0 : Number(v) }));
      const res = await api('/api/admin/chi-doan/si-so-batch', {
        method: 'POST',
        body: { items },
      });
      setDirtySiSo({});
      onToast(`Đã lưu sĩ số cho ${res.updated} chi đoàn`);
      await onReload();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSavingBatch(false);
    }
  }

  function openCreate() {
    setFormErr('');
    setModal({
      mode: 'create',
      ten: '',
      biThu: '',
      siSo: '0',
      ma: '',
      tenDangNhap: '',
      matKhau: '',
    });
  }

  function openEdit(b) {
    setFormErr('');
    setModal({
      mode: 'edit',
      id: b.id,
      ten: b.ten,
      biThu: b.biThu || '',
      siSo: String(b.siSo ?? 0),
      ma: b.ma || '',
    });
  }

  async function submitModal(e) {
    e.preventDefault();
    if (!modal) return;
    setBusy(true);
    setFormErr('');
    try {
      if (modal.mode === 'create') {
        const res = await api('/api/admin/chi-doan', {
          method: 'POST',
          body: {
            ten: modal.ten,
            biThu: modal.biThu,
            siSo: modal.siSo,
            ma: modal.ma,
            tenDangNhap: modal.tenDangNhap,
            matKhau: modal.matKhau,
          },
        });
        setModal(null);
        setCred({
          title: `Đã tạo Chi đoàn ${res.ten}`,
          tenDangNhap: res.tenDangNhap,
          matKhauTam: res.matKhauTam,
        });
      } else {
        await api(`/api/admin/chi-doan/${modal.id}`, {
          method: 'PUT',
          body: {
            ten: modal.ten,
            biThu: modal.biThu,
            siSo: Number(modal.siSo || 0),
            ma: modal.ma,
          },
        });
        setModal(null);
        onToast('Đã cập nhật thông tin chi đoàn');
      }
      await onReload();
    } catch (x) {
      setFormErr(x.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(b) {
    const ok = window.confirm(
      `Đặt lại mật khẩu cho Chi đoàn ${b.ten} (${b.tenDangNhap})?\nMật khẩu cũ sẽ không còn dùng được và chi đoàn sẽ phải đổi mật khẩu ở lần đăng nhập kế tiếp.`,
    );
    if (!ok) return;
    setErr('');
    try {
      const res = await api(`/api/admin/chi-doan/${b.id}/reset-password`, {
        method: 'POST',
        body: {},
      });
      setCred({
        title: `Mật khẩu mới — Chi đoàn ${b.ten}`,
        tenDangNhap: res.tenDangNhap,
        matKhauTam: res.matKhauTam,
      });
      await onReload();
    } catch (x) {
      setErr(x.message);
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`Đã sao chép ${label}`);
    } catch {
      onToast('Không thể sao chép tự động, vui lòng bôi đen để copy.');
    }
  }

  const totalMembers = branches.reduce((s, b) => s + (b.siSo || 0), 0);

  return (
    <div className="stack">
      <div className="adm-toolbar">
        <div className="adm-search-wrap">
          <IconSearch size={16} />
          <input
            className="input"
            aria-label="Tìm chi đoàn, Bí thư, tài khoản hoặc mã"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {dirtyEntries.length > 0 && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={saveBatchSiSo} disabled={savingBatch}>
              {savingBatch ? <span className="spinner dark" /> : <IconCheck size={15} />}
              Lưu {dirtyEntries.length} sĩ số
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <IconUserPlus size={16} /> Thêm chi đoàn
          </button>
        </div>
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
        Hiển thị <strong>{filtered.length}/{branches.length}</strong> chi đoàn • Tổng sĩ số đã nhập: <strong>{totalMembers}</strong> đoàn viên. Bạn có thể gõ sĩ số trực tiếp ngay trong bảng rồi bấm <strong>Lưu sĩ số</strong>.
      </div>

      {err && <div className="alert alert-error"><IconAlert size={18} /><span>{err}</span></div>}

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th className="adm-sticky-col">Chi đoàn</th>
              <th>Bí thư</th>
              <th>Tài khoản</th>
              <th>Mã</th>
              <th>Sĩ số</th>
              <th>Hợp lệ</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(b => {
              const isDirty = Object.prototype.hasOwnProperty.call(dirtySiSo, b.id);
              const val = isDirty ? dirtySiSo[b.id] : String(b.siSo ?? 0);
              return (
                <tr key={b.id}>
                  <td className="adm-sticky-col"><strong>{b.ten}</strong></td>
                  <td>{b.biThu || <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                  <td>
                    <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12.5 }}>{b.tenDangNhap || '—'}</span>
                    {b.doiMk && (
                      <span className="badge badge-warning" style={{ marginLeft: 6, padding: '2px 7px', fontSize: 10.5 }}>
                        Chưa đổi MK
                      </span>
                    )}
                  </td>
                  <td><span className="chip chip-slate">{b.ma}</span></td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      className={`adm-inline-num ${isDirty ? 'dirty' : ''}`}
                      value={val}
                      onChange={e => setInlineSiSo(b.id, b.siSo ?? 0, e.target.value)}
                      aria-label={`Sĩ số chi đoàn ${b.ten}`}
                    />
                  </td>
                  <td><strong>{b.soHopLe}</strong></td>
                  <td>
                    <div className="adm-actions">
                      <button type="button" className="adm-act-btn" onClick={() => openEdit(b)}>
                        <IconEdit size={13} /> Sửa
                      </button>
                      <button
                        type="button"
                        className="adm-act-btn"
                        title="Đặt lại mật khẩu"
                        disabled={!b.taiKhoanId}
                        onClick={() => resetPassword(b)}
                      >
                        <IconKey size={13} /> Đặt lại MK
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add / Edit modal */}
      {modal && (
        <div className="adm-modal-backdrop" onClick={() => setModal(null)}>
          <div className="adm-modal" onClick={e => e.stopPropagation()}>
            <div className="sheet-header">
              <h3 style={{ margin: 0, fontSize: 18 }}>
                {modal.mode === 'create' ? 'Thêm chi đoàn mới' : `Sửa Chi đoàn ${modal.ten}`}
              </h3>
              <button type="button" className="icon-btn dark" onClick={() => setModal(null)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            <form className="stack" onSubmit={submitModal}>
              {formErr && <div className="alert alert-error"><IconAlert size={17} /><span>{formErr}</span></div>}
              <label className="field">
                <span className="field-label">Tên chi đoàn *</span>
                <input className="input" value={modal.ten} onChange={e => setModal(m => ({ ...m, ten: e.target.value }))} required />
              </label>
              <div className="adm-form-grid cols-2">
                <label className="field">
                  <span className="field-label">Bí thư chi đoàn</span>
                  <input className="input" value={modal.biThu} onChange={e => setModal(m => ({ ...m, biThu: e.target.value }))} />
                </label>
                <label className="field">
                  <span className="field-label">Sĩ số</span>
                  <input className="input" type="number" min="0" value={modal.siSo} onChange={e => setModal(m => ({ ...m, siSo: e.target.value }))} required />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Mã nội bộ {modal.mode === 'create' ? '(để trống tự sinh)' : '*'}</span>
                <input
                  className="input"
                  maxLength={10}
                  value={modal.ma}
                  onChange={e => setModal(m => ({ ...m, ma: e.target.value.toUpperCase() }))}
                  required={modal.mode === 'edit'}
                />
              </label>

              {modal.mode === 'create' && (
                <div className="adm-form-grid cols-2">
                  <label className="field">
                    <span className="field-label">Tên đăng nhập *</span>
                    <input
                      className="input"
                      value={modal.tenDangNhap}
                      onChange={e => setModal(m => ({ ...m, tenDangNhap: e.target.value }))}
                      autoCapitalize="none"
                      required
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Mật khẩu tạm (tự sinh nếu trống)</span>
                    <input
                      className="input"
                      value={modal.matKhau}
                      onChange={e => setModal(m => ({ ...m, matKhau: e.target.value }))}
                    />
                  </label>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setModal(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                  {busy && <span className="spinner" />}
                  {modal.mode === 'create' ? 'Tạo chi đoàn' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-time credentials modal */}
      {cred && (
        <div className="adm-modal-backdrop" onClick={() => setCred(null)}>
          <div className="adm-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="sheet-header">
              <h3 style={{ margin: 0, fontSize: 18 }}>{cred.title}</h3>
              <button type="button" className="icon-btn dark" onClick={() => setCred(null)} aria-label="Đóng">
                <IconX size={18} />
              </button>
            </div>
            <div className="stack">
              <div className="alert alert-warning" style={{ fontSize: 13 }}>
                <IconAlert size={18} />
                <span>Hãy sao chép mật khẩu tạm ngay. Vì lý do bảo mật, hệ thống sẽ không hiển thị lại mật khẩu này.</span>
              </div>
              <div className="adm-cred-box">
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>Tên đăng nhập</div>
                  <div className="adm-cred-row">
                    <span>{cred.tenDangNhap}</span>
                    <button type="button" className="adm-act-btn" onClick={() => copyText(cred.tenDangNhap, 'tên đăng nhập')}>
                      <IconCopy size={14} /> Copy
                    </button>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>Mật khẩu tạm (phải đổi khi đăng nhập)</div>
                  <div className="adm-cred-row">
                    <span>{cred.matKhauTam}</span>
                    <button type="button" className="adm-act-btn" onClick={() => copyText(cred.matKhauTam, 'mật khẩu tạm')}>
                      <IconCopy size={14} /> Copy
                    </button>
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setCred(null)}>
                Đã lưu lại, đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
