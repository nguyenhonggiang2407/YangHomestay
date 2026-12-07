# Quét secret và UUID fixture

CI quét working tree bằng Gitleaks 8.30.1 với rule mặc định và output redacted.
Lần chạy đầu trên candidate `7240108` báo 7 mục `generic-api-key` trong ba file
test. Cả bảy là UUIDv4 cố định dùng làm định danh request đặt phòng thử, không
phải credential xác thực, khóa nhà cung cấp hoặc secret từ môi trường triển khai.

| File tại lần phân loại | Dòng | Mục đích |
| --- | --- | --- |
| `backend/tests/test-customer-request-contract.php` | 17 | Key đúng định dạng cho validation UUID và dispatch controller không cần DB |
| `backend/tests/postgres-integration.py` | 167, 236, 250 | Key cho replay, rollback và giới hạn kỳ ở trên DB loopback dùng một lần |
| `backend/tests/php-postgrest-smoke.py` | 309, 376, 394 | Key cho retry/cách ly tài khoản, giới hạn kỳ ở và parity giá qua HTTP fixture |

`.gitleaks.toml` kế thừa toàn bộ rule mặc định. Nó chỉ mở rộng allowlist của
`generic-api-key`, yêu cầu **đồng thời** đúng một trong ba đường dẫn test và
đúng toàn bộ giá trị UUID đã review bằng regex có neo đầu/cuối. Đường dẫn không
được bỏ qua toàn bộ; UUID mới, cùng UUID ở file khác, và các rule provider vẫn
được quét. Không dùng `.gitleaksignore`, `gitleaks:allow`, baseline bỏ qua hàng
loạt hoặc `--exit-code 0` để che finding.

UUID request có thể xuất hiện công khai; quyền vẫn phụ thuộc Session/CSRF và
namespace khách ở server. Các test không dùng UUID này làm token đăng nhập hay
quyền truy cập. Không đưa credential thật vào file test để tận dụng ngoại lệ.
Nếu thay fixture, review lại mục mới thay vì nới regex thành mọi UUID.

## Chạy và đọc kết quả

Từ repository, với Gitleaks 8.30.1 đã cài:

```sh
gitleaks dir . --config .gitleaks.toml --redact=100 --no-banner \
  --report-format json --report-path /tmp/yang-gitleaks-redacted.json
```

Giữ exit code mặc định: 0 khi không có finding, 1 khi có finding; lỗi công cụ
cũng phải làm kiểm tra thất bại. CI dùng config tường minh trong volume repo.
Report redacted dùng để phân loại theo file/rule/dòng; không in secret gốc vào
log, issue hoặc PR. Working-tree scan không tuyên bố đã rà sạch toàn lịch sử Git.

Ngày 07/12/2026, bản Windows portable chính thức được lấy từ release
`gitleaks/gitleaks` v8.30.1. SHA-256 archive được đối chiếu cả checksum manifest
và digest asset trên GitHub API trước khi chạy. Scanner phát hiện đúng 7 UUID
nêu trên trước config; sau config, bộ kiểm tra phải còn phát hiện positive
controls trong fixture tạm ngoài repository để chứng minh phạm vi ngoại lệ.

Nguồn cú pháp: [Gitleaks v8.30.1 - configuration và rule allowlists](https://github.com/gitleaks/gitleaks/blob/v8.30.1/README.md#configuration).
Không có credential production được thay, xoay hoặc xóa trong xử lý này.
