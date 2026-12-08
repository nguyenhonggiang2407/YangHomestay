# Triển khai YangHomestay

## Yêu cầu

- Apache với mod_rewrite và quyền đọc .htaccess.
- PHP 8 trở lên, cURL, Session và kết nối HTTPS ra Supabase.
- Database Supabase PostgreSQL đã chạy schema và các migration cần thiết.

## Đặt mã nguồn

Chỉ đặt gói web PHP trong document root của domain, thường là `httpdocs`.
Không tải toàn bộ repository lên web: mã Java, Git, SQL, tài liệu, công cụ
và cấu hình cục bộ không phải nội dung công khai.
Các thư mục `customer`, `admin`, `manager`, `staff`, `backend` và `assets`
phải cùng cấp với `index.php`.

Từ một checkout sạch đã commit, tạo ZIP chỉ chứa các tệp web được phép:

```sh
python tools/build-web-release.py ../YangHomestay-php-web.zip
```

Công cụ chỉ lấy tệp Git đang quản lý, kiểm tra tính toàn vẹn ZIP và tạo
manifest SHA-256 ở bên cạnh ZIP. `release.json` bên trong gói ghi commit
nguồn, thời gian build và runtime `php-supabase`. Trường
`javaBackendDeployed: false` phân biệt rõ bản PHP với backend Java.
`config.supabase.local.php` không nằm trong gói.

Với website đang hoạt động:

1. Sao chép các tệp/thư mục web cần thay vào một thư mục con mới trong `private`.
   Mở chính thư mục đích và xác minh bản sao đã tồn tại ngoài `httpdocs`.
   Không nhập `../private/...` vào trường tên archive: Plesk có thể chỉ giữ basename.
2. Tải ZIP allowlist vào `private`. Nếu Plesk chỉ giải nén vào thư mục hiện tại,
   chuyển riêng ZIP web không chứa secrets sang `httpdocs`, giải nén có thay thế,
   rồi chuyển ZIP trở lại `private`. Không tạo archive toàn bộ website trong webroot.
   Giữ nguyên `backend/config.supabase.local.php` và dữ liệu upload hiện có.
3. Không chạy seed hoặc migration chỉ vì cập nhật gói giao diện.
4. Đối chiếu `/release.json` với commit dự kiến; so sánh hash các tệp web
   với manifest để xác nhận file đã được thay đúng.
5. Kiểm tra trang, API, ảnh và quyền truy cập theo danh sách bên dưới.
   Khi lỗi xuất hiện, khôi phục các tệp web từ bản sao trước triển khai.

`.htaccess` trong gói chặn mã nguồn Java/Git, SQL, công cụ, tài liệu và
archive kể cả khi các tệp này đã tồn tại từ một lần upload cũ.
CSS/JS nội bộ có phiên bản URL để trình duyệt lấy bản mới sau cập nhật.

## Bản giao diện 2.0

Gói có thêm `assets/css`, `assets/js`, `assets/fonts`, ảnh WebP và thông báo giấy
phép font/GSAP. Không cần Node hoặc bước build trên HelioHost: các tài sản phân
phối đã nằm trong source. Java source, JAR, SQL, test, node_modules và cấu hình
Supabase riêng tiếp tục bị loại khỏi ZIP.

Backend chỉ thêm bộ lọc khu vực tùy chọn cho YangMatch và sửa mã HTTP 419 trên
Apache. Bản nâng cấp giao diện trước đó không cần migration. Bản PHP safety update ngày 08/12/2026 cần áp dụng các migration còn thiếu 014–017 như hướng dẫn bên dưới; không chạy seed. Luôn xác minh
`/release.json` (`interfaceVersion`, `sourceCommit`) và hash các CSS/JS/fonts/ảnh
công khai sau khi deploy. Không gửi đơn đặt hoặc tạo tài khoản trên DB production
để kiểm thử; chỉ đọc danh sách, chi tiết, báo giá và kết quả YangMatch.

## Phạm vi bản PHP ngày 19/11/2026

Backend PHP bắt đầu từ nền `6af0d6a`, giữ các sửa runtime/HTTP tại `8fd3506`, rồi tích hợp các sửa transaction/retry/giá ngày 08/12/2026. Giao diện YangMatch và chi tiết căn
nhận các cải tiến tương thích PHP từ commit Java `291a301`:

- YangMatch kiểm tra capability trước khi hiện tìm kiếm theo ngày và số khách.
  API PHP tiếp tục nhận bốn câu trả lời `q1`–`q4` và hiển thị giá cơ bản.
- Gợi ý ngày trống ở chi tiết căn chỉ hiện nếu API trả mảng `suggestions`.
- Phần Java/Spring Boot, lễ tân Java và PostgreSQL của Java không nằm trong
  gói này. Upload PHP không triển khai hay tự đồng bộ backend Java.

Triển khai Java cần runtime Java riêng, kết nối PostgreSQL và quy trình
migration đã được kiểm tra. Không dùng nguyên bộ seed phát triển trên
database đang hoạt động.

Sao chép:

```text
backend/config.supabase.example.php
→ backend/config.supabase.local.php
```

Chỉ tạo tệp này khi cài mới; không ghi đè cấu hình đang hoạt động khi cập nhật.
Điền URL và khóa backend Supabase. Có thể dùng các biến môi trường
`SUPABASE_URL` và `SUPABASE_SECRET_KEY` theo cấu hình của backend.
Khóa này không được đưa vào JavaScript hoặc tệp có thể tải công khai.

## Database

Với database trống, chạy các tệp SQL trong database/supabase theo thứ tự số.
Tệp 002_seed.sql tạo dữ liệu phát triển và có thao tác đặt lại dữ liệu;
chỉ dùng ở database thử hoặc lần cài mới.

Với hệ thống đang sử dụng, sao lưu trước và chỉ áp dụng migration còn thiếu.
Ví dụ, database đã có migration 012 còn cần áp dụng các migration sau theo
thứ tự, sau khi kiểm tra và diễn tập trên bản restore riêng:

```text
database/supabase/013_final_consistency_hardening.sql
database/supabase/014_booking_concurrency_hardening.sql
database/supabase/015_booking_idempotency.sql
database/supabase/016_booking_stay_limit.sql
database/supabase/017_disable_shared_seed_accounts.sql
```

Migration 013 điều chỉnh ánh xạ ảnh, thông tin cảnh hồ và dữ liệu booking mẫu.
014 khóa quota ưu đãi giữa các căn; 015 thêm receipt và RPC retry riêng tư;
016 chặn kỳ ở mới vượt 90 đêm; 017 vô hiệu hóa đúng credential nội bộ seed
còn nguyên hash chia sẻ. Không đổi tên hoặc sửa nội dung migration đã chạy.
Không chạy lại 002 để lấy giao diện hay dữ liệu seed mới.

Trước 017, bảo đảm có tài khoản quản trị với mật khẩu riêng và một đường truy
cập database để phục hồi khi cần. Không đăng lại credential seed. Xem
[bootstrap quản trị](secure-admin-bootstrap.md).

## Cập nhật hosting đang chạy

1. Ghi lại commit đang chạy; sao lưu file ứng dụng và database vào nơi riêng
   ngoài document root. Thử restore database sang môi trường riêng và kiểm tra
   đăng nhập, số lượng booking, giá snapshot và quyền trước/sau migration.
2. Xác minh migration nào đã được áp dụng. Chỉ chạy phần còn thiếu trên bản
   restore, rồi kiểm tra transaction/retry/giá. Sau nghiệm thu và backup hợp lệ
   mới áp dụng cùng tập migration trên database đích trong cửa sổ cập nhật.
3. Cập nhật mã nguồn đã kiểm thử, giữ nguyên `backend/config.supabase.local.php`
   và biến môi trường riêng của hosting. Gói source không được chứa credential,
   `.env`, log, session hoặc database dump. Không upload SQL/ZIP backup vào nơi
   có thể tải công khai. Không ghi đè toàn bộ document root bằng thao tác xóa.
4. Kiểm thử ghi trên database restore/disposable bằng dữ liệu hư cấu. Trên database demo đang dùng, chỉ kiểm tra đọc trừ khi đã có phạm vi dữ liệu thử riêng;
   kiểm tra thêm request GET không thể tạo/hủy booking, quote 91 đêm bị từ chối,
   gallery bàn phím, retry cùng UUID và trạng thái booking hiện tại.
5. Chỉ ghi nhận đã triển khai khi đối chiếu được commit/manifest file trên host
   và smoke thật thành công. Nếu lỗi, phục hồi artifact tương thích trước đó;
   rollback mã không tự đảo schema hay khôi phục credential seed đã tắt.

HelioHost/Plesk phục vụ bản PHP. Service Render `yanghomestay-java-demo` dùng
nhánh Java riêng; redeploy service đó không cập nhật bản PHP hoặc chứng minh
các thay đổi PHP đã chạy. Cần quyền hosting và Supabase để nghiệm thu cả hai
phần của bản PHP. Giữ hai trạng thái deployment riêng trong báo cáo.

## Kiểm tra sau khi cập nhật

1. Mở /customer/, tìm phòng theo ngày và số khách.
2. Mở chi tiết căn; kiểm tra giá, sức chứa và thư viện ảnh.
3. Đăng ký, đăng nhập và đăng xuất.
4. Gửi một yêu cầu đặt chỗ trên dữ liệu thử; kiểm tra ngày không hợp lệ,
   số khách vượt sức chứa và khoảng ngày đã kín.
5. Thử tài khoản của từng vai trò ở /staff/, /manager/ và /admin/.
6. Kiểm tra menu, bảng và biểu mẫu ở màn hình điện thoại.

Nếu gặp lỗi cấu hình, kiểm tra tệp config, PHP cURL, kết nối HTTPS đến Supabase,
sau đó xem error log trên máy chủ. Khi thay JavaScript hoặc CSS, tải lại trang
bỏ qua cache trước khi kiểm tra.

Xem thêm [kiểm thử](testing.md) và [database](../database/supabase/README.md).
