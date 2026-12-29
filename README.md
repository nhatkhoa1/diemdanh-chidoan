# Web điểm danh Chi đoàn (phía người điểm danh)
Cần Node.js 20+ và MySQL 8.

1. Tạo CSDL bằng MySQL Workbench: chạy diemdanh_database.sql, rồi tao_tai_khoan.sql
2. API:  cd server; npm install; sao chép .env.example thành .env và điền mật khẩu
   npm start
3. Web (cửa sổ khác):  cd web; npm install; npm run dev  → http://localhost:5173

Nếu MySQL local dùng `caching_sha2_password` nhưng chưa cấu hình TLS đáng tin cậy,
có thể bật lấy public key chỉ cho kết nối loopback khi chạy API trong PowerShell:
   $env:DB_HOST='127.0.0.1'; $env:DB_ALLOW_LOCAL_PUBLIC_KEY_RETRIEVAL='true'; npm start
Tùy chọn này bị từ chối nếu DB_HOST không phải `127.0.0.1` hoặc `::1`; không dùng trên production.

Thử trên điện thoại: camera và GPS cần HTTPS, ví dụ chạy
   cloudflared tunnel --url http://localhost:5173
(chỉ để thử, chạy thật thì build web và đặt sau máy chủ có HTTPS).
Ảnh lưu trong server/uploads, nhớ sao lưu.

Hoạt động chung, riêng và đặc thù có bảng xếp hạng riêng. Hoạt động riêng giữ
cách tính +2/-2; hoạt động đặc thù dùng điểm cộng do admin nhập và không trừ
điểm khi vắng. Từ trang tra cứu, mỗi chi đoàn có thể đăng ký một lượt bù đang
chờ; admin thấy các lượt này được tô vàng và ưu tiên khi chọn chi đoàn cho hoạt
động. Lượt được hoàn tất khi chi đoàn điểm danh hoạt động được xếp. Admin cũng
có thể ghi nhận có mặt thay cho chi đoàn không có điện thoại và hoàn tác nếu
tích nhầm; thao tác này không tạo check-in giả. Điểm danh lấy GPS từ thiết bị
sau khi user đồng ý, không có ô nhập tọa độ thủ công. Tra địa chỉ được giới
hạn ngữ cảnh Thành phố Huế.

Admin có thể xuất thống kê thi đua Excel theo quý, năm, khoảng ngày tùy chọn
hoặc toàn bộ thời gian; chọn riêng từng bảng xếp hạng hoặc gộp cả ba. File có
trang tổng hợp theo chi đoàn và trang chi tiết từng hoạt động. Kỳ thống kê được
tính theo ngày mở hoạt động.

Hệ thống có hai khối dữ liệu độc lập: Dân cư và Trường học. Admin chọn khối sau
khi đăng nhập và có thể chuyển khối trong trang quản trị; tra cứu công khai
cũng yêu cầu chọn khối. Dữ liệu 47 chi đoàn hiện có thuộc khối Dân cư, còn khối
Trường học khởi tạo trống. Tên và mã chi đoàn được phép trùng giữa hai khối.

Trước khi chạy phiên bản cập nhật, sao lưu CSDL và áp dụng lần lượt các script
trong `server/migrations/README.md`. Ứng dụng không tự chạy migration.
