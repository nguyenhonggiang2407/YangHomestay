# YangHomestay 2.0 — hệ thống thiết kế

Nhánh triển khai: `feature/immersive-web-animation`. Giao diện dùng chung cho
PHP/Supabase và backend Java đang được review, không chuyển sang React/Next.js.

## Màu và typography

| Vai trò | Giá trị |
| --- | --- |
| Màu chính, điều hướng, CTA | Forest Green `#183C32` |
| Nền | Warm Cream `#F6F3EB` |
| Nội dung | Deep Charcoal `#171C19` |
| Điểm nhấn | Muted Gold `#B69B68` |
| Bề mặt phụ | Soft Beige `#DED5C5` |
| Form và panel | White `#FFFFFF` |

Token nằm trong `assets/css/tokens.css`. Các alias CSS cũ được giữ lại để các
màn hình nghiệp vụ tiếp tục dùng cùng palette. Gold dùng trên nền tối hoặc làm
nền nút với chữ tối; nội dung phụ dùng màu tối hơn để bảo đảm khả năng đọc.

Lora dành cho tiêu đề; Be Vietnam Pro dành cho nội dung. Font WOFF2 được self-host
với subset Latin và tiếng Việt, `font-display: swap`, kèm giấy phép OFL. Không
phụ thuộc Google Fonts khi người dùng mở trang. Cỡ tiêu đề dùng `clamp()`;
form giữ label, trạng thái lỗi và focus indicator rõ ràng.

## Thành phần

- Hero ảnh thật từ bộ ảnh stock đã có nguồn, không dùng video nền hoặc preloader.
- Editorial grid với ảnh lệch nhịp ở desktop; grid bình thường trên mobile.
- Tìm kiếm vẫn là form GET với district, ngày ở và số khách.
- Card luôn hiển thị giá từ API; không tạo review, số lượt đặt hoặc số người dùng.
- Drawer bộ lọc và gallery dùng native `dialog`, có Escape và phục hồi focus.
- Màn hình tài khoản và portal dùng viền mảnh, nền rõ, chuyển động ngắn.
- Ảnh phòng là dữ liệu minh họa của demo, không chứng minh có phòng đang kinh doanh.

Các mốc kiểm tra: 360, 390, 768, 1024, 1440 và 1920 px. Kết quả thực đo và các
ngoại lệ ở [TEST_REPORT](TEST_REPORT.md); mục tiêu WCAG không thay thế kiểm toán
accessibility đầy đủ.

## Tài sản và nguồn

Ảnh gốc giữ nguyên theo [nguồn ảnh](image-sources.md). Các biến thể WebP trong
`assets/images/optimized/` được tạo từ chính các ảnh đó, không tải ảnh không rõ
quyền. `assets/js/image-variants.js` ánh xạ ảnh gốc với `srcset` của từng biến thể.
Ảnh hero được khai báo ngay trong HTML; các ảnh ngoài viewport dùng lazy loading.

Tham khảo nguyên lý editorial, nhịp khoảng trắng và reveal từ GSAP Showcase và
Olivier Larose. Không sao chép bố cục hoặc tài sản của các website tham khảo.
