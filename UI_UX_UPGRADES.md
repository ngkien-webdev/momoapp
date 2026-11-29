# Báo cáo Nâng cấp UI & UX — Dự án Ghép Mảnh

Tài liệu này tổng hợp toàn bộ các hạng mục cải tiến Giao diện người dùng (UI) và Trải nghiệm người dùng (UX) đã được triển khai trên hệ thống Frontend (Next.js 15.5 + React 19 + TypeScript + Tailwind CSS).

---

## 1. Khung giao diện chung & Hệ thống thiết kế (Global Shell & Design System)

### 1.1. Thanh điều hướng (`frontend/src/components/NavBar.tsx`)
* **Hiệu ứng chuyển tab mượt mà**: Sử dụng Framer Motion (`layoutId="nav-pill"`) cho chỉ báo mục đang hoạt động trên thanh điều hướng desktop.
* **Thanh thông báo đóng được**: Bổ sung nút `X` cho phép người dùng đóng thanh thông báo sự kiện ở trên cùng.
* **Tối ưu điều hướng Mobile & Desktop**: Loại bỏ liên kết trùng lặp trên desktop và chuyển thanh điều hướng phụ trên mobile sang dạng pill bo tròn dễ chạm.

### 1.2. Chân trang (`frontend/src/components/Footer.tsx` & `frontend/src/app/layout.tsx`)
* **Bổ sung Footer hoàn chỉnh**: Thiết lập bố cục flex toàn trang (`flex min-h-screen flex-col`) để Footer luôn nằm gọn ở đáy trang, chứa:
  * Giới thiệu ngắn và các cam kết cốt lõi (*Ẩn danh PII*, *Đồ thị NetworkX*, *Dữ liệu mẫu tách biệt*).
  * Liên kết nhanh đến tất cả các phân hệ (`/`, `/gui-tin`, `/demo`, `/ops`, `/e3`).
  * Lưu ý pháp lý minh bạch về tính chất tham khảo của cảnh báo.

### 1.3. Kiểu dáng toàn cục (`frontend/src/app/globals.css`)
* Bổ sung `scroll-behavior: smooth` cho thao tác cuộn trang mượt mà.
* Bổ sung vòng hiển thị focus (`*:focus-visible`) màu cam đất (`#b3530f`) hỗ trợ điều hướng bằng bàn phím và khả năng truy cập (Accessibility).
* Tùy biến thanh cuộn (`::-webkit-scrollbar`) đồng bộ bảng màu kem/đá của giao diện.

---

## 2. Trực quan hóa Đồ thị Mạng lưới (`frontend/src/components/ScamGraph.tsx` & `frontend/src/lib/api.ts`)

* **Bố cục phân tầng 3 lớp (Tiered Layout)**:
  * **Tầng trên ($y = 36$)**: Các báo cáo độc lập của nạn nhân.
  * **Tầng giữa ($y = 190$)**: Các thực thể dùng chung (Hub kết nối đường dây) nổi bật với màu cam đậm và bóng đổ.
  * **Tầng dưới ($y = 330$)**: Các thực thể riêng lẻ của từng báo cáo.
* **Hiển thị cạnh khớp mờ (`fuzzy_match`)**: Mở rộng `GraphEdgeDTO` trong `api.ts` với `relation`, `similarity`, `label`; vẽ các liên kết khớp mờ (RapidFuzz $\ge 90\%$) bằng đường nét đứt động kèm nhãn tỷ lệ phần trăm (ví dụ: `Khớp mờ 97.1%`).
* **Bảng chú giải nổi (Legend Overlay)**: Hiển thị trực tiếp ở góc trên bên trái giúp phân biệt *Báo cáo*, *Dùng chung (Điểm liên kết)*, *Riêng lẻ*, và *Khớp mờ*.
* **Thanh thông tin tương tác (Interactive Node Inspector)**: Nhấp vào bất kỳ node nào trên đồ thị để làm nổi bật node đó và xem chi tiết nội dung/nhãn ở thanh đáy đồ thị.

---

## 3. Trang chủ — Kiểm tra & Phân tích (`frontend/src/app/page.tsx`)

* **Kéo-thả ảnh OCR (Drag & Drop Upload)**: Thay thế ô chọn tệp mặc định bằng vùng kéo-thả trực quan hỗ trợ `PNG`, `JPG`, `WEBP` với hiệu ứng đổi màu khi kéo tệp vào.
* **Giữ nguyên nội dung đã nhập & Bộ đếm ký tự**:
  * Không xóa trắng ô nhập liệu sau khi bấm gửi để người dùng tiện xem lại hoặc chỉnh sửa; bổ sung nút **"Xóa nội dung"** chủ động và bộ đếm `{text.length}/5000`.
  * Vô hiệu hóa các nút tin mẫu khi `loading = true` để tránh xung đột trạng thái.
* **Khung xương tải dữ liệu (Skeleton Loader)**: Hiển thị hiệu ứng `animate-pulse` ở thẻ *Hồ sơ phân tích* trong lúc chờ AI xử lý.
* **Thông báo trạng thái nổi bật**: Phân biệt rõ hộp thông báo lỗi (viền/nền đỏ hồng) và thông báo thành công (viền/nền hổ phách).
* **Sao chép thực thể & Cảnh báo 1-Click**:
  * Mỗi chip thực thể trích xuất (`phone`, `account`, `url`, `domain`, `social`) hỗ trợ bấm để sao chép nhanh kèm icon xác nhận.
  * Nút **"Sao chép cảnh báo gửi người thân (Zalo / SMS)"** tự động định dạng sẵn nội dung cảnh báo, mức độ rủi ro, bằng chứng và khuyến cáo để chia sẻ ngay.
* **Xem trước bản tin đã ẩn danh PII**: Thêm khối thu gọn cho phép người dùng kiểm tra `text_masked` sau khi hệ thống đã che OTP/CCCD/Tên/Địa chỉ.
* **Dải quy trình 3 bước hoạt động**: Bổ sung phần giới thiệu 3 bước (*01. Ẩn danh & Chuẩn hóa → 02. Trích xuất & Kiểm chứng → 03. Liên kết Đồ thị Đường dây*) ở phần dưới trang chủ.

---

## 4. Trang Góp tin Tình nguyện viên (`frontend/src/app/gui-tin/page.tsx`)

* **Chọn kênh nhận bằng Pill Chips**: Thay dropdown `<select>` bằng các nút bấm chọn nhanh (`SMS`, `Zalo`, `Messenger`, `Cuộc gọi`, `Khác`).
* **Kéo-thả ảnh OCR & Bộ đếm ký tự**: Đồng bộ trải nghiệm tải ảnh và theo dõi độ dài văn bản (`text.length/5000`).
* **Làm nổi bật dữ liệu đã ẩn danh (`MaskedTextPreview`)**: Trên màn hình xác nhận gửi thành công, các thẻ `[OTP]`, `[EMAIL]`, `[CCCD]`, `[TÊN]`, `[ĐỊA CHỈ]` được tô nhãn xanh ngọc nổi bật để tình nguyện viên yên tâm rằng thông tin cá nhân đã được bảo vệ.
* **Sao chép Mã tin (`#report_id`)**: Bổ sung nút bấm sao chép nhanh mã tin dùng cho việc đối chiếu hoặc yêu cầu rút lại dữ liệu.

---

## 5. Trang Demo 3 màn hình (`frontend/src/app/demo/page.tsx`)

* **Sửa lỗi Highlight Regex (`HighlightedBubbleText`)**: Khắc phục lỗi gọi `rx.test(part)` trên RegExp có cờ `g` (làm thay đổi `lastIndex` và bỏ sót các lần khớp xen kẽ) bằng cách tách riêng biểu thức chia (`splitRx`) và biểu thức kiểm tra không cờ toàn cục (`testRx`).
* **Thanh tiến độ Storyboard 5 bước**: Bổ sung thanh tiến trình trực quan phản ánh bước trình chiếu hiện tại (`1/5` đến `5/5`).

---

## 6. Bảng điều phối Vận hành (`frontend/src/app/ops/page.tsx`)

* **Tìm kiếm & Lọc cụm đường dây**: Bổ sung ô tìm kiếm theo mã cụm, kênh, SĐT, STK, tên miền và bộ lọc nhanh *"Chỉ cụm ≥ 2 tin"*.
* **Nút Đăng xuất / Đổi tài khoản (`Thoát`)**: Cho phép thoát phiên làm việc hiện tại để chuyển đổi giữa tài khoản Ban giám khảo và Đội vận hành.
* **Hồ sơ chi tiết cụm nâng cao**: Khi chọn một cụm trong bảng, hiển thị thêm:
  * **Đồ thị thu nhỏ (Mini-Graph)** lọc riêng các node và cạnh thuộc cụm đang chọn.
  * Các chip thực thể bấm để sao chép nhanh giá trị.
  * Nút đóng bảng chi tiết gọn gàng.

---

## 7. Trang Thí nghiệm Hành vi E3 (`frontend/src/app/e3/page.tsx`)

* **Thanh tiến độ & Chuyển cảnh mượt mà**: Bổ sung thanh tiến trình (`1 / 4` → `4 / 4`) và hiệu ứng chuyển cảnh `AnimatePresence` giữa các tình huống và màn hình đánh giá.
* **Chống bấm đúp khi gửi (`submitting`)**: Khóa các nút thang điểm `1–5` trong lúc đang gửi phản hồi lên máy chủ.
* **Thẻ xác nhận chuyển tiền trung tính rõ nét**: Căn chỉnh lại bố cục hiển thị người nhận và số tiền theo phong cách giao dịch ngân hàng trung tính.

---

## 8. Nâng cấp Hiện đại hóa Bổ sung (Modern SaaS & AI UX)

* **Bảng điều khiển nhanh `Ctrl + K` (`frontend/src/components/CommandPalette.tsx`)**: Cho phép người dùng bấm `Ctrl + K` (hoặc nút **Tìm nhanh** trên `NavBar`) để tìm kiếm và nhảy tới bất kỳ trang nào chỉ trong 1 giây.
* **Hệ thống thông báo Toast nổi (`frontend/src/components/ui/Toast.tsx`)**: Hiển thị phản hồi nổi mượt mà ở góc dưới bên phải khi sao chép thực thể, sao chép cảnh báo, hoàn tất phân tích hoặc báo lỗi kết nối.
* **AI X-Ray — Soi thực thể & PII trực tiếp trong tin nhắn (`frontend/src/app/page.tsx`)**: Đánh dấu inline cả dữ liệu cá nhân đã che (`[OTP]`, `[CCCD]`, `[TÊN]`, `[ĐỊA CHỈ]`, `[EMAIL]` bằng nhãn xanh ngọc) lẫn thực thể nghi vấn do AI trích xuất (bằng nhãn cam đất) ngay trong nội dung tin nhắn.
* **Thanh tiến trình LangGraph 5 bước trực tiếp**: Hiển thị trực quan 5 giai đoạn xử lý của AI Agent theo thời gian thực khi đang chờ kết quả.
* **Lịch sử tra cứu cục bộ (`localStorage`)**: Lưu lại 5 kết quả phân tích gần nhất ngay trên giao diện trang chủ để người dùng chuyển đổi xem lại chỉ bằng 1 cú nhấp chuột (có nút xóa lịch sử).
* **Nhãn mức độ ưu tiên cụm (`Khẩn` / `Cao` / `Thấp`)**: Hiển thị badge màu trực quan ngay trong bảng danh sách đường dây tại `/ops`.

---

## 9. Kiểm chứng Build
* Lệnh kiểm tra: `npm run build` trong thư mục `frontend/`.
* Kết quả: Biên dịch thành công (`✓ Compiled successfully`), không có lỗi TypeScript hoặc ESLint, tạo tĩnh hoàn chỉnh 8/8 route (`/`, `/_not-found`, `/demo`, `/e3`, `/gui-tin`, `/ops`).
