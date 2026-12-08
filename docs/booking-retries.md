# Gửi lại yêu cầu đặt phòng an toàn

## Vấn đề và phạm vi

Khi server đã tạo booking nhưng phản hồi HTTP bị mất, người dùng cần nhận lại
đơn vừa được chấp nhận. Chỉ chống overlap sẽ trả `409` ở lần gửi lại; nó không
cho biết yêu cầu trước đã thành công hay chưa. Migration `015_booking_idempotency.sql`
thêm biên nhận thành công gắn với **khách trong Session + UUIDv4 của yêu cầu**.

Đây là tính năng PHP/PostgreSQL hiện tại, không phải phần Java chưa hợp nhất.
Nó giữ nguyên RPC `create_booking_atomic` và cơ chế khóa theo căn của migration
014; không chuyển backend và không thay dữ liệu booking cũ.

Migration `016_booking_stay_limit.sql` thêm giới hạn **90 đêm cho yêu cầu mới**,
trước mọi vòng lặp tính giá. PHP dùng `AvailabilityService::MAX_STAY_NIGHTS`;
quote công khai, search, availability, create và helper tính giá thuần cùng kiểm
tra giới hạn. RPC atomic cũ và wrapper có key cùng đi qua guard PostgreSQL.
Thông báo PHP: `Mỗi lần đặt phòng tối đa 90 đêm.`. Booking/snapshot cũ không bị
cắt ngắn hay đổi giá khi áp dụng migration; thay đổi chính sách cho khách ở dài
hạn sau này cần cập nhật giới hạn và kiểm thử ở cả PHP, SQL và UI.

## Hợp đồng API

`POST backend/customer-api.php?action=create-booking` cần Session khách và CSRF.
Body giữ các trường căn, ngày, người lớn, trẻ em, ghi chú, mã ưu đãi như trước;
client mới gửi thêm `idempotency_key`, là UUIDv4. Không gửi `customer_id`, giá hay
fingerprint làm nguồn quyết định nghiệp vụ. Giá vẫn được tính ở PostgreSQL.

| Trường hợp | Kết quả |
| --- | --- |
| Key mới, dữ liệu hợp lệ, căn trống | `201`, booking và biên nhận ghi trong cùng transaction. |
| Cùng khách, key và dữ liệu không đổi | `201`, trả đúng snapshot chấp nhận trước đó, không tạo booking khác. |
| Cùng khách/key nhưng đổi căn, ngày, số khách, ghi chú hoặc mã ưu đãi | `409`, mã nội bộ `YB009`. |
| Key sai định dạng, rỗng hoặc null được gửi tường minh | `422`; lỗi gắn trường `idempotency_key`. |
| Khách khác dùng cùng chuỗi key | Yêu cầu độc lập; không thể nhận biên nhận của khách đầu. |
| Booking thất bại hoặc transaction rollback | Không có biên nhận thành công; không giữ key. |
| Không gửi key | Tương thích client cũ, dùng RPC atomic cũ; không có khả năng replay biên nhận. |
| Dùng GET/HEAD/verb sai cho action ghi | `405` và `Allow: POST`, trước khi đọc body/quyền/database. |

Biên nhận là kết quả **chấp nhận ban đầu**, không phải trạng thái hiện tại.
Sau khi booking bị hủy, gửi lại key cũ vẫn nhận booking cũ; không đặt lại ngày
vừa được giải phóng. Gọi `booking-detail` để đọc trạng thái hiện tại. Khách bị
khóa không được tạo hoặc replay qua RPC mới. Lần tạo mới vẫn kiểm tra ngày quá khứ;
replay cùng payload sau ngày nhận phòng vẫn trả được biên nhận cũ.

## Tính nguyên tử và quyền

```mermaid
sequenceDiagram
  participant C as Khách / PHP Session
  participant R as create_booking_idempotent
  participant B as create_booking_atomic
  participant D as PostgreSQL
  C->>R: UUID + payload đã chuẩn hóa tại server
  R->>D: Khóa transaction theo khách + key
  alt Đã có biên nhận
    R->>R: So fingerprint SHA-256 của payload có kiểu
    R-->>C: Snapshot cũ hoặc 409 khi payload khác
  else Chưa có biên nhận
    R->>B: Gọi lại nghiệp vụ atomic hiện có
    B->>D: Khóa theo căn, overlap, sức chứa, giá và quota ưu đãi
    R->>D: Ghi booking_requests trong cùng transaction
    R-->>C: Snapshot booking đã chấp nhận
  end
```

Fingerprint do PostgreSQL tính bằng SHA-256 có sẵn trong PostgreSQL, không
nhận hash từ browser và không cần extension. Chỉ lưu hash của ghi chú, không
chép lại nội dung ghi chú vào biên nhận. Payload được chuẩn hóa giá trị rỗng
và khoảng trắng mã ưu đãi trước khi băm; giữ nguyên chữ hoa/thường để khớp
quy tắc tra cứu mã hiện có. Giá gửi từ client không nằm trong fingerprint vì
server không sử dụng giá đó.

Hai namespace khóa khác nhau; wrapper luôn khóa retry trước rồi mới khóa căn.
Va chạm hash khóa có thể khiến hai yêu cầu không liên quan chờ nhau; lookup và
primary key vẫn dùng cặp customer/UUID đầy đủ, nên không trao nhầm dữ liệu.

`booking_requests` bật RLS, không có policy công khai và thu hồi quyền bảng
của `PUBLIC`, `anon`, `authenticated`, `service_role`. Chỉ function
`SECURITY DEFINER` có quyền nội bộ đọc/ghi; chỉ backend `service_role` được gọi
RPC. Function đặt `search_path` cố định. Quyền Session và CSRF vẫn do PHP kiểm tra.

## Migration, triển khai và rollback

1. Sao lưu theo quy trình môi trường đích; áp dụng **015 sau 014, rồi 016** bằng tài khoản
   quản trị migration. Không chạy lại schema/seed trên database đang dùng.
2. Xác nhận function/grant trên database thử, chạy PostgreSQL integration và
   PHP/PostgREST smoke. Đợi PostgREST reload schema trước khi cập nhật client.
3. Triển khai PHP mới rồi client gửi key. Nếu thiếu 015, yêu cầu có key phải
   lỗi dịch vụ; không tự bỏ key rồi gửi lại bằng RPC cũ.
4. Khi rollback, khôi phục cả PHP và JavaScript về bản tương thích. Giữ bảng/function
   015 cùng biên nhận đã có. Không xóa biên nhận khi rollback, vì key cũ có thể
   còn được client gửi lại; không chạy lệnh DROP phá dữ liệu.

Biên nhận không tự hết hạn; chính sách dọn dữ liệu/lưu trữ cần được thiết kế
trước khi vận hành thật. FK `RESTRICT` ngăn xóa cứng khách/booking đang được biên
nhận tham chiếu; nghiệp vụ thông thường dùng hủy booking/khóa tài khoản. Đây
không phải payment intent, giữ phòng có hạn, hoàn tiền hay đa tenant. Các module
đó chưa được chứng minh bởi tính năng này. RPC cũ vẫn hỗ trợ client cũ và chưa
bắt buộc idempotency cho mọi caller backend.

Client giữ UUID sau mọi lần retry bị từ chối, kể cả 401/403/419: kết quả đó
không chứng minh yêu cầu trước đã thất bại. Key chỉ được xóa sau khi nhận receipt
thành công; sửa tham số kỳ ở tạo một draft mới, còn lịch sử đơn là đường kiểm tra
yêu cầu trước. Luồng browser thử mất phản hồi sau commit, 419, reload và retry
cùng UUID để xác minh vẫn nhận đúng một booking, kể cả booking đã hủy.

## Tiêu chí nghiệm thu và điểm giải thích khi phỏng vấn

- Hai transaction độc lập cùng khách/key phải thực sự chờ khóa, nhận cùng ID,
  chỉ lưu một booking, một biên nhận và một bộ giá từng đêm.
- Đổi bất kỳ trường nghiệp vụ trong key đã thành công phải bị từ chối.
- Đổi bảng giá/hủy booking không được làm lần replay tạo đơn mới.
- Khách khác, người chưa đăng nhập và role trực tiếp không được đọc nhầm dữ liệu.
- Rollback không để lại booking/biên nhận một phần.
- GET có body JSON cũng không được dispatch action ghi mà không kiểm tra CSRF.
- Báo giá/booking 90 đêm phải có đủ 90 dòng; 91 đêm hoặc ngày trả năm 9999 phải
  bị từ chối. Public quote vượt giới hạn không được gửi bất kỳ request Data API nào.

**Tại sao chống trùng phòng chưa đủ?** Nó bảo vệ tồn phòng, nhưng không trả lại
kết quả của yêu cầu đã thành công khi HTTP bị mất.

**Tại sao không chỉ khóa nút frontend?** Hai tab, retry mạng hoặc hai process
không dùng chung trạng thái nút. Khóa và unique key phải nằm trong transaction.

**Tại sao không xóa key khi hủy?** Client có thể gửi lại phản hồi bị mất của
yêu cầu cũ; xóa key có thể biến retry thành một giao dịch mới.

**Tại sao lưu fingerprint?** Cùng key chỉ đại diện một nội dung nghiệp vụ. Dùng
lại key cho yêu cầu khác cần báo xung đột để người dùng quyết định rõ ràng.

Nguồn kỹ thuật: [PostgreSQL binary string functions / SHA-256](https://www.postgresql.org/docs/16/functions-binarystring.html),
[transaction advisory locks](https://www.postgresql.org/docs/16/explicit-locking.html#ADVISORY-LOCKS).
