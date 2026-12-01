# BẢNG GIÁ GÓI DỊCH VỤ & SO SÁNH QUYỀN LỢI (PRICING PLANS SPECIFICATION)

## DỰ ÁN: NỀN TẢNG DỊCH THUẬT TÀI LIỆU PDF HỌC THUẬT & TRỢ LÝ AI (PDF-LINGUA)

| Thông tin | Chi tiết |
|---|---|
| **Tên dự án (EN)** | PDF-Lingua: Academic PDF Translation & AI Research Assistant |
| **Tên dự án (VN)** | Nền tảng Dịch thuật PDF Học thuật & Trợ lý Nghiên cứu AI |
| **Loại tài liệu** | Pricing Plans & Tier Comparison |
| **Viết tắt** | PDF-Lingua |
| **Phiên bản tài liệu** | 2.0 |
| **Ngày tạo** | 10/11/2026 |
| **Ngày chỉnh sửa lần cuối** | 02/12/2026 |
| **Trạng thái** | Hoàn thành (Release) |

---

## 1. Tổng Quan Về Mô Hình Gói Cước

PDF-Lingua vận hành theo mô hình Freemium 3 phân hạng (**Free**, **Pro**, **Ultra**) kết hợp đăng ký gói cước linh hoạt (Subscription), tối ưu cho từng nhóm đối tượng:
- **Học sinh, sinh viên và người dùng cá nhân (Free)**: Nhu cầu đọc hiểu, dịch thuật tài liệu giáo trình và bài báo ngắn hàng ngày mà không mất phí.
- **Nghiên cứu sinh, giảng viên và chuyên gia (Pro)**: Cần xử lý các tài liệu chuyên ngành dung lượng lớn (tối đa 100 MB, 300 trang), tương tác với Trợ lý AI Copilot (15 câu/ngày) và xuất định dạng Microsoft Word (`.docx`).
- **Nhóm nghiên cứu, tổ chức và người dùng chuyên sâu (Ultra)**: Xử lý tài liệu cỡ lớn (tối đa 300 MB, 1000 trang), hàng đợi ưu tiên cao nhất, 50 câu AI Copilot/ngày, tóm tắt theo chương, Deep RAG và lưu trữ lên tới 10 GB.

### 1.1. Bảng Giá & Chu Kỳ Thanh Toán

| Gói Cước | Chu Kỳ | Giá Niêm Yết | Giá Thực Tế | Mức Tiết Kiệm | Ghi Chú |
|---|---|---|---|---|---|
| **Gói Miễn Phí (Free)** | Vĩnh viễn | 0đ | **0đ** | - | Mặc định khi đăng ký tài khoản mới, không yêu cầu thẻ ngân hàng |
| **Gói Pro Hàng Tháng** | 30 ngày | 39.000đ | **39.000đ / tháng** | - | Phù hợp nhu cầu ngắn hạn theo mùa học tập / dự án |
| **Gói Pro Hàng Năm** | 365 ngày | 468.000đ | **350.000đ / năm** | **Tiết kiệm 25%** | Tương đương ~29.167đ / tháng |
| **Gói Ultra Hàng Tháng** | 30 ngày | 99.000đ | **99.000đ / tháng** | - | Dành cho tài liệu siêu lớn, batch 20 tệp và AI chuyên sâu |
| **Gói Ultra Hàng Năm** | 365 ngày | 1.188.000đ | **900.000đ / năm** | **Tiết kiệm 24%** | Tương đương 75.000đ / tháng |

### 1.2. Phương Thức Thanh Toán VietQR Tự Động
- **Cổng thanh toán**: Tích hợp mã chuẩn **VietQR (Napas247)** ngân hàng số 24/7.
- **Nội dung chuyển khoản**: Mỗi phiên thanh toán khởi tạo mã giao dịch duy nhất dạng `TX-XXXXXXXX` để đối soát tự động.
- **Kích hoạt tức thì**: Hệ thống tự động kiểm tra và nâng hạng tài khoản lên vai trò `pro` hoặc `ultra` ngay khi nhận tín hiệu chuyển khoản thành công, không cần tải lại trang.

---

## 2. Bảng So Sánh Quyền Lợi Chi Tiết (Free vs Pro vs Ultra)

Hệ thống quyền lợi được phân chia thành 3 nhóm năng lực cốt lõi (Capability Clusters) đồng bộ với giao diện ứng dụng:

### 2.1. Nhóm 1: Năng Lực Xử Lý Tài Liệu & OCR (Document Processing & OCR)

| Tiêu Chí / Tính Năng | Gói Free | Gói Pro | Gói Ultra | Chi Tiết Kỹ Thuật |
|---|:---:|:---:|:---:|---|
| **Dung lượng tệp PDF tối đa** | **10 MB / tệp** | **100 MB / tệp** | **300 MB / tệp** | Hỗ trợ tải luận văn, giáo trình scan độ phân giải cao |
| **Giới hạn số trang OCR / dịch** | **20 trang / tệp** | **300 trang / tệp** | **1000 trang / tệp** | Nhận dạng ký tự quang học qua Tesseract OCR trên tài liệu scan |
| **Xử lý hàng loạt (Batch)** | **1 tệp / lượt** | **5 tệp / lượt** | **20 tệp / lượt** | Hỗ trợ tải nén kết quả hàng loạt `.zip` |
| **Tốc độ hàng đợi xử lý** | Tiêu chuẩn | **Ưu tiên (Fast-track)** | **Ưu tiên tối đa (Ultra Priority)** | Định tuyến tới worker ưu tiên, giảm thời gian chờ đợi |
| **Trích xuất & Dịch song ngữ** | ✅ Hỗ trợ | ✅ Hỗ trợ | ✅ Hỗ trợ | Giữ nguyên cấu trúc trang, dịch thuật 2 cột song ngữ trực quan |

### 2.2. Nhóm 2: Trợ Lý AI & Dịch Thuật (AI Copilot & Summarization)

| Tiêu Chí / Tính Năng | Gói Free | Gói Pro | Gói Ultra | Chi Tiết Kỹ Thuật |
|---|:---:|:---:|:---:|---|
| **Trợ lý hỏi đáp AI Copilot** | ❌ **Không có** | **15 câu / ngày** | **50 câu / ngày** | Hỏi đáp ngữ cảnh tài liệu kèm trích dẫn trang và Deep RAG |
| **Tóm tắt văn bản AI Summary** | ❌ **Không có** | **Theo từng tài liệu** | **Theo chương + Deep RAG** | Tổng thuật nội dung chính bằng Map-Reduce |
| **Trích xuất bảng thuật ngữ (Glossary)** | ❌ Không hỗ trợ | ✅ **Theo tài liệu** | ✅ **Tái sử dụng** | Tự động lập bảng thuật ngữ chuyên ngành đối chiếu song ngữ |
| **Định dạng tải xuống bản dịch** | **PDF, TXT** | **PDF, Word (.docx), TXT** | **PDF, Word (.docx), TXT** | Pro và Ultra hỗ trợ tải về tệp Word giữ định dạng |
| **Ngôn ngữ đích hỗ trợ** | Đa ngôn ngữ | Đa ngôn ngữ | Đa ngôn ngữ | Tiếng Việt, Anh, Pháp, Đức, Trung, Nhật, Hàn và hơn 30 ngôn ngữ |

### 2.3. Nhóm 3: Lưu Trữ & Đặc Quyền Hồ Sơ (Storage & VIP Identity)

| Tiêu Chí / Tính Năng | Gói Free | Gói Pro | Gói Ultra | Chi Tiết Kỹ Thuật |
|---|:---:|:---:|:---:|---|
| **Kho lưu trữ tài liệu cá nhân** | **3 tệp (50 MB / 7 ngày)** | **50 tệp (2 GB)** | **Không giới hạn số tệp (10 GB)** | Lưu trữ cô lập theo người dùng, tra cứu lại bất cứ lúc nào |
| **Huy hiệu nhận diện tài khoản** | Pill Free | **Huy hiệu Pro VIP** | **Huy hiệu Ultra VIP** | Hiển thị đồng bộ trên thanh Sidebar, Header và Profile Modal |
| **Nhật ký lịch sử xử lý** | Lưu 30 ngày | Lưu 30 ngày | Lưu 30 ngày | Tra cứu trạng thái, chỉnh sửa từng trang và tải lại tệp tin |
| **Chính sách quản lý & Hủy gia hạn** | Mặc định | **Hủy bất cứ lúc nào** | **Hủy bất cứ lúc nào** | Người dùng chủ động hủy gói trong phần Quản lý gói cước |
| **Hỗ trợ kỹ thuật** | Hỗ trợ cộng đồng | **Ưu tiên 24/7** | **Ưu tiên cao nhất** | Giải quyết sự cố và phản hồi yêu cầu qua kênh ưu tiên |

---

## 3. Kiến Trúc Đồng Bộ Giữa Giao Diện & Cơ Sở Dữ Liệu

Mọi quy chuẩn hạn mức trên được bảo toàn tính nhất quán đa tầng:
1. **Frontend UI ([`Code/frontend/index.html`](file:///c:/University%20Coding%20Project/PDF-Lingua/Code/frontend/index.html), [`Code/frontend/js/pricing.js`](file:///c:/University%20Coding%20Project/PDF-Lingua/Code/frontend/js/pricing.js))**: Hiển thị ma trận 3 cột Free / Pro / Ultra minh bạch, tự động cập nhật mức giá và số ngày sử dụng khi chuyển đổi chu kỳ tháng/năm.
2. **Frontend Validation ([`Code/frontend/js/app.js`](file:///c:/University%20Coding%20Project/PDF-Lingua/Code/frontend/js/app.js))**: Kiểm tra dung lượng tệp tải lên (10 MB cho Free/Guest, 100 MB cho Pro, 300 MB cho Ultra) ngay tại Dropzone để thông báo kịp thời.
3. **Backend Service ([`Code/backend/app/services/subscription_service.py`](file:///c:/University%20Coding%20Project/PDF-Lingua/Code/backend/app/services/subscription_service.py), [`Code/backend/app/core/config.py`](file:///c:/University%20Coding%20Project/PDF-Lingua/Code/backend/app/core/config.py))**: Quản lý vòng đời đăng ký, đối soát mã VietQR và phân quyền truy cập API theo vai trò người dùng (`free` / `pro` / `ultra` / `admin`).

