# Nghiệm thu MVP Android — 03/12/2026

Chạy local Windows với JDK17, Gradle8.13, AGP8.13.2, SDK36/BuildTools35.0.0.
Chấp nhận điều khoản SDK theo xác nhận trực tiếp của người dùng trong chat.
Không thêm SDK, đường dẫn máy, debug keystore, mật khẩu hoặc config backend vào Git.

## Kiểm thử Android

22/22 test đạt, không skip hoặc failure:

- 3 test ngày, sức chứa, lượt gửi; có năm nhuận và chuyển năm.
- 10 test transport trên SDK26 và35: cookie/CSRF, GET/POST không lẫn dữ liệu,
  419 không tự gửi lại, lỗi HTML/conflict, chặn HTTP/host ảnh khác, giới hạn response.
- 3 test ViewModel với HTTP loopback: 419 yêu cầu báo giá lại, 5xx không gửi lại
  trước khi tải lịch sử, từ khóa chưa gửi không thay tiêu chí phân trang đã gửi.
- 6 test native screen trên SDK26 và35: card/giá lấy từ JSON fixture, báo giá và
  kết quả chưa rõ có nút đúng, recreate giữ ViewModel và từ khóa chưa gửi.

Android Lint không có lỗi. Các cảnh báo phiên bản dependency mới hơn được giữ
minh bạch; bộ phiên bản đã xác minh được pin để build ổn định, không tắt lint.
SDK tools có cảnh báo metadata XML mới hơn parser của AGP8.13, nhưng build hoàn tất.
Robolectric chạy ở API26/35, không phải kiểm thử thiết bị Android36.

Lệnh:

```sh
./gradlew testHelioDebugUnitTest lintHelioDebug assembleHelioDebug assembleJavaDemoDebug
```

Hai APK debug được build; chữ ký được kiểm tra bằng `apksigner verify`.
SHA-256 ghi ở gói APK bàn giao. Phần emulator được ghi riêng bên dưới; chưa chạy máy thật.

## Demo Android 15 emulator

Sau khi phát hành APK 0.1.0, đã cài đúng APK `helio` lên Android 15/API35,
màn hình 720×1440, 2 CPU và RAM 1536 MiB. Không thay đổi cấu hình hệ thống hay
database trên hosting để chạy demo này.

- Mở ứng dụng qua launcher; danh sách lấy được ảnh, tên, khu vực và giá từ API.
- Mở chi tiết `Cau Giay Modern Studio`, hiển thị tên, khu vực và bộ ảnh.
- Chỉ kiểm tra luồng guest đọc dữ liệu; không đăng nhập, lưu yêu thích hay tạo đơn
  trên production. Không suy ra authenticated booking E2E đã được nghiệm thu.
- Ảnh dưới đây do nút screenshot của Android Emulator chụp, không phải mockup.

<img src="../docs/screenshots/android/emulator-guest-detail-20261203.png" width="320" alt="Ứng dụng native Java YangHomestay hiển thị chi tiết căn từ HelioHost trên Android 15 emulator" />

## Kiểm tra backend hiện có

Chỉ gọi GET công khai; không tạo tài khoản/đơn, sửa yêu thích hay đăng nhập production.

- HelioHost: release8fd3506/interface2.0; units6căn200 khoảng4.98s,
  detail200 khoảng5.98s. Hash home/APIJS/CSS/animationJS khớp manifest; config403.
- Spring Boot demo: lần đầu timeout55s khi khởi động, lần tiếp units1căn200,
  success=true, khoảng6.27s. DemoFree có thể ngủ; không đồng bộ database HelioHost.
- Contract được đối chiếu với `backend/customer-api.php` và Java `CustomerApi`.
  Authenticated mutation của Android được kiểm tra với HTTP fixture; chưa tuyên bố
  nghiệm thu đặt phòng end-to-end trên thiết bị thật với hai backend.

## Giới hạn còn lại

MVP chưa có đăng ký native, khách trẻ em, thanh toán, bản đồ, notification, offline
hoặc lưu phiên qua process restart. APIbackend chịu trách nhiệm tính lại giá,
xác thực quyền sở hữu và transaction đặt phòng. Chặn gửi lặp trên app không bảo đảm
exactly-once khi process bị đóng hoặc lịch sử đang nhất quán trễ.
Main không được tự merge; thay đổi nằm trên branch/PR riêng.
