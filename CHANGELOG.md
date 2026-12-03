# Lịch sử thay đổi

## 2026-12-03 — kết nối HTTP cho PHP hosting

- Tái sử dụng cURL handle trong một request PHP để giữ DNS/TLS/HTTP connection;
  reset toàn bộ option trước mỗi lần gọi, giữ SSL verification và timeout.
- Bỏ `curl_close` mỗi lần gọi, tương thích PHP 8.5; không đổi query, quyền hoặc dữ liệu.
- Thêm kiểm thử HTTP/1.1 loopback cho GET → POST → GET, request/response isolation
  và xác minh cả ba lần gọi dùng đúng một TCP connection.
- Gói ZIP dùng mốc build thay vì timestamp mặc định 1980 cho tệp triển khai.

## 2026-12-02 — YangHomestay 2.0 (nhánh review)

- Thêm design token Forest Green/Warm Cream, font Việt self-host và responsive WebP.
- Thêm GSAP hero/section motion, cleanup, reduced-motion và missing-library fallback.
- Nâng cấp mobile navigation, drawer bộ lọc, gallery fullscreen/keyboard/swipe.
- YangMatch có chọn khu vực, bước rõ ràng và bộ lọc district tùy chọn trước ranking.
- Chống gửi booking lặp trong lúc chờ xác thực; kết quả đặt chỉ hiện sau khi API xác minh.
- Đồng bộ kiểu trình bày tài khoản và portal, giữ nguyên kiểm tra quyền backend.
- Sửa HTTP 419 trên Apache/PHP; mở public allowlist chỉ cho tài sản frontend mới.
- Thêm preview PostgreSQL thử riêng, browser regression và báo cáo Lighthouse thực đo.
- Tải animation desktop khi rảnh; mobile dùng CSS. Nén tài nguyên văn bản và
  giữ chỗ gallery/thông báo demo để giảm dịch chuyển bố cục.
- Giữ nguyên schema, pricing RPC, snapshot giá, nguồn ảnh và cấu hình host riêng.

## 2026-10-30

- Sắp xếp hướng dẫn triển khai, kiểm thử và nguồn ảnh vào thư mục docs.
- Viết lại README và đổi tên các tài liệu bàn giao cũ.
- Chuẩn hóa bảng gán ảnh và chú thích giao diện.

## Các thay đổi nghiệp vụ đã có

- Tách Property và Unit để quản lý nhiều cơ sở, nhiều căn.
- Thêm YangMatch với bộ lọc và điểm phù hợp theo nhu cầu.
- Kiểm tra sức chứa, lịch trống và giá trước khi tạo yêu cầu đặt chỗ.
- Tạo booking qua RPC có kiểm soát xung đột ngày.
- Phân quyền customer, staff, manager và super_admin ở backend.
- Chuẩn hóa ảnh, tiện nghi và dữ liệu căn qua các migration trong database/supabase.

Tên và nội dung migration đã có được giữ nguyên để bảo toàn lịch sử database.
