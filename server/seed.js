// node seed.js <ten_dang_nhap> <mat_khau> [user|admin]
import bcrypt from 'bcryptjs';
import db from './db.js';
const [u, p, role = 'user'] = process.argv.slice(2);
if (!u || !p) throw new Error('Thiếu tên đăng nhập hoặc mật khẩu');
await db.execute('INSERT INTO tai_khoan (ten_dang_nhap, mat_khau_hash, vai_tro) VALUES (?,?,?)', [u, await bcrypt.hash(p, 10), role]);
await db.end();
