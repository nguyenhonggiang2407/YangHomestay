# Bảo tồn giao diện YangHomestay — 08/12/2026

Nhánh này phục hồi giao diện split được chủ sở hữu chọn: nền cream, ảnh phòng
gốc bo tròn bên phải và tiêu đề “Một góc Hà Nội, rất riêng cho bạn”. Source
October và ZIP `YangHomestay-upgrade.zip` khớp ảnh HTTPS lịch sử ngày 03/11.
Không rollback backend hoặc thay ảnh. Commit nền nghiệp vụ là `5513555`.

`ORIGINAL_DESIGN_REFERENCE.json` phân biệt rõ snapshot split được chọn với
`bb327fa`, `f7d4871`, `8fd3506` và PR #7. Hai commit cũ đầu tiên đã có source
full-bleed; riêng screenshot được thêm ở `f7d4871` ghi lại giao diện split trên
host. Vì vậy không dùng nhãn commit screenshot làm bằng chứng source tái tạo.

`assets/css/original-customer.css` giữ nguyên stylesheet snapshot, xét theo LF.
Các hỗ trợ gallery, drawer, giá chuyến đi và phục hồi booking nằm riêng trong
`preserved-enhancements.css`; không ghi đè palette, typography hoặc hero gốc.
Ảnh hero không bị animation đổi crop. Font Lora/Be Vietnam Pro local và giấy
phép OFL được giữ lại. Thông báo portfolio/payment không còn được chèn vào UI;
trạng thái đặt phòng và thanh toán thật từ backend vẫn được giữ.

`ORIGINAL_ASSETS_MANIFEST.json` bảo vệ 106 JPEG gốc và 47 WebP dẫn xuất riêng.
Mọi tệp gốc khớp lịch sử Git và snapshot October, 153 ảnh đều decode được.
95 ảnh có attribution kế thừa, 11 ảnh chưa rõ nguồn; chưa có đủ bằng chứng
clearance cho cả 106 ảnh. Không chỉnh sửa/xóa ảnh, không thêm ảnh AI/SVG thay
thế và không coi attribution là cấp phép. Xuất bản mới vẫn bị giữ lại.

Kiểm tra byte/hash, đường dẫn, định dạng và binding ảnh theo từng dòng seed
được chạy bằng `tools/check-original-assets.cjs`. Kiểm tra thiết kế ghim CSS,
17 token màu, font/OFL, hero/copy và import của 15 trang. Tổng 35 unit/mutation
tests gồm cả 15 kiểm tra booking/UI đã có. `--publication` cố ý không đạt khi
quyền ảnh chưa được giải quyết. CI chỉ upload JSON/log, không upload ảnh/video,
trace hoặc HTML report.

Kiểm chứng riêng tư trên PHP 8.4/PostgREST 16.7/PostgreSQL 17 dùng một lần:

- 28/28 trang khách ở 1920/1440/768/390: dữ liệu thật từ fixture đã tải, ảnh
  thuộc registry đã load, font/màu gốc và không tràn ngang.
- 16/16 trạng thái quản trị ở bốn kích thước: đăng nhập thật, dashboard, booking,
  lịch và danh sách căn; không ghi nghiệp vụ. Sửa wrap KPI 390px, giữ màu/bố cục.
- 11 nhóm HTTP giữ CSRF/session, GET guard, giá server, ownership, retry,
  giới hạn 90 đêm và khóa credential seed.
- Browser PHP 1440/390/360: ngày khách → login → quote mới → bấm đặt riêng;
  mất phản hồi sau commit, reload/419 dùng cùng UUID/receipt và trạng thái hủy.
- 7 nhóm browser trên Chromium/Firefox/WebKit và ma trận sáu kích thước đạt
  khi chạy trên PHP. Java CI vẫn bắt buộc capability tìm theo chuyến đi; PHP
  giữ flow preference hiện có khi không quảng bá capability này.

Ảnh/video và JSON gốc được giữ trong outputs riêng tư của chat. Baseline 2.0
cục bộ có 27/28 ca đạt, một ảnh story mobile bị lazy-load/zero-height; thất bại
được giữ lại. Trên host, root đã quan sát featured list/review lỗi ở 1920 rồi
GET units thành công sau đó (~3,5 giây); đây không phải kết luận host luôn đạt.

Backend, SQL 001–017, transport PHP, guest-date/UUID store và Java source giữ
nguyên `5513555`. Không đọc credential cloud, không upload hosting hoặc ghi
database production. Công khai giao diện/tài nguyên chỉ sau khi chủ sở hữu
duyệt before/after và hoàn tất điều kiện quyền sử dụng, backup/staging/auth.
