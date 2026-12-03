# YangHomestay 2.0 — kiểm thử

Ngày kiểm tra cuối: 02/12/2026. Baseline tích hợp: `b4dc7c1`.

## Môi trường và dữ liệu

Windows, JDK 17, PostgreSQL 17.11 cô lập do Zonky khởi tạo, Node.js 24.19.0,
Playwright 1.64.1; Apache/PHP từ XAMPP. Launcher Java chỉ bind `127.0.0.1`;
database mới chạy migrations và seed của repository. Tài khoản/đơn tạo trong
test là dữ liệu thử. Các script browser từ chối hostname ngoài localhost.

Không sao chép cấu hình Supabase production, tạo tài khoản hay đặt phòng trên
HelioHost. Ảnh stock và đánh giá trong seed không đại diện giao dịch thực tế.

## Kiểm tra tự động

| Phạm vi | Kết quả / bằng chứng |
| --- | --- |
| PHP: giá từng đêm, rule, ưu đãi | 23 assertion đạt |
| PHP: ngày, overlap và trạng thái chặn lịch | 16 assertion đạt |
| PHP: phân quyền nội bộ | 14 assertion đạt |
| PHP: district không hợp lệ | 4 assertion đạt trước truy cập database |
| PHP HTTP transport | GET → POST → GET đúng method/path/body/header; count/header không rò sang response sau; cả ba dùng một TCP connection |
| Java/Spring Boot + PostgreSQL | 16 test đạt, không lỗi hoặc bỏ qua |
| JavaScript ngoài và inline trong HTML | 31 script hợp lệ bằng `tools/check-browser-syntax.mjs` |
| Cú pháp PHP | 49 file hợp lệ bằng `php -l` |
| Apache/PHP, CSRF, bảo vệ nguồn | 21 kiểm tra đạt; [JSON](test-results/php-apache-guards.json) |
| Luồng browser và ma trận responsive | 7/7 nhóm đạt; 24 trường hợp layout; [JSON](test-results/browser-regression.json) |

Browser regression gồm bảy nhóm kiểm tra:

1. Đăng ký/đăng nhập thật, yêu thích, quote, gửi đúng một request booking khi
   double-click, xác minh receipt, lịch sử và hủy đơn trên database cục bộ.
2. Chromium: menu mobile, Escape/focus, drawer, empty/reset, gallery, zoom,
   bàn phím và YangMatch lọc đúng Tây Hồ.
3. Cùng các thao tác trên Firefox.
4. Cùng các thao tác trên WebKit. Cả ba engine dùng reduced motion.
5. Receipt thiếu ID hoặc không có quyền không hiện thông báo thành công.
6. Ngắt transport tìm kiếm rồi retry; chặn tải GSAP vẫn xem nội dung và điều hướng.
   Chỉ tiêm lỗi transport, không thay response thành công bằng fixture.
7. Bốn trang công khai × sáu chiều rộng 360, 390, 768, 1024, 1440, 1920;
   kiểm tra HTTP, lỗi JS/tài nguyên và tràn ngang.

Test Java bao gồm giá, xác thực/CSRF, quyền sở hữu, overlap/ghi đồng thời và
district lọc trước top 3; district rỗng giữ tương thích và dữ liệu sai bị từ chối.
Xem trực tiếp `BookingFlowTest.java` để xác định từng assertion.

## Cách chạy lại

Kiểm tra transport không truy cập Supabase thật và không nạp cấu hình riêng:

```sh
python backend/tests/run-supabase-transport.py
```

```powershell
./tools/start-local-preview.ps1
```

```sh
cd tests/browser
npm ci
npx playwright install chromium firefox webkit
npm test
npm run capture -- after
npm run perf -- after
```

Apache thử không có Supabase: chạy `tools/start-php-preview.ps1`, sau đó
`npm run test:php`. Có thể đổi port bằng `QA_BASE_URL` / `QA_PHP_URL`, nhưng vẫn
phải là loopback. Java integration: `mvn -B -ntp -f java-backend/pom.xml verify`.
CI bổ sung browser regression trên Ubuntu; xem run theo đúng SHA của PR.
Khi engine thất bại, harness lưu ảnh và trạng thái DOM/viewport để CI đính kèm
artifact; không dùng force-click hoặc tắt kiểm tra độ ổn định để vượt lỗi.

Lượt CI đầu ở `8c27a28` có timeout khi WebKit/Linux bấm menu, trong khi cùng
luồng chạy được cục bộ. Đã thêm chờ font/network, sửa nét icon bị flex co lại và
bổ sung diagnostics; kết quả CI cuối xem [Draft PR #7](https://github.com/nguyenhonggiang2407/YangHomestay/pull/7).
Artifact CI cho thấy nút hiển thị, font đã tải và không có lỗi tài nguyên. Triệu
chứng khớp [regression WebKit 1.64.x trên Linux ít CPU](https://github.com/microsoft/playwright/issues/43426)
khi có backdrop-filter. Theme 2.0 bỏ blur kế thừa trên header, badge, icon và nút
hero; giữ kiểm tra click bình thường, không force-click hoặc bỏ qua WebKit.

## Giới hạn kiểm chứng

- Java và PHP cùng giao diện/API contract, nhưng không suy ra luồng PHP có
  đăng nhập đã qua end-to-end từ kết quả Java. Chưa có Supabase thử riêng để
  chạy lại toàn bộ luồng PHP/RPC production. Không chạy script ghi trên host.
- Apache không có credentials cố ý trả 503 ở portal guard và các API cần DB;
  kiểm tra này xác minh fail-closed, không xác minh portal đã đăng nhập.
- Playwright WebKit không thay thế kiểm tra thiết bị iPhone/Safari vật lý.
  Swipe/fullscreen là tính năng có fallback; không coi kiểm tra bàn phím là
  bằng chứng đã kiểm chứng mọi cử chỉ trên mọi thiết bị.
- Lighthouse là một lượt đo lab cho mỗi trang, không phải INP/CWV thực địa.
  [Số đo và giới hạn](PERFORMANCE_REPORT.md).
- Chưa triển khai giao diện 2.0 lên HelioHost: công cụ UI dừng do không xác định
  chắc chắn URL Chrome trên Windows. Không tuyên bố host đang chạy commit này.

## Ảnh chụp

[Trước](screenshots/immersive/before/observations.json) và
[sau](screenshots/immersive/after/observations.json) ghi nguồn, viewport, thời điểm
và lỗi quan sát. Ảnh sau lấy từ ứng dụng chạy trên database cục bộ; không phải
mockup. [Trang chủ desktop](screenshots/immersive/after/home-desktop.png) ·
[mobile](screenshots/immersive/after/home-mobile.png).
