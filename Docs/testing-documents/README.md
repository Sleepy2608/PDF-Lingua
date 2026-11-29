# KẾ HOẠCH & BÁO CÁO KẾT QUẢ KIỂM THỬ PHẦN MỀM (TEST PLAN & RESULTS)

## DỰ ÁN: NỀN TẢNG DỊCH THUẬT TÀI LIỆU PDF HỌC THUẬT & TRỢ LÝ AI (PDF-LINGUA)

| Thông tin | Chi tiết |
| :--- | :--- |
| **Tên dự án (EN)** | PDF-Lingua: Academic PDF Translation & AI Research Assistant |
| **Tên dự án (VN)** | Nền tảng Dịch thuật PDF Học thuật & Trợ lý Nghiên cứu AI |
| **Loại tài liệu** | Test Plan & Verification Report |
| **Viết tắt** | PDF-Lingua |
| **Phiên bản tài liệu** | 1.3 |
| **Ngày tạo** | 15/09/2026 |
| **Ngày chỉnh sửa lần cuối** | 29/11/2026 |
| **Tệp kịch bản kiểm thử chi tiết** | [`TestCase-PDF-Lingua.xlsx`](./TestCase-PDF-Lingua.xlsx) (36 System Test Cases kèm 36 sheet ảnh minh chứng `TC1` - `TC36`) |
| **Trạng thái** | Hoàn thành (Release - 100% PASS) |

---

## 1. Chiến Lược Kiểm Thử (Testing Strategy)

Hệ thống áp dụng mô hình Kim tự tháp kiểm thử (Test Pyramid) kết hợp kiểm thử tự động CI/CD và kiểm thử hệ thống đầu-cuối (System E2E) có ảnh minh chứng:

```mermaid
flowchart TD
    E2E["1. Kiểm thử Hệ thống & E2E (36 Manual System Test Cases - TestCase-PDF-Lingua.xlsx)"]
    INT["2. Kiểm thử Tích hợp & Bảo mật (Security Matrix, RBAC, API Endpoints, Responsive CDP)"]
    UNIT["3. Kiểm thử Đơn vị Tự động (Pytest Backend + 32 Node.js Frontend Suites)"]

    UNIT --> INT
    INT --> E2E
```

- **Tiêu chí chấp nhận (Pass Criteria)**: 100% test suites tự động và 100% System Test Cases (36/36) đều đạt trạng thái **PASS** trước khi bàn giao.
- **Môi trường cách ly**: Cơ sở dữ liệu SQLite in-memory hoặc tệp tạm thời riêng biệt (`ci_test.db`), thư mục lưu trữ tạm thời độc lập (`tmp_path`) được dọn dẹp sạch sau mỗi bài test.

---

## 2. Báo Cáo Kết Quả Kiểm Thử Hệ Thống (Manual System Test Cases - 36/36 PASS)

Toàn bộ kết quả kiểm thử chức năng đầu-cuối trên giao diện thực tế và API được tổng hợp từ tệp [`TestCase-PDF-Lingua.xlsx`](./TestCase-PDF-Lingua.xlsx) (gồm sheet tổng hợp `Test Cases` và 36 sheet ảnh minh chứng chi tiết từ `TC1` đến `TC36`).

### 2.1. Tổng Quan Kết Quả Theo 9 Nhóm Chức Năng

| STT | Nhóm Chức Năng | Phạm Vi Mã TC | Tổng Số TC | Pass | Fail | Chưa Test | Tỷ Lệ Đạt |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 1 | Authentication & Account Management | `TC1` - `TC5` | 5 | 5 | 0 | 0 | **100%** |
| 2 | PDF Upload, Validation & Role Limits | `TC6` - `TC10` | 5 | 5 | 0 | 0 | **100%** |
| 3 | Extraction, OCR, Page Selection & Translation | `TC11` - `TC15` | 5 | 5 | 0 | 0 | **100%** |
| 4 | Workspace Viewer & Multi-Target Export | `TC16` - `TC20` | 5 | 5 | 0 | 0 | **100%** |
| 5 | Batch Processing & ZIP Download | `TC21` - `TC23` | 3 | 3 | 0 | 0 | **100%** |
| 6 | AI Intelligence: AI Summary & AI Copilot (Pro VIP) | `TC24` - `TC27` | 4 | 4 | 0 | 0 | **100%** |
| 7 | Pricing, VietQR Checkout, Quota & Billing | `TC28` - `TC31` | 4 | 4 | 0 | 0 | **100%** |
| 8 | Documents, Processing History & Search/Filter | `TC32` - `TC34` | 3 | 3 | 0 | 0 | **100%** |
| 9 | Administration & Interface (i18n) | `TC35` - `TC36` | 2 | 2 | 0 | 0 | **100%** |
| | **TỔNG CỘNG** | **`TC1` - `TC36`** | **36** | **36** | **0** | **0** | **100%** |

### 2.2. Danh Sách Chi Tiết 36 Test Cases

#### Nhóm 1: Authentication & Account Management (Đăng ký, đăng nhập, hồ sơ, đổi mật khẩu, đăng xuất)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC1` | Register new account successfully | Đăng ký tài khoản mới thành công với vai trò mặc định là Free | Trả về HTTP 201, tạo tài khoản `role = Free`, hiển thị thông báo thành công và cho phép đăng nhập | Sheet `TC1` | **PASS** |
| `TC2` | Register with duplicate email or invalid input | Chặn đăng ký khi email đã tồn tại, sai định dạng hoặc mật khẩu yếu | Từ chối đăng ký (HTTP 400/409), hiển thị thông báo lỗi cụ thể tại trường tương ứng, không tạo bản ghi mới | Sheet `TC2` | **PASS** |
| `TC3` | Login with valid & invalid credentials | Đăng nhập đúng tài khoản và chặn khi nhập sai mật khẩu hoặc tài khoản bị khóa | Case 1: HTTP 200, cấp JWT Token, hiển thị tên & badge vai trò; Case 2: HTTP 401/403 kèm thông báo lỗi | Sheet `TC3` | **PASS** |
| `TC4` | Update profile name and upload avatar | Cập nhật họ tên, tải lên/cắt ảnh đại diện hợp lệ và chặn ảnh > 2MB hoặc sai định dạng | Tên và Avatar mới lưu thành công, đồng bộ trên Header & Modal sau F5; ảnh > 2MB hoặc sai định dạng bị từ chối | Sheet `TC4` | **PASS** |
| `TC5` | Change password and logout session | Đổi mật khẩu thành công và đăng xuất an toàn (reset hạn mức về Guest) | Đăng nhập lại bằng mật khẩu mới thành công; khi đăng xuất xóa sạch token, hủy chọn file > 20MB và đưa Dropzone về 20MB / 100 trang | Sheet `TC5` | **PASS** |

#### Nhóm 2: PDF Upload, Validation & Role Limits (Tải tệp PDF, kiểm tra định dạng & giới hạn Free vs Pro)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC6` | Upload valid PDF within Free limit | Tải lên tệp PDF hợp lệ trong hạn mức Free (<= 20MB, <= 100 trang) | Dropzone hiển thị giới hạn 20MB / 100 trang; tệp được chấp nhận kèm tên và dung lượng chính xác | Sheet `TC6` | **PASS** |
| `TC7` | Reject non-PDF or spoofed PDF file | Từ chối tệp không phải PDF hoặc tệp đổi đuôi giả mạo `.pdf` (sai Magic Bytes `%PDF-`) | Case 1: Chặn ngay ở Client với cảnh báo định dạng; Case 2: Backend kiểm tra Magic Bytes và trả về HTTP 400 | Sheet `TC7` | **PASS** |
| `TC8` | Reject PDF exceeding 20MB (Free tier) | Chặn tải tệp PDF vượt quá 20MB đối với tài khoản Free | Client từ chối chọn tệp kèm thông báo vượt 20MB; gọi trực tiếp API Backend trả về HTTP 413 | Sheet `TC8` | **PASS** |
| `TC9` | Reject PDF exceeding 100 pages (Free tier) | Chặn xử lý toàn bộ tài liệu PDF vượt quá 100 trang đối với tài khoản Free | Backend từ chối xử lý với HTTP 413 và hiển thị thông báo vượt giới hạn 100 trang của gói Free | Sheet `TC9` | **PASS** |
| `TC10` | Enforce Pro limits (100MB & 500 pages) | Tài khoản Pro xử lý tệp lớn (21MB - 100MB, 101 - 500 trang); chặn tệp > 100MB hoặc > 500 trang | Dropzone hiện badge PRO (100MB / 500 trang); tệp trong ngưỡng xử lý thành công; tệp vượt ngưỡng bị chặn (HTTP 413) | Sheet `TC10` | **PASS** |

#### Nhóm 3: Extraction, OCR, Page Selection & Translation (Trích xuất, OCR, chọn trang, dịch song ngữ)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC11` | Extract & translate standard text PDF | Trích xuất văn bản và dịch tài liệu PDF text thông thường sang ngôn ngữ đích | Trích xuất chính xác văn bản gốc, dịch sang Tiếng Việt mượt mà và hiển thị đầy đủ trên Workspace | Sheet `TC11` | **PASS** |
| `TC12` | OCR & translate scanned image PDF | Tự động nhận diện PDF dạng scan/ảnh, chạy OCR (Hybrid Fast Path) và dịch | Tự kích hoạt OCR (`is_ocr_used = true`), trích xuất văn bản từ ảnh scan và trả về bản dịch tương ứng | Sheet `TC12` | **PASS** |
| `TC13` | Selective page range processing | Chọn dải trang cụ thể (VD: `1-3, 5`) và bắt lỗi cú pháp sai (VD: `abc`, `999`) | Dải trang hợp lệ chỉ xử lý đúng trang đã chọn (vượt giới hạn tổng trang nếu số trang chọn <= hạn mức); cú pháp sai báo HTTP 400 | Sheet `TC13` | **PASS** |
| `TC14` | Retranslate document on Workspace | Dịch lại văn bản đã trích xuất sang ngôn ngữ đích khác ngay trên Workspace | Gọi `POST /api/process/retranslate` thành công, cập nhật bản dịch sang ngôn ngữ mới, giữ nguyên văn bản gốc | Sheet `TC14` | **PASS** |
| `TC15` | Background job SSE progress & cancel | Theo dõi tiến độ xử lý nền thời gian thực qua SSE và hủy tác vụ đang chạy | Thanh tiến độ & trạng thái cập nhật theo thời gian thực (SSE); khi bấm Hủy, job chuyển sang `CANCELLED` và giải phóng tài nguyên | Sheet `TC15` | **PASS** |

#### Nhóm 4: Workspace Viewer & Multi-Target Export (Xem song ngữ, xem trước PDF & xuất tệp)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC16` | Split View, PDF preview & copy text | Chuyển chế độ Split View, xem trước PDF gốc và sao chép văn bản | Hiển thị trực quan PDF gốc song song bản dịch; nút Copy sao chép chính xác vào Clipboard kèm toast xác nhận | Sheet `TC16` | **PASS** |
| `TC17` | Export TXT & PDF (Original, Translated, Bilingual) | Xuất tệp TXT và PDF cho 3 nhóm: Văn bản gốc, Bản dịch và Song ngữ | Tải thành công 6 tệp hậu tố chuẩn (`_goc`, `_dich`, `_songngu`); nội dung tiếng Việt hiển thị chuẩn không lỗi font | Sheet `TC17` | **PASS** |
| `TC18` | Block Word (.docx) export for Free tier | Chặn xuất tệp Microsoft Word (`.docx`) đối với tài khoản Free ở Frontend & Backend | Frontend chặn kèm toast yêu cầu Pro VIP và mở giao diện nâng cấp; Backend trả HTTP 403 (`PRO_REQUIRED`) | Sheet `TC18` | **PASS** |
| `TC19` | Export Word (.docx) for Pro tier (all 4 types) | Tài khoản Pro xuất định dạng Word (`.docx`) cho cả 4 loại gồm Bản tóm tắt AI | Mục Bản tóm tắt hiện `(sẵn sàng)`; tải thành công 4 tệp `.docx` (`_goc`, `_dich`, `_songngu`, `_tomtat`) mở chuẩn trên Word | Sheet `TC19` | **PASS** |
| `TC20` | Require authentication for Guest download | Kiểm tra yêu cầu xác thực khi Khách chưa đăng nhập (Guest) tải xuống tệp xuất | Hệ thống từ chối truy cập với HTTP 401 (`NOT_AUTHENTICATED`) và yêu cầu đăng nhập | Sheet `TC20` | **PASS** |

#### Nhóm 5: Batch Processing & ZIP Download (Xử lý hàng loạt & tải ZIP)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC21` | Batch queue deduplication & concurrent run | Thêm nhiều tệp vào hàng đợi, chống trùng tệp và chạy song song tối đa 2 tệp | Tệp trùng bị bỏ qua kèm cảnh báo; chạy tối đa 2 tác vụ đồng thời, tự đẩy tệp tiếp theo và cập nhật tổng tiến độ 100% | Sheet `TC21` | **PASS** |
| `TC22` | Download Batch results as ZIP (PDF) | Đóng gói và tải trọn bộ kết quả xử lý hàng loạt dưới dạng ZIP (PDF) | Tải về `PDFLingua_Batch_Results.zip` có đủ số tệp PDF, tự đánh số `(1)` khi trùng tên | Sheet `TC22` | **PASS** |
| `TC23` | Batch ZIP Word (.docx) Pro access control | Kiểm tra phân quyền tải trọn bộ ZIP định dạng Word (`.docx`) giữa Free và Pro | Case 1 (Free): Bị chặn kèm modal nâng cấp Pro (HTTP 403 `PRO_REQUIRED`); Case 2 (Pro): Tải thành công `PDFLingua_Batch_Word_Results.zip` | Sheet `TC23` | **PASS** |

#### Nhóm 6: AI Intelligence: AI Summary & AI Copilot (Pro VIP)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC24` | Block AI Summary & AI Copilot for Free user | Chặn tài khoản Free sử dụng Tóm tắt AI và Trợ lý AI Copilot ở giao diện và API | Mục AI hiển thị mờ, bấm vào mở modal nâng cấp Pro; gọi trực tiếp API trả HTTP 403 (`PRO_REQUIRED`) | Sheet `TC24` | **PASS** |
| `TC25` | Generate AI Summary with styles (Pro) | Tài khoản Pro tạo bản tóm tắt AI theo phong cách (Ngắn gọn / Ý chính / Chi tiết) và độ dài | Hiển thị bản tóm tắt Markdown chuẩn nội dung, sao chép 1 chạm thành công, mở khóa xuất Bản tóm tắt và lưu lịch sử `SUMMARIZE` | Sheet `TC25` | **PASS** |
| `TC26` | AI Copilot RAG Q&A & anti-hallucination (Pro) | Hỏi đáp nhiều lượt bám sát tài liệu và từ chối suy diễn thông tin ngoài tài liệu | AI trả lời chính xác theo ngữ cảnh (RAG), hiểu câu hỏi nối tiếp, từ chối bịa đặt ngoài tài liệu và giảm bộ đếm câu hỏi còn lại | Sheet `TC26` | **PASS** |
| `TC27` | Enforce AI Copilot daily quota (15/day) | Kiểm tra hạn mức 15 câu hỏi AI Copilot mỗi ngày (UTC) đối với tài khoản Pro | 15 câu đầu trả lời thành công và bộ đếm về 0; câu thứ 16 bị chặn (HTTP 403 `DAILY_QUOTA_EXCEEDED`) kèm thông báo hết lượt | Sheet `TC27` | **PASS** |

#### Nhóm 7: Pricing, VietQR Checkout, Quota & Billing (Bảng giá, thanh toán VietQR, hạn mức, hóa đơn)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC28` | Pricing catalog & Monthly/Yearly toggle | Xem bảng giá gói dịch vụ và chuyển đổi giữa chu kỳ Hàng tháng và Hàng năm | Hiển thị đúng gói Miễn phí (`0đ`), Pro Hàng tháng (`39.000đ` - 30 ngày) và Pro Hàng năm (`350.000đ` - 365 ngày, giá gốc `468.000đ`, Tiết kiệm 25%) | Sheet `TC28` | **PASS** |
| `TC29` | Upgrade Free to Pro via VietQR checkout | Khởi tạo đơn VietQR, mô phỏng thanh toán thành công và mở khóa quyền Pro tức thì | Giao dịch chuyển `completed`, hiển thị chúc mừng; tài khoản lập tức nâng lên Pro (+30/+365 ngày), mở khóa 100MB/500 trang, AI và DOCX không cần F5 | Sheet `TC29` | **PASS** |
| `TC30` | Pro renewal stacking & cancel auto-renew | Gia hạn cộng dồn ngày khi đang là Pro và hủy gia hạn tự động nhưng giữ quyền đến hết hạn | Case 1: Ngày hết hạn cộng dồn thêm 30 ngày từ ngày hết hạn cũ; Case 2: `auto_renew = false`, giữ quyền Pro đến `expires_at` rồi tự hạ về Free | Sheet `TC30` | **PASS** |
| `TC31` | Quota Dashboard & Billing Invoice history | Kiểm tra Bảng hạn mức (Free vs Pro), lọc Lịch sử thanh toán và xem Hóa đơn điện tử | Quota Dashboard hiện đúng hạn mức theo gói; Lịch sử thanh toán lọc chính xác và Hóa đơn `INV-SUB-...` hiển thị đầy đủ thông tin | Sheet `TC31` | **PASS** |

#### Nhóm 8: Documents, Processing History & Search/Filter (Kho tài liệu, lịch sử & tìm kiếm/lọc)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC32` | View & reopen saved documents and history | Xem danh sách Tài liệu của tôi, Lịch sử xử lý, mở lại kết quả dịch và tải PDF gốc | Hiển thị danh sách theo thời gian mới nhất; mở lại đầy đủ văn bản gốc + bản dịch và tải được tệp PDF gốc | Sheet `TC32` | **PASS** |
| `TC33` | Delete history record & delete document | Xóa bản ghi lịch sử (giữ tệp gốc) và xóa tài liệu cá nhân (xóa cả DB & tệp vật lý) | Case 1: Bản ghi lịch sử bị xóa, tài liệu gốc còn nguyên; Case 2: Xóa thành công cả bản ghi DB lẫn tệp PDF trên ổ đĩa | Sheet `TC33` | **PASS** |
| `TC34` | Search documents & filter processing history | Tìm kiếm tài liệu theo tên và lọc lịch sử theo loại thao tác / trạng thái | Case 1: Lọc đúng tệp khớp từ khóa và cập nhật số lượng; Case 2: Lọc chính xác theo thao tác/trạng thái (`Thành công`/`Thất bại`) và Làm mới không lỗi | Sheet `TC34` | **PASS** |

#### Nhóm 9: Administration & Interface (i18n) (Quản trị Admin & đa ngôn ngữ Việt / Anh)

| Mã TC | Tên Test Case | Mô Tả | Kết Quả Kỳ Vọng | Minh Chứng | Trạng Thái |
| :---: | :--- | :--- | :--- | :---: | :---: |
| `TC35` | Admin User Management | Xem thống kê Dashboard, tìm kiếm/lọc người dùng, khóa/mở khóa và nâng/hạ quyền Free <-> Pro | Thống kê hiển thị chính xác, thao tác cập nhật thành công và Admin không thể tự khóa hoặc hạ quyền chính mình | Sheet `TC35` | **PASS** |
| `TC36` | Multi-language switcher (Vietnamese <-> English) | Chuyển đổi ngôn ngữ giao diện giữa Tiếng Việt và Tiếng Anh đồng bộ toàn ứng dụng | Toàn bộ nhãn nút, tiêu đề, menu Sidebar, Dropzone và thông báo chuyển đồng bộ chính xác, giữ nguyên sau khi F5 | Sheet `TC36` | **PASS** |

---

## 3. Báo Cáo Kết Quả Kiểm Thử Tự Động (Automated Test Suites)

### 3.1. Kiểm Thử Giao Diện Người Dùng (32 Frontend Test Suites - Node.js)

Gồm **32 bộ kiểm thử độc lập** trong `Code/frontend/tests/` kiểm tra toàn diện logic giao diện, quản lý trạng thái DOM, điều hướng, đa ngôn ngữ i18n và tương thích responsive trên Chrome CDP thực (6 khung hình Desktop/Tablet/Mobile):

| Nhóm Kiểm Thử Frontend | Các Tệp Kiểm Thử (`Code/frontend/tests/`) | Kết Quả |
| :--- | :--- | :---: |
| **Xác thực, Tài khoản & Avatar (6 suites)** | `test_frontend_login.js`, `test_frontend_avatar_crop.js`, `test_frontend_avatar_lifecycle_integration.js`, `test_frontend_avatar_modal.js`, `test_frontend_avatar_sync.js`, `test_frontend_avatar_upload.js` | **100% PASS** |
| **Upload, Chọn trang, Xử lý nền & Lô (6 suites)** | `test_frontend_validation.js`, `test_frontend_role_limits.js`, `test_frontend_page_selection.js`, `test_frontend_background_jobs.js`, `test_frontend_batch_queue.js`, `test_frontend_batch_processor.js` | **100% PASS** |
| **Workspace, Xem trước PDF & Xuất file (4 suites)** | `test_frontend_pdf_preview.js`, `test_frontend_page_translation.js`, `test_frontend_split_view.js`, `test_frontend_export.js` | **100% PASS** |
| **Trợ lý AI (2 suites)** | `test_frontend_ai_summary.js`, `test_frontend_ai_copilot.js` | **100% PASS** |
| **Tài liệu, Lịch sử & Điều hướng (4 suites)** | `test_frontend_sidebar.js` (54/54), `test_frontend_history.js` (24/24), `test_frontend_routing_and_navigation.js`, `test_frontend_url_route_guard.js` | **100% PASS** |
| **Bảng giá, Hạn mức, Hóa đơn & Admin (5 suites)** | `test_frontend_pricing.js`, `test_frontend_quota_dashboard.js`, `test_frontend_billing_history.js`, `test_frontend_admin_users_and_tx.js`, `test_frontend_admin_service_usage.js` | **100% PASS** |
| **Trang chào mừng, Đa ngôn ngữ & Responsive (5 suites)** | `test_frontend_welcome_page.js`, `test_frontend_i18n.js`, `test_welcome_i18n_e2e.js`, `verify_i18n_parity.js`, `test_frontend_responsive.js` (112/112 trên 6 viewport) | **100% PASS** |

- **Tổng kết Frontend Suites**: **32/32 PASSED (0 failed)**.

### 3.2. Kiểm Thử Động Cơ Phía Sau (Backend Test Suites - Pytest)

Bao gồm các bộ kiểm thử khung ứng dụng (`Code/tests/`) và kiểm thử đơn vị/tích hợp nghiệp vụ (`Code/backend/tests/`):

| Nhóm Kiểm Thử | Tệp Kiểm Thử | Phạm Vi Chính | Kết Quả |
| :--- | :--- | :--- | :---: |
| **Khung ứng dụng & Cơ sở dữ liệu** | `Code/tests/test_api.py`, `test_database.py`, `test_exceptions_logging.py` | Health check, kết nối SQLite WAL, xử lý ngoại lệ & logging | **PASS** |
| **Xử lý PDF, OCR & Đo lường chất lượng** | `test_document_model.py`, `test_blank_page.py`, `test_deskew.py`, `test_text_metrics.py`, `test_layout_metrics.py` | Mô hình tài liệu, phát hiện trang trắng, khử nghiêng ảnh, đo chất lượng đọc 2 cột | **PASS** |
| **Tài khoản, Avatar & Bảo mật** | `test_security.py`, `test_avatar_schema.py`, `test_avatar_storage.py`, `test_production_security_hardening.py`, `test_url_authorization_and_access_control.py` | Bcrypt/JWT, lưu trữ avatar an toàn, bảo vệ tuyến đường & kiểm soát truy cập | **PASS** |
| **Gói cước, Thanh toán & AI** | `test_pricing_api.py`, `test_subscription_model.py`, `test_ai_service.py`, `test_ai_chat_api.py` | Bảng giá, cộng dồn gói Pro, VietQR, AI Summary Map-Reduce & AI Copilot RAG | **PASS** |
| **Quản trị Admin & Sao lưu CSDL** | `test_admin_seeding.py`, `test_database_backup.py` | Khởi tạo tài khoản Admin mặc định, sao lưu/phục hồi SQLite nóng | **PASS** |

---

## 4. Ma Trận Kiểm Thử An Toàn Bảo Mật (Security Test Matrix)

Hệ thống được kiểm thử tự động các kịch bản tấn công phổ biến:

```mermaid
flowchart LR
    subgraph Attacks ["Các Kịch Bản Tấn Công Thử Nghiệm"]
        A1["Path Traversal: ../../etc/passwd"]
        A2["Fake PDF: Exe / Script đổi đuôi"]
        A3["Multi-tenant IDOR: Đọc trộm doc người khác"]
        A4["Role Spoofing: Tự nâng role Admin"]
        A5["Null Byte Injection: test.pdf\0.exe"]
    end

    subgraph Defense ["Cơ Chế Phòng Thủ Đã Kiểm Chứng"]
        D1["Filename Sanitizer: Chuẩn hóa tên tệp"]
        D2["Magic Bytes Check: Bắt buộc %PDF-1."]
        D3["DB User ID Filter: Chặn triệt để 404"]
        D4["JWT Signature Verify: Khóa cứng Role"]
        D5["Binary Parser: Từ chối Null Byte"]
    end

    A1 --> D1
    A2 --> D2
    A3 --> D3
    A4 --> D4
    A5 --> D5
```

- **Kết quả**: 100% các cuộc tấn công giả lập đều bị chặn lại ở tầng Gateway với mã lỗi HTTP 400, 401, 403 hoặc 404 phù hợp. Không xảy ra rò rỉ dữ liệu hoặc lỗi máy chủ nội bộ HTTP 500.

---

## 5. Kiểm Thử Đánh Giá Trên 5 Tệp PDF Thực Tế (Edge Cases Benchmark)

Hệ thống đã trải qua kiểm thử thực tế với 5 tệp PDF biên mẫu trong thư mục `Docs/test-examples/`:

1. **`test_dich_van_ban.pdf`**: Xử lý chuẩn lỗi ngắt dòng của MS Word (`\n \n`) và giữ nguyên bảng mẫu tự tiếng Việt (`Ă Â Ơ Ô Ê...`).
2. **`test_pdfl1.pdf` (Đa ngôn ngữ)**: Phân loại chuẩn xác 7 hệ ngôn ngữ xen kẽ (Việt, Anh, Pháp, Nhật, Hàn, Trung, Nga).
3. **`test_pdfl2.pdf` (Ký hiệu & Code)**: Bảo toàn 100% đường dẫn URL, email, biến môi trường `.env` và công thức `E = mc^2`.
4. **`test_pdfl3.pdf` (Số liệu & Bảng biểu)**: Giữ nguyên vẹn định dạng tiền tệ (`VNĐ`, `$`, `€`, `¥`), số La Mã và thụt lề danh sách gạch đầu dòng.
5. **`test_pdfl4.pdf` (Hội thoại & Trích dẫn)**: Dịch thuật tự nhiên câu đối thoại và các kiểu dấu ngoặc kép quốc tế (`"..."`, `«...»`).

---

## 6. Tự Động Hóa CI/CD Với GitHub Actions

Mọi thay đổi trên repository đều được kiểm tra liên tục qua luồng workflow tự động `.github/workflows/ci.yml`:
- **Frontend Job**:
  - Kiểm tra chuẩn ký tự không gạch nối dài (`zero en-dash/em-dash`).
  - Kiểm tra cú pháp toàn bộ module JavaScript (`node -c`) và cân bằng dấu ngoặc CSS.
  - Tự động phát hiện và thực thi toàn bộ **32 test suites** giao diện trong `Code/frontend/tests/`.
- **Backend Job**:
  - Kiểm tra lỗi cú pháp nghiêm trọng bằng `ruff` và quét rò rỉ khóa bí mật bằng `scripts/scan_secrets.py`.
  - Thiết lập môi trường Python 3.12, khởi tạo cơ sở dữ liệu tạm thời `ci_test.db` và chạy toàn bộ bộ kiểm thử `pytest`.
- **Trạng thái GitHub Actions**: Toàn bộ các bước kiểm thử Frontend và Backend đều đạt trạng thái **100% Passed (All checks green)**.
