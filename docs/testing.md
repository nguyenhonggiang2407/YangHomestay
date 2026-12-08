# Kiểm thử YangHomestay

## Các bài kiểm tra cục bộ

Chạy từ thư mục gốc của repository:

```bash
php backend/tests/test-pricing.php
php backend/tests/test-availability.php
php backend/tests/test-rbac.php
php backend/tests/test-yangmatch-validation.php
php backend/tests/test-writable-test-guard.php
php backend/tests/test-customer-request-contract.php
php backend/tests/test-admin-password-tool.php
node --test customer/tests/*.test.cjs
node tools/check-browser-syntax.mjs
node tools/check-assets.cjs
python3 backend/tests/run-supabase-transport.py
```

Ba bài kiểm tra PHP kiểm tra cách tính giá, khoảng ngày đặt phòng và quyền theo vai trò.

## Kiểm tra với Supabase

`backend/tests/live-test.php` gọi các service và có ghi/xóa dữ liệu. Nó và mọi
worker của `concurrency-test.php` từ chối trước bootstrap, trừ khi chạy CLI,
`YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS=1`, file cấu hình local có đúng
`url=https://127.0.0.1:54321`, `environment=isolated-test` và khóa fixture riêng.
Không fallback khóa/URL từ biến deployment. TLS vẫn phải xác minh được chứng chỉ
loopback bằng CA riêng. Đây phải là Supabase/PostgREST fixture mới dùng một lần,
không phải project cloud hay database production. Fixture ngày/ưu đãi của live
suite còn cần làm mới trước khi kết luận toàn suite nghiệp vụ đạt.

Sau khi thiết lập fixture đúng điều kiện:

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
khoảng vừa giải phóng. Migration 015 được áp dụng để kiểm tra key sai định dạng,
payload xung đột, replay sau đổi giá/hủy và cách ly key giữa hai khách; các action
ghi còn được thử bằng GET có JSON body. Đây là bài smoke **API khách hàng và nội bộ** với PHP built-in
server và PostgREST thật, không phải kiểm thử Apache, browser UI, hệ thống
Supabase cloud (gồm gateway/Auth/Storage), hoặc giao dịch production.

Runner sao chép mã PHP được cho phép và assets/customer vào docroot tạm, không
sao chép cấu hình thật. Nếu đã cài browser test dependencies, đặt
`YANGHOMESTAY_BROWSER_SMOKE=1` để gọi `tests/browser/php-booking.cjs` khi stack
thật vẫn còn sống; test nhận duy nhất `YANGHOMESTAY_TEST_BASE_URL` loopback.
Dependencies dùng chung với bộ browser hiện có: chạy `npm ci` và
`npx playwright install chromium` trong `tests/browser` trước. Không thêm runtime
dependency cho website. Bộ mới thử mất phản hồi sau DB commit, reload, retry cùng
UUID/booking, trạng thái hiện tại sau hủy, giới hạn 90/91 đêm và gallery bàn phím.

CI vẫn giữ toàn bộ Java booking, browser immersive ba engine/sáu kích thước,
kiểm tra HTTP connection reuse và archive PHP của bản interface 2.0. Các job
PostgreSQL, PHP/PostgREST và secret scan được thêm vào, không thay các check cũ.

`backend/tests/postgres-integration.py` dùng `psql`, database rỗng tên
`yanghomestay_ci` tại `PGHOST=127.0.0.1`, áp dụng mọi migration đánh số và chạy
các ca đồng thời/giá/quota. Phần retry quan sát transaction thứ hai chờ khóa,
chứng minh hai phản hồi cùng một booking, fingerprint, quyền bảng/RPC, rollback
và việc hủy/đổi giá không tạo lại đơn. Chỉ khởi chạy trên database mới dùng một lần;
script từ chối database không rỗng và connection override.

Giới hạn tài nguyên 90 đêm được thử tại 90/91 và ngày trả năm 9999 trong PHP
thuần, API HTTP và cả RPC legacy/keyed. TLS gateway fixture đếm request chỉ theo
đường dẫn: public quote quá dài phải trả 422 và số request Data API không đổi.
Không suy ra phép đo load/capacity từ kiểm tra giới hạn đầu vào này.

Migration 017 và fixture nội bộ kiểm tra khóa đúng credential seed đã biết,
giữ tài khoản đã đổi hash/định danh và từ chối session khi chủ sở hữu bị khóa.
Controller nội bộ được kiểm tra method/CSRF cùng controller khách hàng;
`test-admin-password-tool.php` kiểm tra helper offline với input UTF-8, giới hạn
16/72 byte, ký tự điều khiển và việc không nhận mật khẩu qua tham số. Xem
[bootstrap quản trị](secure-admin-bootstrap.md) trước khi áp dụng lên môi trường riêng.

### Ngày đặt sau khi khách đăng nhập

Bài browser smoke dùng form đăng nhập thật sau khi khách chọn ngày và bấm nút
đặt. Ứng dụng chỉ lưu mã căn và hai ngày tối đa 10 phút trong tab; khôi phục đúng
căn một lần, không giữ số khách, voucher, thông tin tài khoản hoặc báo giá cũ.
Kiểm tra báo giá và phòng trống mới, xác minh chưa có booking sau khi khôi phục,
rồi chỉ tạo yêu cầu sau lần bấm xác nhận riêng. Kiểm tra lưu trữ cũng bao gồm
dữ liệu hết hạn, sai căn, ngày không hợp lệ và trình duyệt chặn storage.
