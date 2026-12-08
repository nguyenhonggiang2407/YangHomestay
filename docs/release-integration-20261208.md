# Tích hợp PHP an toàn với giao diện 2.0 — 08/12/2026

Bản tích hợp bắt đầu đúng source public `8fd35066813f13115d12c719a522e5562b0f01ac`
và merge lịch sử ứng viên PHP `0ac986d1714ac05337f79da7769afdee93c959ce`.
Giữ thiết kế immersive, hero, font đã cấp phép, ảnh responsive WebP và cơ chế
tái sử dụng kết nối HTTP của bản public. Trang chủ, tìm kiếm và YangMatch chỉ
đổi phiên bản URL các tài sản đã sửa để vượt cache bảy ngày.

## Nội dung đã tích hợp

- Migration 014–017, kiểm tra stay tối đa 90 đêm, thứ tự rate rule PHP/SQL,
  method guard cho API, writable-test guard và helper hash mật khẩu chạy offline.
- Receipt customer/UUID và request draft được đưa vào màn hình chi tiết đang có.
  Retry vẫn dùng cùng UUID sau lỗi mạng, reload và cả lỗi CSRF 419; một lần retry
  bị từ chối không chứng minh lần trước chưa commit. Mã ưu đãi giữ nguyên chữ
  hoa/thường để khớp báo giá và quy tắc SQL hiện có.
- Trang biên nhận lấy trạng thái hiện tại từ backend, bao gồm đơn đã hủy.
  Gallery hiện có được bổ sung Home/End, vùng ảnh nhận focus để cuộn khi zoom,
  nhãn bật/tắt zoom và ảnh fallback. Escape và trả focus vẫn dùng dialog hiện có.
- Escape xử lý cả dấu nháy trong thuộc tính HTML. Giữ skip link và các landmark
  đã có của giao diện public.
- Giữ nguyên `SupabaseClient.php`, `ApiResponse.php` và `YangMatchService.php`
  của bản public. Java source, workflow Docker demo và migration 001–013 không đổi.
  Không thêm runtime dependency hoặc bộ asset/font/hero cũ của ứng viên.

## Kiểm thử đúng source tích hợp

| Kiểm tra | Kết quả |
| --- | --- |
| PHP syntax | Toàn bộ PHP được Git quản lý đạt |
| PHP thuần | Giá 36, ngày 21, RBAC 14, district 4, writable guard 13, dispatch/UUID 479, helper mật khẩu 16 đều đạt |
| HTTP transport | GET → POST → GET giữ riêng status/header/body và tái sử dụng đúng một TCP connection |
| JavaScript | 32 script đạt syntax; 11 kiểm tra draft, mã ưu đãi, escape và 90/91 đêm đạt |
| Assets | Hash, định dạng WOFF2/WebP, OFL và font local của giao diện public đạt |
| PostgreSQL | 13 nhóm concurrency, quota, receipt, RLS/quyền, rollback, limit và parity đạt; mọi migration 001–017 trên DB dùng một lần |
| PHP/PostgREST HTTP | 11 nhóm session/CSRF, method, giá, quyền sở hữu, retry, 90 đêm và seed account đạt |
| PHP browser | Chromium 1440/390/360 px đạt gallery bàn phím/focus, mất phản hồi sau commit, reload, 419, retry cùng key/booking và trạng thái đơn đã hủy |
| Java | 16 kiểm tra booking đạt, không fail/error/skip; mọi migration 001–017 được áp dụng trên embedded PostgreSQL 17.11 |
| Secret scan | Gitleaks 8.30.1 working-tree scan, rule mặc định và allowlist UUID đã review: không có finding |

Native fixture dùng PHP 8.4.28, PostgreSQL 17.12 và PostgREST 16.7 qua TLS
loopback; không đọc cấu hình cloud. Bộ PostgreSQL chạy qua adapter Windows với
tên database ngẫu nhiên thay duy nhất tên fixture CI cố định trong bộ nhớ,
giữ nguyên source guard trong repository và toàn bộ assertion. Không thay đổi
database CI cục bộ đã tồn tại. Browser cố ý làm mất phản hồi sau khi database
đã commit rồi kiểm tra cùng receipt qua các lần reload; đây là kiểm tra luồng
thật, không phải đếm unit test thành end-to-end.

CI giữ toàn bộ Java booking, browser ba engine/sáu kích thước, syntax walker,
transport và archive của interface 2.0; thêm các job PostgreSQL, PHP/PostgREST và
secret scan. Assertion nhãn zoom được cập nhật thành “Thu gọn” sau khi bật zoom,
vẫn kiểm tra `aria-pressed=true`.

Không gán các số đo Lighthouse/axe của ứng viên cũ cho bản tích hợp này. Bằng
chứng receipt mới là backend PHP; Java vẫn là lựa chọn triển khai độc lập.
Các bài cục bộ không chứng minh Apache, managed Supabase gateway/Auth/Storage
hoặc việc source này đã được đưa lên host.

## Bàn giao triển khai

Tạo ZIP bằng `tools/build-web-release.py` từ checkout sạch đã commit. Manifest
ghi commit nguồn, hai commit xuất phát, runtime PHP và migration head yêu cầu;
`javaBackendDeployed=false`. ZIP không chứa cấu hình local, credential, SQL,
test, Java, log hoặc database dump. Giữ cấu hình host và dữ liệu hiện tại.

Chỉ áp dụng migration còn thiếu 014 → 015 → 016 → 017 sau backup/restore rehearsal
và kiểm tra quyền quản trị có mật khẩu riêng. Không chạy lại seed. Kiểm tra đọc
trên demo đang dùng và đối chiếu hash/commit sau upload; kiểm tra ghi dùng DB
disposable hoặc phạm vi dữ liệu thử đã được cho phép. Rollback code không đảo
schema hay bật lại credential seed. Tác vụ tích hợp này chưa upload hoặc sửa DB cloud.

## Rà soát cuối trước commit merge

Đã đối chiếu artifact browser tích hợp (1440/390/360 px), log Java 16/16 và
fixture native với source booking/gallery hiện tại. JSON evidence ghi hash
source và artifact để phân biệt bằng chứng này với ứng viên cũ. Chạy lại 11
kiểm tra JavaScript: đều đạt. CI được bật riêng cho nhánh release này để toàn
bộ kiểm tra chạy lại trên commit merge; kết quả remote cần đối chiếu sau push.
