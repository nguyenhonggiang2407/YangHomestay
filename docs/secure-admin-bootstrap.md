# Tài khoản quản trị an toàn sau migration 017

Seed 002 từng tạo ba tài khoản nội bộ active với mật khẩu chia sẻ trong source.
Không dùng các credential đó cho demo công khai. Migration 017 chỉ chuyển sang
`inactive` khi **ID, username, email và hash** đều còn khớp chính xác bản seed.
Nó không đổi password, không xóa tài khoản, không đổi booking và không tác động
tài khoản đã đổi hash hoặc định danh riêng. Chạy lại migration không đổi các
hàng đã xử lý. Migration cũ 002 và lịch sử Git được giữ nguyên.

Đây là xử lý các seed đã biết, không phải phát hiện mọi mật khẩu yếu/chia sẻ.
Tài khoản khách seed vẫn là dữ liệu demo. Database production chưa được truy cập
hay thay đổi trong đợt phát triển này.

## Thiết lập người quản trị đầu tiên

Thực hiện trên bản staging dùng thử trước. Người có quyền database xác minh
danh sách tài khoản và có bản sao lưu, rồi áp dụng các migration còn thiếu theo
thứ tự; không chạy lại seed. Nếu chưa có tài khoản riêng đã đổi mật khẩu, các
tài khoản seed sẽ bị khóa theo thiết kế và cần bootstrap qua console database
đáng tin cậy của chủ sở hữu.

Tạo mật khẩu riêng bằng password manager, tối thiểu 16 byte UTF-8. Helper
`backend/tools/hash-admin-password.php` chạy offline, chỉ nhận stdin, không đọc
cấu hình/database. Nó từ chối tham số command line, ký tự điều khiển và mật khẩu
trên 72 byte để tránh truncation của bcrypt; chỉ xuất hash bcrypt cost 12.
Không lưu plaintext vào SQL, file cấu hình, README, shell history hoặc Git.

PowerShell 7 với pipeline UTF-8, từ thư mục repository:

```powershell
$adminSecret = Read-Host 'Mật khẩu quản trị riêng' -AsSecureString
$adminPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminSecret)
try {
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPtr) | php backend/tools/hash-admin-password.php
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPtr)
    Remove-Variable adminSecret,adminPtr -ErrorAction SilentlyContinue
}
```

Bash trên Linux/macOS:

```bash
IFS= read -r -s -p 'Mật khẩu quản trị riêng: ' admin_password
printf '\n' >&2
printf '%s' "$admin_password" | php backend/tools/hash-admin-password.php
unset admin_password
```

Chỉ nhập hash vào console database riêng của chủ sở hữu. Ví dụ dưới đây dùng
placeholder có chủ đích: thay username/email/tên/hash bằng thông tin quản trị
được phép, không dùng nguyên văn. Tạo tài khoản riêng để phân biệt với seed:

```sql
BEGIN;
INSERT INTO public.admins(username,email,password_hash,full_name,role,status)
VALUES ('<owner-username>', '<owner-email>', '<bcrypt-from-offline-helper>',
        '<owner-name>', 'super_admin', 'active')
RETURNING id, username, role, status;
COMMIT;
```

Nếu cần khôi phục tài khoản seed thay vì tạo mới, đổi hash thành mật khẩu riêng
và chỉ bật lại đúng hàng ID/username/email đã kiểm tra; không chỉ đổi `status`
về active với hash cũ. Giữ tài khoản seed khác inactive. Hạn chế truy cập console
và log chứa hash; không gửi hash/mật khẩu vào issue, PR hay chat công khai.

Kiểm tra đăng nhập bằng tài khoản riêng, quyền từng portal, rồi khóa tài khoản
thử và xác minh Session cũ bị thu hồi ở request tiếp theo. `AdminAuthService`
đã đọc trạng thái từ database cho các request được bảo vệ, không chỉ tin cookie.

## Kiểm chứng và rollback

- PostgreSQL integration áp dụng đầy đủ seed+migration, xác nhận cả ba tài khoản
  seed gốc inactive; chạy lại 017 sau khi đổi hash/định danh để chứng minh các hàng
  đã tùy chỉnh không bị đổi.
- PHP/PostgREST smoke dùng fixture riêng: shared admin/staff bị từ chối, manager
  đã đổi hash và owner riêng vẫn đăng nhập được; quyền portal admin bị kiểm tra,
  Session của owner mất quyền sau khi database khóa owner.
- API nội bộ kiểm tra method trước RBAC/body/CSRF: action ghi chỉ nhận POST;
  GET/HEAD có body JSON bị 405. POST đúng method vẫn cần CSRF hợp lệ.
- Helper hash có kiểm tra 16/72 byte, ký tự điều khiển, UTF-8 và việc từ chối
  password qua tham số. Kiểm thử không đưa credential thật vào database.

Rollback source không được tự bật lại seed dùng mật khẩu chia sẻ. Giữ trạng
thái inactive; tài khoản riêng/đã đổi hash dùng để quản trị. Cần điều tra danh
tính bị match trước khi sửa trạng thái ở môi trường thật. Các test legacy
`live-test.php` vẫn cần fixture ngày/ưu đãi mới; không dùng nó làm bằng chứng
toàn bộ nghiệp vụ đã đạt chỉ vì migration và bài smoke này đạt.
