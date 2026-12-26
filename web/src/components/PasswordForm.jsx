import { useState } from 'react';
import { passwordStrength } from '../utils.js';
import { IconAlert, IconCheck, IconEye, IconEyeOff, IconLock } from './Icons.jsx';

export default function PasswordForm({
  onSubmit,
  submitLabel = 'Lưu mật khẩu mới',
  onCancel,
}) {
  const [cu, setCu] = useState('');
  const [moi, setMoi] = useState('');
  const [lai, setLai] = useState('');
  const [show, setShow] = useState({ cu: false, moi: false, lai: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const strength = passwordStrength(moi);
  const okLen = moi.length >= 8;
  const okDiff = moi.length > 0 && cu.length > 0 && moi !== cu;
  const okMatch = lai.length > 0 && moi === lai;
  const canSubmit = cu.length > 0 && okLen && moi !== cu && okMatch && !busy;

  const toggle = k => setShow(s => ({ ...s, [k]: !s[k] }));

  async function handleSubmit(e) {
    e.preventDefault();
    setErr('');
    if (!okLen) return setErr('Mật khẩu mới cần ít nhất 8 ký tự');
    if (moi === cu) return setErr('Mật khẩu mới phải khác mật khẩu hiện tại');
    if (moi !== lai) return setErr('Hai ô mật khẩu mới chưa khớp nhau');
    setBusy(true);
    try {
      await onSubmit({ cu, moi });
      setCu('');
      setMoi('');
      setLai('');
    } catch (x) {
      setErr(x.message || 'Không đổi được mật khẩu, vui lòng thử lại');
    } finally {
      setBusy(false);
    }
  }

  const renderInput = (key, label, value, setValue, autoComplete) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <div className="input-wrap">
        <span className="input-icon"><IconLock size={18} /></span>
        <input
          className="input has-icon has-action"
          type={show[key] ? 'text' : 'password'}
          value={value}
          onChange={e => setValue(e.target.value)}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          className="input-action"
          onClick={() => toggle(key)}
          aria-label={show[key] ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        >
          {show[key] ? <IconEyeOff size={18} /> : <IconEye size={18} />}
        </button>
      </div>
    </label>
  );

  return (
    <form className="stack" onSubmit={handleSubmit} noValidate>
      {err && (
        <div className="alert alert-error" role="alert">
          <IconAlert size={18} />
          <span>{err}</span>
        </div>
      )}

      {renderInput('cu', 'Mật khẩu hiện tại', cu, setCu, 'current-password')}

      <div>
        {renderInput('moi', 'Mật khẩu mới', moi, setMoi, 'new-password')}
        {moi.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div className="strength-bars" aria-hidden="true">
              {[1, 2, 3, 4].map(n => (
                <div
                  key={n}
                  className="strength-seg"
                  style={{ background: n <= strength.score ? strength.color : undefined }}
                />
              ))}
            </div>
            <div className="pw-meta" style={{ marginTop: 4 }}>
              <span>Độ mạnh mật khẩu</span>
              <strong style={{ color: strength.color }}>{strength.label}</strong>
            </div>
          </div>
        )}
      </div>

      {renderInput('lai', 'Nhập lại mật khẩu mới', lai, setLai, 'new-password')}

      <ul className="checklist">
        <li className={okLen ? 'ok' : ''}>
          <IconCheck size={15} /> Ít nhất 8 ký tự
        </li>
        <li className={okDiff ? 'ok' : ''}>
          <IconCheck size={15} /> Khác mật khẩu hiện tại
        </li>
        <li className={okMatch ? 'ok' : ''}>
          <IconCheck size={15} /> Hai ô mật khẩu mới khớp nhau
        </li>
      </ul>

      <div className="stack-sm" style={{ marginTop: 4 }}>
        <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
          {busy && <span className="spinner" />}
          {busy ? 'Đang cập nhật…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
            Hủy
          </button>
        )}
      </div>
    </form>
  );
}
