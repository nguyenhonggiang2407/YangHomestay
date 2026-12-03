# YangHomestay Android

Ứng dụng native Java cho Android 8.0 trở lên, mở trực tiếp bằng Android Studio.
Đây là bản MVP đầu tiên cho portfolio; không dùng WebView.

## Phạm vi hiện có

- Tìm căn theo từ khóa, khu vực; phân trang theo API.
- Xem thông tin, tiện nghi, nội quy và ảnh đang có trên backend.
- Đăng nhập khách hàng, lưu/bỏ yêu thích trong tài khoản và xem lịch sử đơn.
- Chọn ngày, số khách người lớn, mã ưu đãi; kiểm tra phòng và báo giá từng đêm.
- Xác nhận trước khi gửi yêu cầu đặt chỗ; backend tính lại giá và khóa căn khi ghi.
- Chặn thao tác gửi lặp. Khi chưa rõ kết quả do lỗi mạng/5xx, phải tải lịch sử
  trước khi gửi yêu cầu mới. App không tự gửi lại POST.

## Hai môi trường độc lập

| Flavor | Endpoint | Dữ liệu |
|---|---|---|
| `helio` | `https://yanghomestay.helioho.st/backend/customer-api.php` | PHP / Supabase PostgreSQL đang chạy |
| `javaDemo` | `https://yanghomestay-java-demo.onrender.com/backend/customer-api.php` | Spring Boot / PostgreSQL demo tạm, đặt lại khi khởi động |

APK có application ID riêng nên có thể cài cả hai. Tài khoản và đơn không đồng bộ
giữa hai môi trường. Dùng tài khoản thử của đúng môi trường. Không suy ra host Java
đã nhận cùng bản giao diện với HelioHost.

## Build

Đã xác minh bộ công cụ tương thích theo [tài liệu AGP 8.13](https://developer.android.com/build/releases/agp-8-13-0-release-notes):
JDK 17, Gradle 8.13, AGP 8.13.2, compile/target SDK 36, Build Tools 35.0.0.
Gradle Wrapper và bản phân phối được đối chiếu SHA-256 chính thức.

1. Mở thư mục `android-app` trong Android Studio, chọn Gradle JDK 17.
2. Cài SDK Platform 36 và Build Tools 35.0.0; đặt SDK trong `local.properties`
   hoặc `ANDROID_HOME`. Không commit đường dẫn riêng của máy.
3. Chọn Build Variant `helioDebug` hoặc `javaDemoDebug`.

```sh
./gradlew testHelioDebugUnitTest lintHelioDebug assembleHelioDebug assembleJavaDemoDebug
```

Windows dùng `gradlew.bat`. APK sinh tại
`app/build/outputs/apk/helio/debug/` và `app/build/outputs/apk/javaDemo/debug/`.
Đây là APK ký debug để thử, chưa phải bản phát hành Play Store.

## Kiến trúc và phiên đăng nhập

`MainActivity` dựng native views; `MainModel` giữ trạng thái qua xoay màn hình;
`ApiClient` xử lý JSON, timeout, cookie và CSRF; `BookingGate` quản lý lượt gửi đơn.
API chạy trên một executor riêng, ảnh có hai worker và cache bộ nhớ giới hạn.
Ảnh chỉ tải từ HTTPS của backend đã cấu hình, không gửi cookie phiên vào request ảnh.

Không nhúng Supabase key, không lưu mật khẩu hoặc cookie xuống đĩa, tắt backup app.
Khởi động lại process cần đăng nhập lại. GET lỗi trả trạng thái rõ ràng; 419 xóa CSRF
để lần thao tác tiếp theo lấy token mới, không tự phát lại mutation. HTTPS được kiểm
tra bình thường; production không cho cleartext hoặc chuyển hướng ngoài API.

`BookingDraft` xác minh ngày theo Hà Nội, tối đa 30 đêm và số khách không vượt sức
chứa. Giá chỉ dùng từ `booking-quote`; quyền sở hữu đơn do backend kiểm tra từ session.
Chặn double tap trong app không thay thế transaction/khóa tại backend, cũng không
đảm bảo exactly-once nếu người dùng đóng app giữa lúc mạng bị ngắt.

## Kiểm thử và giới hạn

JUnit/Robolectric kiểm tra ngày, sức chứa, trạng thái gửi đơn, native screen và HTTP
trên server loopback với cookie/CSRF giả. Không đăng ký, đăng nhập hay tạo đơn trên
production trong test. Workflow Android build cả hai flavor.

Bản đầu chưa có đăng ký native, trẻ em, hủy đơn, thông báo đẩy, thanh toán, bản đồ,
chế độ offline hoặc lưu phiên sau khi tắt app. Ảnh căn là stock được khai báo trong
repository gốc, không phải bằng chứng có phòng thật. Giữ nguồn ảnh ở
[Nguồn ảnh](../docs/image-sources.md). Khả năng dùng backend Java được kiểm tra
theo cùng contract. APK `helio` đã được mở trên Android 15 emulator để xem danh sách,
ảnh và chi tiết từ API HelioHost. [Ảnh chụp và phạm vi kiểm tra](VERIFICATION.md#demo-android-15-emulator).
Luồng đăng nhập/đặt/hủy trên thiết bị và kiểm tra máy thật vẫn cần nghiệm thu riêng.
