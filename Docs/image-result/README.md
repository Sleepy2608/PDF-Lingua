# TỔNG HỢP HÌNH ẢNH GIAO DIỆN HỆ THỐNG (UI SCREENSHOTS)

## DỰ ÁN: NỀN TẢNG DỊCH THUẬT TÀI LIỆU PDF HỌC THUẬT & TRỢ LÝ AI (PDF-LINGUA)

| Thông tin | Chi tiết |
| :--- | :--- |
| **Tên dự án (EN)** | PDF-Lingua: Academic PDF Translation & AI Research Assistant |
| **Tên dự án (VN)** | Nền tảng Dịch thuật PDF Học thuật & Trợ lý Nghiên cứu AI |
| **Tổng số hình ảnh** | 20 ảnh chụp màn hình (`.png`) |
| **Thư mục lưu ảnh** | `Docs/image-result/image/` |
| **Ngày tổng hợp** | 29/11/2026 |
| **Trạng thái** | Hoàn thành |

---

## Mục Lục

1. [Danh Mục Tổng Hợp Hình Ảnh](#1-danh-mục-tổng-hợp-hình-ảnh)
2. [Chi Tiết Giao Diện Theo Phân Hệ](#2-chi-tiết-giao-diện-theo-phân-hệ)
   - [2.1. Trang Giới Thiệu & Quản Lý Tài Khoản](#21-trang-giới-thiệu--quản-lý-tài-khoản)
   - [2.2. Tải Tệp, Tiến Trình Xử Lý & Không Gian Làm Việc Song Ngữ](#22-tải-tệp-tiến-trình-xử-lý--không-gian-làm-việc-song-ngữ)
   - [2.3. Tính Năng Trí Tuệ Nhân Tạo (AI Summary & AI Copilot)](#23-tính-năng-trí-tuệ-nhân-tạo-ai-summary--ai-copilot)
   - [2.4. Quản Lý Tài Liệu & Lịch Sử Xử Lý](#24-quản-lý-tài-liệu--lịch-sử-xử-lý)
   - [2.5. Gói Dịch Vụ & Thanh Toán Nâng Cấp Pro (VietQR)](#25-gói-dịch-vụ--thanh-toán-nâng-cấp-pro-vietqr)
   - [2.6. Bảng Điều Khiển Quản Trị Hệ Thống (Admin Dashboard)](#26-bảng-điều-khiển-quản-trị-hệ-thống-admin-dashboard)
   - [2.7. Tương Thích Di Động (Responsive) & Đa Ngôn Ngữ (i18n)](#27-tương-thích-di-động-responsive--đa-ngôn-ngữ-i18n)
3. [Ghi Chú Tổng Hợp](#3-ghi-chú-tổng-hợp)

---

## 1. Danh Mục Tổng Hợp Hình Ảnh

| STT | Tệp hình ảnh | Phân hệ | Nội dung chính hiển thị |
| :---: | :--- | :--- | :--- |
| 01 | `01-welcome-page.png` | Giới thiệu | Trang chào mừng (`welcome.html`) với Hero section, CTA và bản xem trước song ngữ |
| 02 | `02-auth-login-register.png` | Tài khoản & Khách | Màn hình ứng dụng ở chế độ Khách (Guest) với nút Đăng nhập / Đăng ký và khu vực tải PDF |
| 03 | `03-account-profile.png` | Tài khoản | Modal Thông tin tài khoản: ảnh đại diện, đổi/xóa ảnh, vai trò Pro, trạng thái và đổi mật khẩu |
| 04 | `04-upload-dropzone.png` | Tải tệp & Cấu hình | Hàng đợi tệp PDF đã chọn, tùy chọn phạm vi trang xử lý và danh sách tài liệu gần đây |
| 05 | `05-processing-progress.png` | Xử lý nền | Modal tiến trình tác vụ nền 4 bước, hiển thị loại PDF (`DIGITAL`), thanh tiến độ và nút Hủy tác vụ |
| 06 | `06-workspace-dual-pane.png` | Không gian dịch | Workspace song ngữ: Xem trước PDF gốc (trái) song song với Bản dịch tiếng Việt (phải) |
| 07 | `07-export-and-retranslate.png` | Xuất file & Dịch lại | Bộ chọn ngôn ngữ đích, nút Dịch lại và menu Tải về (TXT / PDF / DOCX cho Bản dịch, Gốc, Song ngữ, Tóm tắt) |
| 08 | `08-batch-processing.png` | Xử lý hàng loạt | Hàng đợi xử lý đa tệp (3 tệp PDF), thanh tiến độ từng tệp và tổng tiến độ hàng đợi (95%) |
| 09 | `09-ai-summary.png` | Trợ lý AI | Tóm tắt văn bản thông minh (Pro): chọn kiểu tóm tắt, độ dài, hiển thị model (`gpt-5-mini`), số từ và thời gian xử lý |
| 10 | `10-ai-copilot-chat.png` | Trợ lý AI | Giao diện hỏi đáp AI Copilot (Pro VIP) có trích dẫn `[Đoạn 1]`, `[Đoạn 2]`, `[Đoạn 3]` và bộ đếm hạn mức (`14/15 câu hỏi`) |
| 11 | `11-my-documents.png` | Lịch sử & Tài liệu | Danh sách nhật ký xử lý tài liệu (10 bản ghi) kèm thao tác, trạng thái, thời lượng và hành động |
| 12 | `12-document-detail-modal.png` | Tài liệu của tôi | Modal Chi tiết tài liệu hiển thị đủ 7 trường metadata (tên, ID, dung lượng, số trang, ngôn ngữ đích, Quét OCR, ngày tải lên) |
| 13 | `13-processing-history.png` | Lịch sử xử lý | Trang Lịch sử xử lý với bộ lọc trạng thái chỉ gồm 2 trạng thái cuối: `Thành công (SUCCESS)` và `Thất bại (FAILED)` |
| 14 | `14-pricing-plans.png` | Gói dịch vụ | Trang Bảng giá so sánh Gói Miễn Phí (`0đ`), Gói Pro Hàng Tháng (`39.000đ`) và Gói Pro Hàng Năm (`350.000đ`, tiết kiệm 25%) |
| 15 | `15-vietqr-payment-quota.png` | Thanh toán | Modal Nâng cấp tài khoản Pro VIP kèm mã quét VietQR, đếm ngược phiên thanh toán và thông tin chuyển khoản tự động |
| 16 | `16-admin-dashboard.png` | Quản trị Admin | Tổng quan Bảng Điều Khiển Quản Trị Hệ Thống: số lượng tài khoản, tỷ lệ hoạt động, tài liệu, dung lượng và tỷ trọng dịch vụ |
| 17 | `16-admin-dashboard-quan-ly-nguoi-dung.png` | Quản trị Admin | Danh bạ Tài khoản Người dùng: tìm kiếm, lọc vai trò/trạng thái, xem IP & thiết bị gần nhất, Cấp/Hạ Pro và Khóa tài khoản |
| 18 | `16-admin-dashboard-quan-ly-giao-dich.png` | Quản trị Admin | Quản lý Giao dịch & Duyệt nâng cấp Pro (VietQR): tổng doanh thu, số đơn chờ duyệt, thao tác Hoàn tất / Từ chối |
| 19 | `17-mobile-responsive.png` | Responsive | Giao diện hiển thị trên màn hình di động với thanh điều hướng thu gọn (menu hamburger), căn chỉnh gọn và chân trang rõ ràng |
| 20 | `18-english-i18n.png` | Đa ngôn ngữ | Toàn bộ giao diện chuyển đổi sang tiếng Anh (`EN`) từ thanh điều hướng, menu sidebar, dropzone cho tới huy hiệu Pro |

---

## 2. Chi Tiết Giao Diện Theo Phân Hệ

### 2.1. Trang Giới Thiệu & Quản Lý Tài Khoản

#### 1. Trang chào mừng (`01-welcome-page.png`)
- Hiển thị thanh điều hướng trên cùng với logo **PDF-Lingua**, các mục `Trang chủ`, `Tính năng`, `Quy trình`, `Bảng giá`, nút `Đăng nhập`, `Bắt đầu miễn phí` và công tắc chuyển ngôn ngữ `VI / EN`.
- Phần Hero giới thiệu định vị sản phẩm **"Dịch Thuật PDF Song Ngữ Thông Minh & Trợ Lý AI Chuyên Sâu"** cùng 2 nút kêu gọi hành động (`Bắt đầu miễn phí ngay`, `Xem bản dịch mẫu`) và khu vực minh họa trực tiếp khung đối chiếu văn bản gốc - bản dịch.

![Trang chào mừng PDF-Lingua](./image/01-welcome-page.png)

#### 2. Giao diện Khách vãng lai & Khu vực Đăng nhập / Đăng ký (`02-auth-login-register.png`)
- Trạng thái truy cập ban đầu khi chưa đăng nhập (`Khách`): thanh trên cùng cung cấp nút `Đăng nhập` và `Đăng ký`, thanh bên trái hiển thị gợi ý đăng nhập để lưu lịch sử tài liệu.
- Khu vực trung tâm giới thiệu 4 năng lực cốt lõi (dịch song ngữ giữ định dạng, OCR tài liệu scan, AI Copilot trích dẫn số trang, tóm tắt nhanh) cùng khung kéo thả tệp PDF giới hạn `20 MB / 100 trang` cho gói miễn phí.

![Giao diện Khách và Đăng nhập Đăng ký](./image/02-auth-login-register.png)

#### 3. Modal Thông tin tài khoản (`03-account-profile.png`)
- Cho phép xem và quản lý hồ sơ cá nhân: ảnh đại diện kèm nút `Đổi ảnh` / `Xóa ảnh`, họ và tên (có nút `Chỉnh sửa`), địa chỉ email, huy hiệu gói tài khoản (`Người dùng Pro`), trạng thái `Hoạt động` và nút `Đổi mật khẩu`.

![Modal Thông tin tài khoản](./image/03-account-profile.png)

---

### 2.2. Tải Tệp, Tiến Trình Xử Lý & Không Gian Làm Việc Song Ngữ

#### 4. Khu vực tải tệp PDF & Chọn phạm vi trang (`04-upload-dropzone.png`)
- Hiển thị hàng đợi tệp đã chọn (`Báo cáo tài chính quý 1 _đặc biệt_.pdf - 70.15 KB - Sẵn sàng`), hỗ trợ `+ Thêm tệp` hoặc `Xóa tất cả`.
- Tích hợp bộ chọn **Phạm vi trang xử lý** (`Toàn bộ tài liệu` hoặc `Chọn trang cụ thể` với các nút chọn nhanh `Trang đầu`, `5 trang đầu`, `Trang 1-10`) cùng danh sách `Tài liệu gần đây` ở sidebar.

![Khu vực tải tệp và chọn trang](./image/04-upload-dropzone.png)

#### 5. Modal tiến trình xử lý nền 4 giai đoạn (`05-processing-progress.png`)
- Hiển thị nhãn `TÁC VỤ NỀN`, nút thu gọn, phân loại tự động tài liệu (`DIGITAL - 13 trang`), thanh tiến độ trực quan và 4 bước tuần tự:
  1. Tải tệp PDF lên máy chủ
  2. Phân tích văn bản PDF (Kiểm tra OCR)
  3. Dịch thuật văn bản đa ngôn ngữ
  4. Hoàn tất & Chuẩn bị không gian làm việc
- Có nút **`Hủy tác vụ`** ở cuối modal cho phép dừng xử lý bất kỳ lúc nào.

![Modal tiến trình xử lý tài liệu](./image/05-processing-progress.png)

#### 6. Không gian làm việc song ngữ (`06-workspace-dual-pane.png`)
- Bố cục 2 cột trực quan hỗ trợ chế độ `Toàn bộ trang` và `Theo từng trang`:
  - **Cột trái (`Xem trước PDF`)**: Hiển thị trang PDF gốc kèm điều hướng trang (`Trang 2 / 13`), phóng to/thu nhỏ (`100%`) và `Vừa khung`.
  - **Cột phải (`Bản dịch`)**: Hiển thị nội dung đã dịch kèm thống kê số từ/ký tự (`1,274 từ / 5,615 ký tự`) và nút `Sao chép`.

![Không gian làm việc song ngữ](./image/06-workspace-dual-pane.png)

#### 7. Dịch lại & Menu xuất kết quả đa định dạng (`07-export-and-retranslate.png`)
- Thanh công cụ cho phép chọn lại ngôn ngữ đích (`Tiếng Việt (vi)`), nhấn `Dịch lại` và mở menu **`Tải về`** hỗ trợ 3 định dạng (`TXT`, `PDF`, `DOCX` cho Pro) theo 4 nhóm nội dung: **Bản dịch**, **Văn bản gốc**, **Bản dịch song ngữ** và **Bản tóm tắt**.

![Menu xuất kết quả và dịch lại](./image/07-export-and-retranslate.png)

#### 8. Xử lý hàng loạt nhiều tệp (`08-batch-processing.png`)
- Hiển thị **Hàng đợi tệp (3 tệp)** đang xử lý tuần tự cả PDF số lẫn PDF scan (`01_tai_lieu_digital_12_trang.pdf`, `02_tai_lieu_scan_2_trang.pdf`, `Báo cáo tài chính quý 1 _đặc biệt_.pdf`).
- Cập nhật chi tiết phần trăm từng tệp (`100%`, `85%`) và thanh tổng tiến độ hàng đợi (`2 / 3 hoàn thành - 95%`).

![Giao diện xử lý hàng loạt](./image/08-batch-processing.png)

---

### 2.3. Tính Năng Trí Tuệ Nhân Tạo (AI Summary & AI Copilot)

#### 9. Tóm tắt văn bản thông minh (`09-ai-summary.png`)
- Hỗ trợ tùy chọn `Kiểu tóm tắt` (`Ý chính`, ...) và `Độ dài` (`Dài 400 - 600 từ`, ...), kèm nút `Bắt đầu tóm tắt` và `Sao chép tóm tắt`.
- Kết quả hiển thị rõ thông số kỹ thuật: mô hình xử lý (`gpt-5-mini`), kiểu tóm tắt, số lượng từ (`147 từ`), thời gian phản hồi (`1942ms`) và các gạch đầu dòng cô đọng.

![Tóm tắt văn bản thông minh AI Summary](./image/09-ai-summary.png)

#### 10. Trợ lý hỏi đáp tài liệu AI Copilot (`10-ai-copilot-chat.png`)
- Giao diện hội thoại gắn ngữ cảnh trực tiếp với tệp đang mở (`02_tai_lieu_scan_2_trang.pdf`), hiển thị huy hiệu `PRO VIP`, trạng thái sẵn sàng và hạn mức sử dụng trong ngày (`14/15 câu hỏi`, giới hạn `15 câu/ngày`).
- Câu trả lời của AI kèm các thẻ trích dẫn nguồn trực tiếp (`Đoạn 1`, `Đoạn 2`, `Đoạn 3`) giúp người dùng đối chiếu nhanh với nội dung gốc.

![Trợ lý hỏi đáp AI Copilot](./image/10-ai-copilot-chat.png)

---

### 2.4. Quản Lý Tài Liệu & Lịch Sử Xử Lý

#### 11. Danh sách nhật ký xử lý tài liệu (`11-my-documents.png`)
- Hiển thị danh sách bản ghi (`10 bản ghi`) bao gồm tên tài liệu, loại thao tác (`Trích xuất`, `Tóm tắt`, `Dịch thuật`), trạng thái (`Thành công`), thời gian xử lý (`532 ms` đến `14.75s`), thời điểm thực hiện và các nút `Chi tiết`, `Xóa`, `Dọn dẹp lịch sử`.

![Danh sách nhật ký xử lý tài liệu](./image/11-my-documents.png)

#### 12. Modal Chi tiết tài liệu (`12-document-detail-modal.png`)
- Trình bày đầy đủ 7 trường thông tin kỹ thuật của tài liệu đã lưu: `Tên tài liệu`, `ID tài liệu (#237)`, `Dung lượng (193.8 KB)`, `Số trang (2 trang)`, `Ngôn ngữ đích (Tiếng Việt (vi))`, `Trạng thái OCR (Quét OCR)` và `Ngày tải lên (29/11/2026)`.
- Cung cấp trực tiếp các nút hành động: `Xóa tài liệu`, `Đóng` và `Tải xuống PDF`.

![Modal Chi tiết tài liệu](./image/12-document-detail-modal.png)

#### 13. Trang Lịch sử xử lý & Bộ lọc trạng thái (`13-processing-history.png`)
- Thể hiện đầy đủ bộ công cụ tra cứu: lọc theo loại thao tác, tìm kiếm theo tên tài liệu và bộ lọc trạng thái chỉ hiển thị 2 trạng thái cuối chuẩn hóa gồm **`Thành công (SUCCESS)`** và **`Thất bại (FAILED)`** (không còn trạng thái `PENDING`).

![Trang Lịch sử xử lý và bộ lọc trạng thái](./image/13-processing-history.png)

---

### 2.5. Gói Dịch Vụ & Thanh Toán Nâng Cấp Pro (VietQR)

#### 14. Trang Bảng giá gói dịch vụ (`14-pricing-plans.png`)
- Hiển thị biểu ngữ trạng thái gói đang sử dụng (`Gói Pro Hàng Năm - Còn 2324 ngày`, nút `Hủy gia hạn tự động`).
- So sánh trực quan 3 lựa chọn:
  - **Gói Miễn Phí (`0đ / vĩnh viễn`)**: tối đa `20 MB / tệp`, `100 trang`, lưu 5 tài liệu gần đây, xuất TXT & PDF.
  - **Gói Pro Hàng Tháng (`39.000đ / tháng`)**: tối đa `100 MB / tệp`, `500 trang`, mở khóa AI Copilot, AI Summary, Fast-track Worker, kho lưu trữ không giới hạn và xuất Word (`.docx`).
  - **Gói Pro Hàng Năm (`350.000đ / năm`)**: đầy đủ quyền lợi Pro, `TIẾT KIỆM 25%` (tương đương `~29.100đ / tháng`).

![Bảng giá gói dịch vụ](./image/14-pricing-plans.png)

#### 15. Modal Nâng cấp Tài khoản Pro VIP qua VietQR (`15-vietqr-payment-quota.png`)
- Cột trái cho phép chuyển đổi chu kỳ thanh toán (`Theo tháng 39.000đ` / `Theo năm 350.000đ`), hiển thị tóm tắt hạn mức mở khóa (`100 MB / 500 trang`), ngày hiệu lực dự kiến và tổng tiền thanh toán.
- Cột phải hiển thị trạng thái chờ thanh toán kèm đồng hồ đếm ngược (`14:55`), mã **VietQR** động, thông tin ngân hàng, nút sao chép nhanh số tài khoản / số tiền / nội dung chuyển khoản (`SUB 7 58046 94`), nút `Tôi đã chuyển khoản` và nút `Giả lập thanh toán thành công` phục vụ kiểm thử.

![Modal thanh toán nâng cấp Pro VietQR](./image/15-vietqr-payment-quota.png)

---

### 2.6. Bảng Điều Khiển Quản Trị Hệ Thống (Admin Dashboard)

#### 16. Tổng quan Bảng Điều Khiển Quản Trị (`16-admin-dashboard.png`)
- Thống kê theo thời gian thực các chỉ số cốt lõi của hệ thống:
  - **Cộng đồng người dùng**: `11 tài khoản` (`Free: 7`, `Pro: 3`, `Quản trị viên: 1`).
  - **Tỷ lệ hoạt động**: `82%` (`Hoạt động: 9`, `Đã khóa: 2`).
  - **Tài liệu đã lưu**: `234 hồ sơ` và **Dung lượng máy chủ**: `565.24 MB`.
  - **Phân bố mức độ sử dụng dịch vụ** (`251 lượt`): Trích xuất văn bản (`2%`), Dịch thuật tài liệu (`86%`), Tóm tắt AI (`4%`) và Trợ lý AI Copilot (`8%`).

![Tổng quan Bảng Điều Khiển Quản Trị Hệ Thống](./image/16-admin-dashboard.png)

#### 17. Quản lý Danh bạ Tài khoản Người dùng (`16-admin-dashboard-quan-ly-nguoi-dung.png`)
- Bảng quản trị chi tiết từng tài khoản gồm ID, họ tên/email, vai trò (`Người dùng Free`, `Pro`, `Quản trị viên`), trạng thái hoạt động, số tệp tài liệu, `IP & Thiết bị gần nhất` (có nút `Xem IP`), ngày tham gia.
- Hỗ trợ tìm kiếm theo tên/email, lọc theo vai trò/trạng thái và thao tác nhanh `Cấp Pro` / `Hạ Miễn phí`, `Khóa` tài khoản (bảo vệ tài khoản quản trị viên hiện tại).

![Quản lý tài khoản người dùng Admin](./image/16-admin-dashboard-quan-ly-nguoi-dung.png)

#### 18. Quản lý Giao dịch & Duyệt nâng cấp Pro (`16-admin-dashboard-quan-ly-giao-dich.png`)
- Hiển thị tổng doanh thu (`3.436.000đ`), số lượng đơn chờ duyệt (`Chờ duyệt: 19`), thanh tìm kiếm mã giao dịch / email / nội dung chuyển khoản và bộ lọc trạng thái.
- Bảng danh sách giao dịch VietQR thể hiện mã GD, người dùng, gói cước, số tiền, trạng thái (`Chờ duyệt`, `Đã xử lý`), thời gian và nút duyệt `Hoàn tất` / `Từ chối`.

![Quản lý giao dịch VietQR Admin](./image/16-admin-dashboard-quan-ly-giao-dich.png)

---

### 2.7. Tương Thích Di Động (Responsive) & Đa Ngôn Ngữ (i18n)

#### 19. Giao diện tương thích thiết bị di động (`17-mobile-responsive.png`)
- Bố cục tự động co giãn chuẩn xác trên khung hình điện thoại: thanh sidebar thu gọn thành nút menu hamburger ở góc trên bên trái, logo thương hiệu, nút `Đăng nhập` / `Đăng ký`, công tắc `VI / EN`, phần nội dung chính căn giữa rõ ràng và chân trang không bị tràn lề ngang.

![Giao diện tương thích thiết bị di động](./image/17-mobile-responsive.png)

#### 20. Giao diện chuyển đổi đa ngôn ngữ tiếng Anh (`18-english-i18n.png`)
- Khi chuyển công tắc sang **`EN`**, toàn bộ hệ thống tự động đồng bộ sang tiếng Anh: thanh sidebar (`Upload PDF`, `Home`, `Translate`, `Documents`, `History`, `Ask AI`, `AI Summary`, `Pricing`, `Recent Documents`), tiêu đề chính, khung kéo thả (`Drag & drop your PDF file here`, `Choose PDF File`), nhãn hạn mức `PRO Max 100 MB, up to 500 pages / file` và chân trang (`Terms`, `Privacy`, `Contact`).

![Giao diện đa ngôn ngữ tiếng Anh](./image/18-english-i18n.png)

---

## 3. Ghi Chú Tổng Hợp

- **Môi trường chụp ảnh**: Chạy trực tiếp trên giao diện Frontend (`Code/frontend/welcome.html` và `Code/frontend/index.html`) kết nối Backend FastAPI cục bộ với dữ liệu kiểm thử mẫu.
- **Chuẩn đường dẫn Markdown**: Toàn bộ ảnh sử dụng đường dẫn tương đối `./image/<ten-file>.png` để hiển thị trực tiếp trên GitHub, VS Code Markdown Preview và thuận tiện trích xuất sang báo cáo Word / slide PowerPoint.
- **Lưu ý rà soát nhỏ trước khi đóng gói báo cáo**:
  - Tệp `02-auth-login-register.png` hiện đang chụp màn hình chính ở chế độ Khách (có nút Đăng nhập / Đăng ký); nếu muốn bổ sung thêm form nhập liệu Đăng nhập / Đăng ký, có thể chụp riêng modal đăng nhập.
  - Tệp `11-my-documents.png` hiện đang chụp trang Lịch sử xử lý (tương tự `13-processing-history.png`); nếu cần minh họa riêng bảng danh sách **Tài liệu của tôi**, có thể thay thế ảnh này bằng màn hình mục `Tài liệu` trên sidebar.
