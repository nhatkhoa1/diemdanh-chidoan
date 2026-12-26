# Web điểm danh Chi đoàn (phía người điểm danh)
Cần Node.js 20+ và MySQL 8.

1. Tạo CSDL bằng MySQL Workbench: chạy diemdanh_database.sql, rồi tao_tai_khoan.sql
2. API:  cd server; npm install; sao chép .env.example thành .env và điền mật khẩu
   npm start
3. Web (cửa sổ khác):  cd web; npm install; npm run dev  → http://localhost:5173

Thử trên điện thoại: camera và GPS cần HTTPS, ví dụ chạy
   cloudflared tunnel --url http://localhost:5173
(chỉ để thử, chạy thật thì build web và đặt sau máy chủ có HTTPS).
Ảnh lưu trong server/uploads, nhớ sao lưu.
