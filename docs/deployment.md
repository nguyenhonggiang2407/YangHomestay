# Triển khai YangHomestay

## Yêu cầu

- Apache với mod_rewrite và quyền đọc .htaccess.
- PHP 8 trở lên, cURL, Session và kết nối HTTPS ra Supabase.
- Database Supabase PostgreSQL đã chạy schema và các migration cần thiết.

## Đặt mã nguồn

Đặt nội dung repository trong document root của domain, thường là httpdocs.
Các thư mục customer, admin, manager, staff, backend và assets phải cùng cấp với index.php.

Sao chép:

```text
backend/config.supabase.example.php
→ backend/config.supabase.local.php
```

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
4. Sau khi cập nhật, thử luồng khách với dữ liệu hư cấu theo danh sách dưới;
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
