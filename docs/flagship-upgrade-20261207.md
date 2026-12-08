# Đợt nâng cấp được kiểm chứng - 07/12/2026

Báo cáo lịch sử này ghi bằng chứng cho ứng viên `0ac986d` trước khi tích hợp.
Số đo Lighthouse, asset và accessibility ở đây không phải số đo của interface 2.0
đang public. Bản tích hợp 08/12 giữ nguyên hero, font, responsive assets và hệ
animation của `8fd3506`; xem báo cáo tích hợp riêng cho kiểm thử đúng source.

Phát triển tăng dần từ main `458ac50`; bảo toàn PHP, dữ liệu và lịch sử migration. Nhánh ứng viên không chứng minh hosting đã cập nhật. Phạm vi Master Prompt còn nhiều hạng mục chưa triển khai; không tuyên bố production-ready hay điểm 100/100.

## Thay đổi nghiệp vụ và bảo mật

- Migration015 thêm receipt khóa theo customer + UUIDv4, fingerprint tính tại PostgreSQL, snapshot phản hồi và booking commit cùng transaction. Retry đúng nội dung trả cùng ID, không tạo lại sau hủy. Khách khác không đọc receipt; đổi nội dung cùng key trả409. RPC đặt phòng cũ giữ cơ chế chống overlap.
- Migration016 giới hạn90 đêm trước vòng lặp tính giá ở PHP và RPC. Ngày checkout không tính vào kỳ ở. Báo giá PHP dùng cùng thứ tự ưu tiên quy tắc với SQL, kể cả quy tắc cùng priority.
- Customer/admin API bắt buộc đúng HTTP method trước dispatch; CSRF không còn bị né bằng GET có JSON body. Migration017 chỉ vô hiệu hóa đúng bộ ID/username/email/hash seed đã biết, giữ tài khoản đã đổi/custom và dữ liệu booking. Helper hash chỉ CLI, nhận UTF-8 qua stdin, không tải config hoặc kết nối DB.
- Giao diện giữ key theo khách/căn trong sessionStorage, kiểm tra lại tài khoản trước POST, có nút phục hồi khi phản hồi không chắc chắn. Một draft/căn; đổi tham số thay draft trước, lịch sử booking vẫn là đường phục hồi. Không lưu thông tin liên hệ hoặc token trong draft.
- Gallery dialog thật với ảnh sẵn có, phóng to, cuộn bằng bàn phím, Escape và trả focus; không giả panorama360. Main landmark, skip link, contrast và ARIA được kiểm tra trên trang chọn lọc. Escape dùng được trong cả text và thuộc tính HTML. Trang biên nhận lấy trạng thái hiện tại từ DB, kể cả booking đã hủy.

## Kiểm chứng đã chạy

Local Windows, PHP8.4.28, PostgreSQL17.12, PostgREST16.7 qua TLS loopback, Node24.19; database chỉ dùng fixture, không đọc cấu hình production.

| Bộ kiểm tra | Kết quả local |
|---|---|
| Giá / ngày / RBAC |36 /21 /14 ca đạt|
| Guard writable test |13 tình huống đạt|
| Hợp đồng customer +admin dispatch |479 kiểm tra đạt|
| Helper mật khẩu |16 ca đạt; HTTP404 rỗng|
| PostgreSQL thực |13 nhóm đạt; toàn bộ17 migration|
| PHP →PostgREST thực |11 nhóm đạt, gồm price parity/ownership/CSRF/retry/seed accounts|
| JavaScript draft +escaping/date |10 ca đạt|

Browser/axe/Lighthouse và CI đúng head được cập nhật trong bằng chứng của đợt này. Không cộng kiểm tra offline thành số lần end-to-end. Các lượt thất bại khi phát triển không được tính PASS.

## Chạy và rollback

Chạy website theo README với Apache/PHP cURL và cấu hình Supabase riêng. Áp dụng migration theo số trên bản sao staging trước; seed002 là reset dữ liệu, không chạy lại trên dữ liệu đang dùng. Chạy `npm ci && npm test` cho helper trình duyệt; `YANGHOMESTAY_BROWSER_SMOKE=1 python3 backend/tests/php-postgrest-smoke.py` cần Docker, PHP, OpenSSL và Chromium đã cài, tự tạo fixture dùng riêng. Guard từ chối URL ngoài loopback.

Nếu rollback giao diện, giữ bảng receipt và các migration đã áp dụng. Không xóa receipt hay bật lại mật khẩu seed chung. Không sửa lịch sử migration cũ. Tài khoản cần kích hoạt lại phải có mật khẩu riêng theo `secure-admin-bootstrap.md`. Chưa thực hiện rollback hoặc migration trên production.

## Chưa chứng minh hoặc chưa triển khai

Không có payment intent/webhook/refund thật, hold hết hạn, quản lý tenant đầy đủ, QR check-in, bản đồ đồng bộ, travel planner hoặc analytics mới. Java backend nằm ở các nhánh riêng, chưa thay PHP. Managed Supabase gateway/Auth/Storage, Apache rewrite trên host thật, Docker demo và phát hành public của nhánh này cần nghiệm thu riêng. Kiểm tra accessibility tự động không thay thế screen reader/thiết bị thật; Lighthouse local không phải Core Web Vitals ngoài thực tế.

## Hiệu năng mobile đã đo

Lighthouse13.7.0 / Chrome158, mobile412px/DPR1.75, cache lạnh, simulated RTT150ms/1.638Mbps/CPU4× trên loopback: Performance97, Accessibility100, Best Practices100, SEO100; LCP2.333s, CLS0.01217, TBT0ms. Không đo field INP hoặc khẳng định kết quả hosting public.

Đối chứng HTML cũ gần cùng thời điểm đạt94/LCP3.016s, benchmark3241.5 so với3446 của bản mới. Không quy toàn bộ thay đổi62→98 ở hai lượt đầu cho code vì tốc độ máy đã thay đổi lớn. Font ngoài16request→0, hero mobile266267→93059byte, tổng transfer giảm83904byte; byte font local tăng68115 và không có bằng chứng giảm thời gian style/layout. Giữ nguyên JPEG, cùng font family/weight, OFL và checksum. Không dùng containment để che nội dung.

Nguồn: `docs/evidence/performance-20261207.json`. `npm run check` kiểm tra font/license/WebP và việc các trang dùng font local. Quét secret giữ mặc định; ngoại lệ chỉ đúng UUID fixture đã review trong đúng file, có positive controls chứng minh không nới toàn bộ rule/path.
