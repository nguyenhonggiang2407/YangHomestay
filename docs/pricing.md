# Quy tắc giá và tính nhất quán báo giá

Giá VND là số nguyên. Mỗi đêm trong `[check_in, check_out)` lấy rule đang active
khớp ngày; không có rule thì dùng `units.base_price`. Rule có `end_date` không
bao gồm ngày cuối; `day_of_week` lưu từ 1 (Chủ nhật) đến 7 (Thứ bảy).

Khi nhiều rule khớp, PHP quote và RPC PostgreSQL cùng áp dụng lần lượt:

1. `priority` cao hơn.
2. Có `day_of_week` trước không có.
3. Có cả hai biên ngày trước chỉ một biên, rồi mới không có biên.
4. `updated_at` mới hơn, so thời điểm thực có timezone và microsecond.
5. `id` lớn hơn.

Không cộng các tiêu chí thành một điểm specificity. Ví dụ rule Thứ bảy không
giới hạn mùa phải thắng rule theo mùa không chỉ định thứ khi hai rule cùng
priority. Trước đợt sửa, PHP cộng điểm weekday/date-range nên có thể chọn rule
theo mùa trong khi SQL chọn weekday; báo giá và số tiền booking vì vậy có thể khác.

PHP `PricingService::pickRule` hiện so từng tiêu chí theo đúng thứ tự SQL; các
timestamp được so dưới dạng thời điểm thay vì chuỗi. SQL trong migration 016 giữ
nguyên thứ tự của migration 014. Không chỉnh giá hay snapshot booking cũ.

`test-pricing.php` có ca cùng priority, đảo thứ tự input, range một/hai biên,
priority cao hơn, timestamp khác timezone, microsecond và ID tie-break.
PostgreSQL integration và PHP/PostgREST smoke cùng có fixture weekday/mùa bằng
priority để kiểm tra giá và rule ID chọn được. Kết quả chạy cụ thể được ghi
trong tài liệu kiểm chứng của đợt phát triển.

Báo giá chưa khóa căn hay khóa giá. Một thay đổi giá thật xảy ra giữa quote và
create vẫn có thể thay số tiền; idempotency chỉ giữ snapshot **sau lần chấp nhận
thành công**, chưa phải quote token có thời hạn. Không dùng tính năng này để
khẳng định đã có giữ giá, payment sandbox hoặc revenue forecasting.
