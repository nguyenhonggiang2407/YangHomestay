# YangHomestay

Website tìm và đặt homestay tại Hà Nội, xây dựng bằng PHP, JavaScript thuần
và Supabase PostgreSQL. Nhánh bảo tồn giao diện giữ ảnh, màu sắc, typography và
bố cục split được chủ sở hữu chọn, cùng các cải tiến đặt phòng và bảo mật.

[Mở bản demo](https://yanghomestay.helioho.st/) ·
[Kiến trúc và đặt phòng](docs/architecture.md) ·
[Cài đặt](#cài-đặt) · [Kết quả kiểm tra](docs/verification.md)

Nhánh `fix/preserve-original-design-20261208` dựa trên bản tích hợp `5513555`.
[Nguồn và kiểm chứng bảo tồn](docs/original-design-preservation-20261208.md).
Website công khai chưa được thay đổi bởi nhánh này. Tài liệu 2.0 trước đó:
[Design system](docs/DESIGN_SYSTEM.md) ·
[Animation system](docs/ANIMATION_SYSTEM.md) · [Kiểm thử 2.0](docs/TEST_REPORT.md) ·
[Lighthouse thực đo](docs/PERFORMANCE_REPORT.md) · [Phạm vi nâng cấp](docs/UPGRADE_REPORT.md).

Bản Spring Boot dùng lại giao diện khách cho luồng tìm căn, báo giá, đặt phòng và xem đơn. YangMatch gợi ý căn theo chuyến đi, còn lễ tân có lịch vận hành riêng để theo dõi và cập nhật đơn.
Demo HelioHost ở trên chạy bản PHP. [Chạy bản Java với PostgreSQL](java-backend/README.md).
[Demo Java riêng](https://yanghomestay-java-demo.onrender.com/customer/) dùng nhánh
phát hành riêng và dữ liệu tạm đặt lại khi khởi động; không dùng database của
HelioHost. Không suy ra hai host có cùng commit giao diện.

Screenshot và video mới giữ riêng để chủ sở hữu duyệt. Không công khai thêm
ảnh khi quyền sử dụng chưa được xác minh. Manifest bảo tồn ghi nguồn và trạng
thái quyền của từng tệp; không coi attribution là xác nhận giấy phép.

## Chức năng

- Tìm chỗ ở theo khu vực, ngày nhận/trả phòng và số khách.
- Xem ảnh, tiện nghi, sức chứa, giá và đánh giá của từng căn.
- Lưu yêu thích, gửi yêu cầu đặt chỗ và theo dõi lịch sử đặt.
- YangMatch gợi ý chỗ ở theo ngân sách, vị trí, tiện nghi và mục đích chuyến đi.
- Các khu vực làm việc riêng cho nhân viên, quản lý và quản trị viên.

YangMatch lọc theo điều kiện bắt buộc trước, sau đó tính điểm theo sở thích.
Backend tính giá đặt phòng và kiểm tra lịch trống; không dùng tổng tiền gửi từ trình duyệt.
Ngày nhận phòng được tính vào kỳ ở, ngày trả phòng không tính.

Điểm kỹ thuật chính là giữ việc xác nhận lịch và tính giá ở server: PHP lấy người
đặt từ Session, PostgreSQL khóa theo căn rồi kiểm tra lại overlap trong RPC trước
khi ghi booking và giá từng đêm. [Luồng chi tiết và giới hạn kiểm chứng](docs/architecture.md).

## Công nghệ

| Phần | Sử dụng |
| --- | --- |
| Giao diện | HTML, CSS, JavaScript |
| Backend | PHP 8+, Session, cURL |
| Database | Supabase PostgreSQL, REST và RPC |
| Máy chủ | Apache, mod_rewrite |

## Trải nghiệm 2.0

- Hero reveal, text stagger, parallax và section reveal trên desktop dùng
  GSAP/ScrollTrigger self-host; mobile dùng CSS nhẹ. Reduced motion và thiếu
  thư viện vẫn dùng được; animation không chặn tải nội dung ban đầu.
- WebP theo kích thước màn hình, ảnh ngoài viewport lazy-load, font Việt self-host.
- Drawer bộ lọc trên mobile; kết quả cũ không ghi đè một lần tìm mới hơn.
- Gallery với native dialog, bàn phím, vuốt, zoom và fullscreen khi trình duyệt hỗ trợ.
- YangMatch: khu vực → ngân sách → người đi cùng → tiện nghi → gu ở → kết quả.
  District lọc ở server trước ranking; giữ điểm sở thích `q1`–`q4` hiện có.
- Booking có guard chống gửi lặp từ giao diện; trang kết quả chỉ thông báo thành
  công sau khi API xác minh được đơn thuộc tài khoản đang đăng nhập.
- Tài khoản và portal dùng cùng token màu, focus và feedback; giữ Session/CSRF/RBAC.

YangMatch là bộ lọc/điểm sở thích, không phải mô hình AI. Ảnh và review hiển thị từ
dữ liệu demo của API, không tạo rating hay số liệu marketing giả. Không có thanh toán thật.

### Chạy kiểm thử giao diện trên dữ liệu thử

JDK 17 và Maven phải có trong PATH; launcher chỉ bind loopback và tạo PostgreSQL
thử riêng. Không sao chép cấu hình Supabase production vào môi trường này.

```powershell
./tools/start-local-preview.ps1
```

Trong terminal khác:

```sh
cd tests/browser
npm ci
npx playwright install chromium firefox webkit
npm test
npm run perf -- after
```

Kiểm tra Apache/PHP dùng launcher riêng [tools/start-php-preview.ps1](tools/start-php-preview.ps1).
Các luồng PHP có đăng nhập và truy cập DB cần Supabase thử riêng; báo cáo phân
biệt chúng với các luồng Java/PostgreSQL đã chạy thật. Không chạy test ghi trên host production.

## Đọc mã và bằng chứng kỹ thuật

| Chủ đề | Điểm bắt đầu review |
| --- | --- |
| Quyền API | [Customer API và CSRF](backend/customer-api.php), [permission nội bộ](backend/lib/InternalAccess.php) |
| Đặt chỗ và giá | [BookingService](backend/services/BookingService.php), [RPC khóa theo căn và ghi snapshot giá](database/supabase/006_booking_rpc.sql) |
| Quyền gọi RPC | [Migration siết grant](database/supabase/009_security_hardening.sql) |
| Kiểm chứng | [Kết quả local và phạm vi chưa kiểm tra](docs/verification.md), [kịch bản test](docs/testing.md) |

[GitHub Actions](https://github.com/nguyenhonggiang2407/YangHomestay/actions/workflows/ci.yml)
kiểm tra cú pháp, giá, khoảng ngày, phân quyền và district bằng dữ liệu cục bộ;
thêm integration Java/PostgreSQL và browser regression trên ba engine.
Kiểm thử RPC đồng thời cần Supabase thử riêng. Kết quả và phạm vi kiểm chứng hosting
được ghi trong [tài liệu kiểm chứng](docs/verification.md).

## Cài đặt

1. Đặt mã nguồn trong document root của Apache, ví dụ `C:\xampp\htdocs\YangHomestay`.
2. Bật PHP cURL và Apache mod_rewrite; cho phép sử dụng `.htaccess`.
3. Tạo database Supabase và chạy các tệp trong `database/supabase/` theo thứ tự số.
   Dữ liệu seed chỉ dùng cho database mới hoặc môi trường thử.
4. Sao chép `backend/config.supabase.example.php` thành `backend/config.supabase.local.php`,
   điền URL và khóa backend của Supabase.
5. Mở `http://localhost/YangHomestay/customer/`.

PowerShell trên XAMPP có thể dùng:

```powershell
Copy-Item backend/config.supabase.example.php backend/config.supabase.local.php
& C:\xampp\php\php.exe backend/tests/test-pricing.php
```

Chạy Apache để kiểm tra cả `.htaccess` và guard các portal; PHP built-in server
không thực thi các rewrite/quy tắc truy cập Apache này.

Khóa Supabase chỉ nằm ở backend; tệp cấu hình riêng đã được Git bỏ qua.
Các bước triển khai trên host và cập nhật database nằm trong [hướng dẫn triển khai](docs/deployment.md).

## Các khu vực sử dụng

| Khu vực | Đường dẫn |
| --- | --- |
| Khách hàng | `/customer/` |
| Nhân viên | `/staff/login.html` |
| Quản lý | `/manager/login.html` |
| Quản trị viên | `/admin/login.html` |

Quyền được kiểm tra ở backend qua Session, CSRF và RBAC.
Các yêu cầu đặt chỗ dùng RPC `create_booking_atomic` để kiểm tra và ghi dữ liệu trong cùng luồng.

## Cấu trúc

- `customer/`: tìm phòng, chi tiết căn, đặt chỗ và tài khoản khách.
- `admin/`, `manager/`, `staff/`: giao diện làm việc nội bộ.
- `backend/services/`: đặt phòng, giá, tài khoản, đánh giá và YangMatch.
- `backend/lib/`: kết nối Supabase, Session, CSRF và kiểm tra quyền.
- `database/supabase/`: schema, seed, chỉ mục và migration PostgreSQL.
- `database/`: tài liệu dữ liệu và lược đồ MySQL tham khảo.
- `assets/`: CSS, JavaScript và ảnh.
- `tools/`: các công cụ quản lý ảnh và dữ liệu.

## Kiểm tra

```bash
php backend/tests/test-pricing.php
php backend/tests/test-availability.php
php backend/tests/test-rbac.php
```

Xem [ghi chú kiểm thử](docs/testing.md) cho kiểm tra API, đặt phòng đồng thời
và các luồng cần thử trên trình duyệt.

## Tài liệu

- [Cấu trúc database](database/supabase/ERD.md)
- [Kiến trúc, tính giá và kiểm soát quyền](docs/architecture.md)
- [Triển khai](docs/deployment.md)
- [Nguồn ảnh](docs/image-sources.md)
- [Bảng gán ảnh](assets/images/image-map.md)
- [Lịch sử thay đổi](CHANGELOG.md)

Dữ liệu căn và ảnh stock dùng cho demo, không đại diện cho phòng đang được kinh doanh.
Dự án chưa tích hợp cổng thanh toán.

<details>
<summary>Ảnh giao diện trước nâng cấp để đối chiếu baseline</summary>

![Danh sách tìm kiếm theo số khách](docs/screenshots/search-desktop.jpg)

![Chi tiết căn và biểu mẫu đặt phòng](docs/screenshots/unit-detail-desktop.jpg)

<img src="docs/screenshots/home-mobile.jpg" width="390" alt="Trang chủ trên màn hình 390 px" />

</details>

## Nguồn và giấy phép

Giữ tài liệu [nguồn ảnh](docs/image-sources.md) và lịch sử mã nguồn hiện có.
Repository chưa khai báo giấy phép tổng thể cho mã ứng dụng; không suy ra quyền
tái sử dụng source từ việc repository công khai. Giấy phép ảnh và thư viện có
phạm vi riêng. Đợt cập nhật portfolio này không đổi quyền tác giả hoặc cấp phép
lại mã nguồn/ảnh đã có.

## PHP safety update integrated with interface 2.0

The release combines the live immersive interface and HTTP connection reuse at `8fd3506` with customer-scoped booking retry receipts, a 90-night stay limit, atomic promotion limits, pricing parity and shared seed-account deactivation from `0ac986d`. Java remains an independent alternative and keeps its existing checks. See [deployment](docs/deployment.md), [booking recovery](docs/booking-retries.md) and [tests](docs/testing.md). Existing demo data and host configuration must be preserved; apply only missing migrations 014–017 after the restore rehearsal.
