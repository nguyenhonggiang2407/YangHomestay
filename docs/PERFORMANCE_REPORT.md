# YangHomestay 2.0 — hiệu năng thực đo

Lighthouse 13.6.0, mobile navigation, mạng mô phỏng 1.6 Mbps / RTT 150 ms,
CPU slowdown ×4. Một lượt cho mỗi trang ở mỗi snapshot; không phải median,
không phải INP/CWV thực địa. Trước: 26/11/2026; sau: 02/12/2026.

Các lượt dùng API Java/PostgreSQL cục bộ thật. Không lấy điểm này để tuyên bố
hiệu năng production PHP. CPU benchmark thay đổi giữa các lượt; phép so sánh
không kiểm soát hoàn toàn tải máy. Không chọn điểm cao nhất của các lần sửa.
Snapshot sau được đo lại sau khi sửa icon menu và loại bỏ backdrop-filter
kế thừa. Không suy ra quan hệ nhân quả hoàn toàn từ các lượt lab khác tải máy.

## Điểm đo

| Trang | Performance trước → sau | Accessibility trước → sau | Best practices sau | SEO sau |
| --- | --- | --- | --- | --- |
| Trang chủ | 48 → 86 | 92 → 100 | 100 | 100 |
| Tìm kiếm | 96 → 82 | 95 → 100 | 100 | 100 |
| Chi tiết căn | 47 → 79 | 93 → 100 | 100 | 100 |
| YangMatch | 99 → 97 | 91 → 100 | 100 | 100 |

| Trang | LCP trước → sau (s) | CLS trước → sau | TBT trước → sau (ms) |
| --- | --- | --- | --- |
| Trang chủ | 7.35 → 4.11 | 0.097 → 0.002 | 600 → 13 |
| Tìm kiếm | 1.73 → 4.23 | 0.000 → 0.119 | 199 → 52 |
| Chi tiết căn | 8.11 → 4.10 | 0.000 → 0.046 | 1427 → 340 |
| YangMatch | 1.77 → 1.44 | 0.000 → 0.031 | 0 → 176 |

## Kết luận và giới hạn

Mục tiêu Performance ≥90 **chưa đạt trên tất cả trang**. TBT/LCP còn là
điểm cần cải thiện; không dùng điểm một trang để đại diện toàn ứng dụng. Không coi nâng cấp này đã nghiệm thu về hiệu năng.
Accessibility/Best practices/SEO tự động đều đạt 100 trong snapshot sau;
điều đó không thay thế kiểm toán WCAG hoặc bảo mật thủ công đầy đủ.

Đã sửa các nguyên nhân xác minh được: ảnh gallery responsive thay ảnh lớn,
font Việt self-host, nén response văn bản, chuyển manifest ảnh khỏi head,
GSAP/ScrollTrigger chỉ tải desktop lúc rảnh; bỏ blur kế thừa trên header/badge;
mobile dùng CSS và reduced motion
không tải thư viện. Gallery giữ trước chiều cao thumbnail/caption; bộ lọc mobile
không biến mất khỏi luồng layout sau paint. Thông báo demo giữ chỗ từ HTML.

Một thử nghiệm content-visibility đã được bỏ do không chứng minh được lợi ích.
CLS cao nhất trong lượt cuối là 0.119; trang tìm kiếm vẫn cần ổn định font/layout. Không tiếp tục thay
kiến trúc hoặc tối ưu vô hạn chỉ để tăng điểm lab trong đợt review này.

Việc tiếp theo cần làm trước khi coi đạt mục tiêu: profile các long task và style/layout
trên máy ổn định, gom/tách CSS critical dựa trên coverage thực tế, đo median ít nhất
ba lượt cùng bản mã và đối chiếu host staging. Không vô hiệu accessibility hoặc
giấu nội dung khỏi Lighthouse để tăng điểm.

## Bằng chứng và chạy lại

[Snapshot trước](performance/immersive/before/summary.json) ·
[Snapshot sau](performance/immersive/after/summary.json). Các JSON gốc gồm URL,
thời điểm, benchmark và audit chi tiết:
- Trang chủ: [trước](performance/immersive/before/home.json) / [sau](performance/immersive/after/home.json).
- Tìm kiếm: [trước](performance/immersive/before/search.json) / [sau](performance/immersive/after/search.json).
- Chi tiết căn: [trước](performance/immersive/before/detail.json) / [sau](performance/immersive/after/detail.json).
- YangMatch: [trước](performance/immersive/before/yangmatch.json) / [sau](performance/immersive/after/yangmatch.json).

```sh
cd tests/browser
npm run perf -- after
```

Khởi động preview riêng trước khi đo; không chạy browser regression hoặc Maven
song song với Lighthouse. Báo cáo HTML sinh tại cùng thư mục và được Git ignore.
