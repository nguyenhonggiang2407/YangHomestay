# YangHomestay 2.0 — phạm vi nâng cấp

## Baseline và giới hạn thay đổi

Baseline tích hợp `b4dc7c1` giữ lịch sử các PR Java, container demo và bản PHP
tương thích. Baseline nằm trong Draft PR #6; nhánh animation không tự merge vào
`main`. Không đổi database schema, seed production, thuật toán tính giá hoặc
RPC `create_booking_atomic`. PHP/HTML/CSS/JS và Supabase được giữ lại; Java hiện
có là runtime song song cho môi trường thử PostgreSQL cô lập.

## Những vấn đề đã xử lý

| Vấn đề | Thay đổi |
| --- | --- |
| Giao diện nhiều lớp CSS và kiểu trình bày khác nhau | Thêm token và lớp enhancement dùng chung, giữ stylesheet nghiệp vụ |
| Hero ảnh lớn, font phụ thuộc dịch vụ ngoài | Responsive WebP, font self-host, giữ ảnh gốc và giấy phép |
| Kết quả tìm kiếm cũ có thể đè kết quả mới | Sequence guard bỏ response lỗi thời |
| Bộ lọc dài trên mobile | Drawer native dialog, giữ cùng input và API |
| Gallery chỉ đổi thumbnail | Fullscreen viewer, arrow keys, swipe, zoom, Escape |
| YangMatch tự nhảy bước và thiếu chọn khu vực | Năm bước lựa chọn có nút tiếp tục; bước sáu hiển thị kết quả |
| Chọn khu vực nhưng ranking có thể chọn vùng khác | Lọc district trên server trước ranking/limit ở cả PHP và Java |
| Double-click trong lúc chờ check-auth có thể gửi nhiều lần | Guard gửi booking ngay trước async auth, giữ kiểm tra server |
| Animation có thể làm nội dung phụ thuộc JS | Nội dung tĩnh mặc định, reduced-motion và thiếu-library fallback |

Admin/Manager/Staff được điều chỉnh palette, focus, table, form và toast qua CSS
dùng chung, không thay Session/RBAC hoặc thêm thống kê không có dữ liệu.
Header mobile có Escape, aria-expanded/controls và đưa focus vào liên kết khi mở.

## Cấu trúc và kiểm chứng

- [Design system](DESIGN_SYSTEM.md)
- [Animation system](ANIMATION_SYSTEM.md)
- [Kiểm thử và giới hạn](TEST_REPORT.md)
- [Lighthouse thực đo](PERFORMANCE_REPORT.md)
- [Triển khai PHP an toàn](deployment.md)
- [Runtime Java demo tách biệt](java-demo-deployment.md)

Các báo cáo tách rõ Java/PostgreSQL thử cục bộ, Apache/PHP không có cấu hình
Supabase thử và hậu kiểm chỉ đọc trên host. Không suy ra đã kiểm thử đăng nhập
hoặc đặt phòng PHP đầy đủ khi thiếu Supabase thử riêng. Không đưa secrets, log
nhạy cảm hoặc dữ liệu production vào repository.

## Giới hạn sản phẩm

YangMatch là bộ lọc/điểm sở thích, không phải AI. Dữ liệu/ảnh của demo không đại
diện cho hoạt động cho thuê thật. Không có cổng thanh toán hoặc thanh toán thành
công giả lập. Lễ tân Java trên demo công khai vẫn tắt. Không có bộ nhớ production
bền vững được tạo thêm trong đợt giao diện này.

## File quan trọng và bằng chứng bàn giao

| Phần | File / bằng chứng |
| --- | --- |
| Design token, typography, responsive | `assets/css/tokens.css`, `fonts.css`, `immersive.css`, `motion.css` |
| Animation và cleanup | `assets/js/animations/core.js`, `hero.js`, `scroll-reveal.js` |
| Dialog và thao tác | `assets/js/components/filter-drawer.js`, `gallery.js` |
| Nội dung và ảnh | `customer/index.html`, `customer/js/ui.js`, `assets/js/image-variants.js` |
| Booking và receipt xác minh | `customer/unit-detail.html`, `customer/booking-success.html` |
| District thực thi ở server | `backend/services/YangMatchService.php`, Java `YangMatchService.java` |
| Kiểm thử | `backend/tests/`, `java-backend/src/test/`, `tests/browser/`, [báo cáo](TEST_REPORT.md) |
| Hiệu năng | [Số đo trước/sau và điểm chưa đạt](PERFORMANCE_REPORT.md) |
| Desktop/mobile | [Ảnh thật](screenshots/README.md), [video công khai cục bộ](screenshots/immersive/after/public-ui-demo.webm) |
| Đóng gói | `tools/build-web-release.py`, manifest SHA-256 cạnh ZIP |

Video ghi homepage, tìm căn, gallery, YangMatch, menu và drawer mobile. Không
có dashboard đã đăng nhập hoặc luồng đặt phòng trong video; luồng booking được
kiểm chứng bằng test browser riêng. Không suy ra video là bản đã deploy.

## Đánh giá theo rubric yêu cầu

Đây là tự đánh giá để xác định phần còn thiếu, không phải chứng nhận chất lượng.
Mục tiêu 90/100 chưa được xác nhận.

| Hạng mục | Điểm | Căn cứ / phần còn thiếu |
| --- | --- | --- |
| UI và visual | 17/20 | Token thống nhất, ảnh thật, năm trang chụp; chưa có nghiệm thu thị giác từ chủ dự án |
| Animation | 16/20 | Desktop GSAP, mobile CSS, reduced motion và lỗi thư viện; chưa kiểm trên thiết bị vật lý |
| UX và responsive | 14/15 | 24 trường hợp layout, dialog/focus ở ba engine |
| Nghiệp vụ | 13/15 | 16 test Java/PostgreSQL, browser booking thật, 57 assertion PHP; thiếu PHP/Supabase end-to-end riêng |
| Kiến trúc | 9/10 | Module riêng, cleanup, shared CSS; còn stylesheet nghiệp vụ cũ để giữ tương thích |
| Hiệu năng | 6/10 | Performance 79–97, mục tiêu 90 chưa đạt ở mọi trang; xem số đo CLS trong báo cáo |
| Bảo mật và kiểm thử | 4/5 | CSRF/ownership/RBAC/source guard; không thay thế kiểm toán bảo mật đầy đủ |
| GitHub và portfolio | 4/5 | Tài liệu, ảnh/video và nhánh review; triển khai/pin còn giới hạn |
| Tổng tự đánh giá | **83/100** | Tiếp tục review; không ghi là đã nghiệm thu 90/100 |

## Trạng thái triển khai và phần còn lại

Ngày 02/12, công cụ UI dừng vì không xác minh chắc chắn URL hiện tại của Chrome
trên Windows. Chưa thao tác sao lưu/giải nén trên HelioHost trong đợt này. Demo
`https://yanghomestay.helioho.st/` chưa được xác nhận chạy giao diện 2.0; bản
Java trên Render vẫn ở nhánh phát hành riêng. Không sửa database production.

Kết nối GitHub hiện không có thao tác bio/pinned. Việc đổi thứ tự ghim native
YangHomestay → RunwayStudio cần UI GitHub; chưa thực hiện khi công cụ UI dừng.
README profile đang ở Draft PR riêng, không tự merge.

Ưu tiên tiếp theo có giới hạn: khôi phục thao tác hosting và deploy allowlist
theo [quy trình](deployment.md); hậu kiểm chỉ đọc và đối chiếu commit/hash; đo
hiệu năng trên staging ổn định; bổ sung Supabase thử riêng cho PHP. Không cần
đổi schema, thay framework hoặc thêm animation nặng để hoàn tất đợt này.
