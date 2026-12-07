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

## Kiểm tra ghi dữ liệu chỉ dành cho Supabase thử cục bộ

Hai script `live-test.php` và `concurrency-test.php` tạo và xóa dữ liệu. Chỉ chạy
trên **database dùng một lần**, mới seed theo [hướng dẫn](../database/supabase/README.md).
Không dùng cổng này để tunnel hoặc proxy về database thật. Không chạy seed trên production.

1. Cấu hình endpoint Supabase/PostgREST thử cục bộ đúng **`https://127.0.0.1:54321`**.
   Nếu stack thử chỉ phục vụ HTTP, cần kết thúc TLS bằng cấu hình cục bộ có chứng chỉ được PHP/cURL
   tin cậy cho địa chỉ này. Không tắt xác minh TLS.
2. Tại bản checkout riêng, tạo tệp gitignored `backend/config.supabase.local.php`.
   Dùng URL chính xác ở trên (không thêm slash), `environment` là `isolated-test`,
   và `secret_key` riêng của database thử. Không dùng key của host demo.
3. Khởi chạy rõ ràng từ CLI (ví dụ Bash trên Linux/macOS):

```bash
YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS=1 php backend/tests/live-test.php
YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS=1 php backend/tests/concurrency-test.php
```

Thiếu opt-in hoặc cấu hình không trùng khớp thì script dừng trước khi nạp ứng dụng.
Các biến môi trường Supabase thông thường không được dùng làm fallback cho hai script.
Không chuẩn bị được endpoint local đúng yêu cầu thì bỏ qua hai script, không trỏ qua host khác.

Suite concurrency truyền cùng một khoảng ngày tương lai cho hai tiến trình PHP;
kết quả nghiệp vụ mong đợi là đúng một booking thành công và một phản hồi 409.
Suite live vẫn có các fixture lịch và khuyến mãi gắn với seed cũ; cần cập nhật riêng
trước khi dùng suite đó để đánh giá toàn bộ luồng hiện tại. Hai suite gọi service,
không thay thế kiểm thử phiên đăng nhập qua HTTP.

Chạy kiểm thử hàng rào an toàn mà không kết nối database:

```bash
php backend/tests/test-writable-test-guard.php
```

## PostgreSQL dùng một lần: kiểm thử RPC đặt phòng

Trên Linux có Python 3 và Docker Engine cục bộ tại `/var/run/docker.sock`,
chạy từ gốc repository:

```bash
python3 backend/tests/test-postgres-booking.py
```

Script dùng image `postgres:17`, tạo container có tên riêng, không gắn thư mục máy,
không công bố cổng và không kết nối mạng. Không đọc `.env`, Supabase URL hay
khóa từ môi trường. Chỉ nạp migration 001/003–007/009 và dữ liệu mẫu tổng hợp
vào đúng database mới; không chạy seed production. Image cần có sẵn hoặc tải
được từ Docker Registry. Dữ liệu và container được dọn sau khi chạy.

Kiểm tra quyền gọi RPC và cờ RLS, từ chối ngày quá khứ và vượt sức chứa,
hai kết nối DB tranh cùng căn (phải quan sát được một kết nối chờ advisory lock),
giá từng đêm và tổng tiền lưu trong DB, và hai kỳ thuê tiếp giáp. Đây là kiểm thử
**PostgreSQL trực tiếp** với vai trò Supabase giả lập. Không xác nhận PostgREST,
phiên PHP/CSRF, các chính sách đang chạy trên cloud hay luồng browser đã đăng nhập.
Dùng phần Supabase cục bộ phía trên cho bước tích hợp tiếp theo.

## Các luồng cần thử trên trình duyệt

- Tìm theo ngày, khu vực và số khách.
- Ảnh và thông tin căn khớp với dữ liệu.
- Đăng nhập, đăng xuất và truy cập chéo giữa các vai trò.
- Báo giá, gửi yêu cầu đặt chỗ, xem lại và hủy yêu cầu theo trạng thái cho phép.
- Menu, modal và bảng không tràn ở màn hình nhỏ.

Các lệnh trên là cách kiểm tra dự án; kết quả phụ thuộc phiên bản mã nguồn
và môi trường đang chạy. Kiểm tra cú pháp không thay cho kiểm tra luồng đặt phòng.
