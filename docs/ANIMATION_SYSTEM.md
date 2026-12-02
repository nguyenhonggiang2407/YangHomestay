# Animation system

Animation là phần tăng cường: nội dung và form không cần GSAP để hiển thị hoặc
gửi yêu cầu. Không dùng opacity bằng 0 trong stylesheet để chờ thư viện tải.

## Module và vòng đời

| Module | Vai trò |
| --- | --- |
| `assets/js/animations/core.js` | Khởi tạo, reduced motion, cleanup và trạng thái header |
| `assets/js/animations/hero.js` | Reveal headline/CTA, zoom ảnh và parallax nhẹ |
| `assets/js/animations/scroll-reveal.js` | IntersectionObserver cho section và card từ API |
| `assets/js/components/filter-drawer.js` | Native dialog cho bộ lọc mobile |
| `assets/js/components/gallery.js` | Gallery, bàn phím, vuốt, zoom và fullscreen khi được hỗ trợ |
| `assets/css/motion.css` | Motion token, phản hồi chọn, toast và reduced-motion fallback |

GSAP và ScrollTrigger **3.15.1** self-host tại `assets/js/vendor/`; giữ nguyên
copyright/license header. Bản npm được kiểm tra SHA-512 trước khi lấy hai file
phân phối. [Thông báo GSAP](GSAP-NOTICE.txt) và [điều khoản](https://gsap.com/standard-license).

Core chạy sau DOM, kiểm tra thư viện/phần tử trước khi dùng. Nếu GSAP không có,
drawer, gallery, form và nội dung vẫn hoạt động. Observer chỉ theo dõi các vùng
kết quả động, không nghe mọi thay đổi thuộc tính của toàn trang. Mỗi instance trả
cleanup: ngắt observer, hủy listener, revert GSAP context và đóng dialog khi
pagehide. Khi quay lại từ BFCache, trang được tải lại để không giữ listener cũ.

## Các hiệu ứng

Các thư viện animation được tải bất đồng bộ lúc trình duyệt rảnh sau `load`,
không chặn render hoặc các component nghiệp vụ. Mobile dùng CSS transform nhẹ;
GSAP và ScrollTrigger chỉ tải cho desktop có pointer chính xác, không tải khi
reduced motion. Bộ ảnh và drawer hoạt
động ngay cả khi thư viện không tải được.

- Hero: text stagger và dịch chuyển nhẹ, 900 ms; image zoom 1200 ms.
- Parallax: chỉ hero desktop, thiết bị có pointer chính xác; không scroll hijack.
- Section/card reveal: 700 ms, translate/opacity; chỉ chạy khi đi vào viewport.
- Quiz: step transition 360 ms, progress indicator và trạng thái lựa chọn.
- Nút yêu thích và selection card: phản hồi nhấn 180 ms.
- Toast: chuyển động ngắn, không chặn form hoặc điều hướng.

Không dùng Lenis, custom cursor, Three.js hoặc WebGL. Cuộn vẫn là cuộn trình
duyệt; không khóa khách ở một section. Native fullscreen có fallback ẩn nút khi
trình duyệt không hỗ trợ hoặc từ chối.

## Giảm chuyển động

`prefers-reduced-motion: reduce` tắt GSAP/parallax, rút ngắn CSS transition và
khôi phục nội dung về trạng thái tĩnh. Thay đổi preference khi đang mở trang được
xử lý, không cần reload. Touch không nhận hover zoom/parallax desktop.

Kịch bản thiếu thư viện, reduced motion, điều hướng bàn phím và network fault
được ghi trong [báo cáo kiểm thử](TEST_REPORT.md).
