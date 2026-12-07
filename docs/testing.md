# Kiểm thử YangHomestay

## Các bài kiểm tra cục bộ

Chạy từ thư mục gốc của repository:

```bash
php backend/tests/test-pricing.php
php backend/tests/test-availability.php
php backend/tests/test-rbac.php
node --check customer/js/api.js
node --check customer/js/ui.js
node --check admin/js/admin.js
node --check staff/js/staff.js
```

Ba bài kiểm tra PHP kiểm tra cách tính giá, khoảng ngày đặt phòng và quyền theo vai trò.

## Kiểm tra với Supabase

`backend/tests/live-test.php` gọi các service trên database đã cấu hình.
Bài kiểm tra tạo tài khoản và booking thử, rồi dọn dữ liệu đó.
Chỉ chạy trên database thử có bộ seed tương ứng:

```bash
php backend/tests/live-test.php
```

`backend/tests/concurrency-test.php` kiểm tra hai yêu cầu đặt cùng căn, cùng ngày.
Kết quả mong đợi là một yêu cầu thành công và một xung đột.
Bài này cần môi trường chạy được hai tiến trình PHP và database thử riêng.

## Các luồng cần thử trên trình duyệt

- Tìm theo ngày, khu vực và số khách.
- Ảnh và thông tin căn khớp với dữ liệu.
- Đăng nhập, đăng xuất và truy cập chéo giữa các vai trò.
- Báo giá, gửi yêu cầu đặt chỗ, xem lại và hủy yêu cầu theo trạng thái cho phép.
- Menu, modal và bảng không tràn ở màn hình nhỏ.

Các lệnh trên là cách kiểm tra dự án; kết quả phụ thuộc phiên bản mã nguồn
và môi trường đang chạy. Kiểm tra cú pháp không thay cho kiểm tra luồng đặt phòng.

## Kiểm thử HTTP: PHP + PostgREST + PostgreSQL dùng một lần

Trên Linux có Python 3.10+, PHP 8+ với `curl` và `mbstring`, OpenSSL và Docker
Engine cục bộ (`/var/run/docker.sock`), chạy:

```bash
python3 backend/tests/php-postgrest-smoke.py
```

Script không nhận URL, khóa hay database thật. Nó chỉ sao chép mã PHP cần thiết
vào thư mục tạm (không sao chép file cấu hình), tạo PostgreSQL 17 riêng với dữ
liệu tổng hợp, rồi chạy PostgREST v16.7 với khóa JWT tạo mới. Cổng PostgREST và
PHP chỉ công bố trên loopback; PostgreSQL không công bố cổng. PHP xác minh
chứng chỉ TLS riêng của gateway cục bộ. Hai image Docker phải có sẵn hoặc lấy được
từ Docker Hub. Container, mạng, cấu hình và session dùng một lần.

Hai phiên HTTP độc lập kiểm tra CSRF/đăng nhập, xoay session, báo giá phía
server, lưu booking và từng đêm, chặn đơn trùng, quyền sở hữu, hủy và đặt lại
khoảng vừa giải phóng. Đây là bài smoke **API khách hàng** với PHP built-in
server và PostgREST thật, không phải kiểm thử Apache, browser UI, hệ thống
Supabase cloud (gồm gateway/Auth/Storage), hoặc giao dịch production.

### Chromium: khách xem phòng → đăng nhập → đặt → hủy

Dùng cùng các điều kiện Docker/PHP ở trên. Cài Playwright trong môi trường Python
riêng, sau đó chạy:

```bash
python3 -m venv .venv-browser
. .venv-browser/bin/activate
python -m pip install playwright==1.59.0
python -m playwright install --with-deps chromium
python backend/tests/php-postgrest-smoke.py --browser-output /tmp/yh-browser-evidence
```

Trình duyệt Chromium 390×844 chỉ gọi máy chủ PHP loopback, không gọi host thật
hoặc font/CDN bên ngoài. Bài kiểm tra bấm căn nổi bật, kiểm tra báo giá, đi qua
đăng nhập, quay lại đúng căn, đặt và hủy trên giao diện; đối chiếu tổng tiền,
số bản ghi và trạng thái cuối trong PostgreSQL. Ghi lại biên nhận và lịch sử
đã hủy bằng ảnh từ dữ liệu giả; CI lưu ảnh khi kiểm thử đạt. Chưa xác nhận
Firefox/WebKit, Apache hoặc Supabase managed trên môi trường triển khai.
