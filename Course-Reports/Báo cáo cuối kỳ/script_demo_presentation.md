# SCRIPT THUYẾT TRÌNH DEMO DỰ ÁN PDF-LINGUA (5 - 7 PHÚT)

*Bản tích hợp liền mạch: Thao tác màn hình  •  Luồng tín hiệu qua các lớp  •  Xử lý nghiệp vụ Business*

> **HƯỚNG DẪN NHỊP ĐỘ & CÁCH TRÌNH BÀY**
>
> **Mục tiêu thời lượng: ~6 phút 15 giây** (chuẩn khung 5-7 phút, dư ~45 giây dự phòng click & tải trang).
>
> **Phong cách trình bày:** Nói nhanh, dứt khoát theo **một mạch duy nhất** cho từng tính năng: **Thao tác màn hình → Tín hiệu đi tới lớp nào thì lớp đó xử lý kỹ thuật + nghiệp vụ business gì ngay tại chỗ → Trả kết quả lên UI**.

## Bảng Điều Phối Thời Gian (Timeline Nhanh)

| Mốc giờ | Thời lượng | Phần Demo | Mạch vận hành & nghiệp vụ trọng tâm |
| --- | --- | --- | --- |
| `0:00 - 0:40` | 40s | **1. Tổng quan & Kiến trúc** | Bài toán PDF học thuật/scan → Kiến trúc 3 tầng SPA ↔ FastAPI ↔ Services/DB |
| `0:40 - 1:25` | 45s | **2. Auth, Phân quyền & Hồ sơ** | RateLimit chống brute-force → `AuthService` xác thực + khóa tài khoản → RBAC & Avatar magic bytes |
| `1:25 - 2:45` | 80s | **3. Upload, Hybrid PDF/OCR & Dịch nền** | Khóa trang → Validate hạn mức gói & `%PDF-` → `JobManager` + Semaphore 4 luồng → Hybrid OCR/Dịch + SSE |
| `2:45 - 3:35` | 50s | **4. Workspace Song ngữ, Xuất file & Lưu trữ** | Dual-pane + PDF.js → Dịch lại không OCR lại → `ExportService` (TXT/PDF/DOCX/ZIP) → Cô lập sở hữu & hạn lưu trữ |
| `3:35 - 4:30` | 55s | **5. Trợ lý AI (Summary & Copilot RAG)** | Đồng bộ gói Pro/Ultra + hạn mức ngày → `AIService` Map-Reduce + chặn Prompt Injection/ảo giác → Offline Fallback |
| `4:30 - 5:20` | 50s | **6. Bảng giá, VietQR & Thuê bao** | Sinh VietQR 15p → Webhook SePay / Simulate → Idempotent + cộng dồn chu kỳ + tự hạ quyền khi hết hạn |
| `5:20 - 6:05` | 45s | **7. Admin Dashboard & Giám sát** | Khóa cứng Router `ADMIN` → Thống kê, chống tự khóa/hạ quyền, duyệt đơn thủ công, Access Logs đa IP & Feedback |
| `6:05 - 6:20` | 15s | **8. Chốt Demo** | Tóm gọn giá trị tổng thể & mời Q&A |

## Chuẩn Bị Trước Khi Bấm Giờ (30 giây)

- **Tab 1:** Đứng sẵn ở `welcome.html` (chuẩn bị tài khoản **Pro** để chạy liền mạch từ Upload đến AI & Pricing).
- **Tab 2:** Đăng nhập sẵn tài khoản **Admin**.
- **File mẫu trên Desktop:** 1 file PDF chữ 2 cột tiếng Anh + 1 file scan ngắn 2-3 trang để chạy nhanh trong vài giây.

## CHI TIẾT SCRIPT DEMO (MIX VẬN HÀNH & NGHIỆP VỤ)

### Phần 1: Tổng Quan Dự Án & Kiến Trúc (0:00 - 0:40 | 40 giây)

> **MÀN HÌNH / THAO TÁC:** Trang chủ `welcome.html`, cuộn nhanh qua phần giới thiệu.

**▸ Mạch kiến trúc tổng thể:**

`Frontend SPA (Vanilla JS theo module)` → `FastAPI Middleware (Log, CORS, Security Headers, Exception Handler)` → `Dependencies (JWT, RBAC, RateLimiter)` → `Service Layer (PDF, OCR, Translation, AI, Subscription, Admin)` → `SQLAlchemy/SQLite + Storage cô lập theo user`.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Chào thầy/cô và mọi người. Hôm nay em xin demo nhanh **PDF-Lingua** - nền tảng web trích xuất văn bản, nhận dạng OCR, dịch thuật đa ngôn ngữ và hỏi đáp tài liệu PDF tích hợp AI.
>
> Dự án giải quyết bài toán thực tế khi đọc tài liệu PDF học thuật 2 cột hoặc tài liệu scan: copy thủ công hay bị vỡ bố cục và dịch rời rạc. Hệ thống thiết kế theo kiến trúc 3 lớp rõ ràng: **Frontend SPA** bằng Vanilla JS chia module theo từng màn hình; **Backend FastAPI** gom toàn bộ request đi qua lớp Middleware ghi log độ trễ, gắn security headers và kiểm soát ngoại lệ tập trung; bên dưới là **Service Layer** tách riêng từng động cơ xử lý nghiệp vụ và kết nối xuống **SQLite** cùng thư mục **Storage cô lập theo từng người dùng**."

### Phần 2: Đăng Nhập, Phân Quyền & Quản Lý Hồ Sơ (0:40 - 1:25 | 45 giây)

> **MÀN HÌNH / THAO TÁC:** Bấm **Đăng nhập** trên `welcome.html` → vào Workspace `index.html` → mở nhanh Modal Hồ sơ (đổi tên/avatar) và bấm thử chuyển ngôn ngữ VI/EN hoặc Dark Mode.

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `welcome.js` / `auth.js` gửi `POST /api/auth/login` → chạm `RateLimiter` **(nghiệp vụ chống brute-force: tối đa 5 lượt/phút)**.
2. Chuyển xuống `AuthService.authenticate_user()` → kiểm tra mật khẩu băm `bcrypt` và kiểm tra trạng thái `is_active` **(nghiệp vụ khóa tài khoản: bị Admin vô hiệu hóa là chặn ngay)** → cấp **JWT HS256**.
3. Mọi API phía sau đi qua `get_current_user` & `require_roles` **(nghiệp vụ phân tách 4 cấp quyền Guest/Free - Pro - Ultra - Admin)** theo thời gian thực.
4. Khi đổi ảnh đại diện (`POST /api/auth/me/avatar`), `StorageService` **(nghiệp vụ bảo mật file ảnh: đọc magic bytes JPEG/PNG/WebP, giới hạn 2 MB, lưu xong mới xóa ảnh cũ)**.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Đầu tiên là luồng xác thực và hồ sơ. Khi em bấm đăng nhập, `auth.js` gửi thông tin về `POST /api/auth/login`. Request chạm ngay lớp **`RateLimiter`** chặn tối đa 5 lượt mỗi phút để chống dò mật khẩu, rồi chuyển xuống **`AuthService`** đối chiếu mật khẩu băm **bcrypt** và kiểm tra cờ `is_active` trong DB - nghĩa là tài khoản nào đang bị Admin khóa sẽ bị từ chối ngay tại đây - trước khi cấp **JWT Bearer Token** trả về giao diện.
>
> Từ lúc này, mọi request đều đi qua dependency **`get_current_user`** và **`require_roles`** để áp đúng hạn mức theo 4 cấp quyền Guest/Free, Pro, Ultra và Admin. Ngay trên giao diện này, người dùng có thể bật song ngữ qua `i18n.js`, đổi Dark Mode qua `theme.js`, hoặc cập nhật Avatar - khi đó `/api/auth/me/avatar` chuyển file xuống **`StorageService`** kiểm tra thẳng **magic bytes** ảnh thật dưới 2 MB và tự dọn ảnh cũ sau khi lưu DB thành công."

### Phần 3: Upload, Xử Lý Nền Hybrid PDF/OCR & Dịch Thuật (1:25 - 2:45 | 80 giây) - Tính năng cốt lõi

> **MÀN HÌNH / THAO TÁC:** Kéo thả file PDF vào Dropzone → chỉ vào tùy chọn **chọn trang** (ví dụ `1-3`) và **hàng đợi nhiều file (Batch)** → chọn ngôn ngữ đích Tiếng Việt → bấm **Xử lý & Dịch** → chỉ vào thanh tiến độ real-time & nút Hủy.

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `upload.js` + `batch_processor.js` kích hoạt `app.js` **Upload Page Lock (nghiệp vụ bảo vệ phiên: chặn lỡ tay chuyển trang làm đứt luồng)** và gửi `POST /api/process/jobs`.
2. Router kiểm tra **`get_user_limits` (nghiệp vụ quota theo gói: Free 10 MB / 20 trang / 1 file; Pro 100 MB / 300 trang / 5 file; Ultra 300 MB / 1.000 trang / 20 file)** + `PDFService` kiểm **magic bytes `%PDF-` (nghiệp vụ chống file giả mạo/hỏng/có mật khẩu)** → `StorageService` lưu ngay file gốc theo `user_id` **(nghiệp vụ bảo toàn tài liệu ngay cả khi job lỗi/hủy)**.
3. Router tạo job ở **`JobManager`**, trả ngay `202 Accepted` kèm `job_id`, chạy trên Background Thread; Frontend mở **SSE** (`/jobs/{job_id}/events`) nhận tiến độ real-time.
4. Worker xin slot từ **`_job_semaphore` (nghiệp vụ điều tiết tài nguyên: tối đa 4 job song song, job thứ 5 xếp hàng `PENDING`)** và kiểm tra hủy bằng khóa nguyên tử `try_begin_finalizing` **(nghiệp vụ chống race-condition: hủy giữa chừng chỉ ghi đúng 1 lịch sử `FAILED`)**.
5. **`PDFService.extract_hybrid_fast_path()`** tự phân loại từng trang **(nghiệp vụ tối ưu tốc độ & bố cục: trang số bóc trực tiếp + Natural Reading Order giữ thứ tự 2 cột; chỉ trang scan mới đẩy sang `OCRService` chạy Tesseract `vie+eng` có tiền xử lý ảnh)**.
6. **`TranslationService.translate_pages()`** tự nhận diện ngôn ngữ, chia đoạn **Smart Chunking** chống đứt ngữ cảnh rồi dịch từng trang → `HistoryService` lưu kết quả JSON + ghi bản ghi `SUCCESS` → đẩy sự kiện hoàn tất lên UI.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Đi vào tính năng cốt lõi nhất là xử lý và dịch PDF. Khi em kéo thả file vào Dropzone, chọn dải trang cần dịch - hoặc thả nhiều file vào hàng đợi xử lý hàng loạt - và bấm chạy, `upload.js` cùng `batch_processor.js` lập tức kích hoạt **Upload Page Lock** trong `app.js` để khóa chuyển trang tránh mất phiên, rồi bắn request tới **`POST /api/process/jobs`**.
>
> Tại đầu vào API, hệ thống kiểm tra luôn hai lớp nghiệp vụ: một là **`get_user_limits`** đối chiếu hạn mức theo gói - Free tối đa 10 MB, 20 trang, 1 file mỗi lượt; Pro là 100 MB, 300 trang, 5 file; còn Ultra lên 300 MB, 1.000 trang, 20 file; hai là **`PDFService`** soi trực tiếp **magic bytes `%PDF-`** để chặn file giả mạo hoặc lỗi cấu trúc. Đạt hết thì **`StorageService`** lưu ngay file gốc vào thư mục riêng của user để dù sau này tác vụ lỗi hay bị hủy, tài liệu vẫn còn nguyên.
>
> Tiếp theo, router giao việc cho **`JobManager`** chạy bất đồng bộ trên Background Thread và trả ngay mã `202 Accepted`, còn trình duyệt mở luồng **SSE** `/jobs/{job_id}/events` để nhận phần trăm tiến độ theo thời gian thực.
>
> Bên trong worker, tín hiệu đi qua đúng 3 chặng vận hành gắn liền nghiệp vụ: đầu tiên, worker phải lấy slot từ **Semaphore giới hạn tối đa 4 job chạy song song** - vượt quá sẽ tự xếp hàng `PENDING` để bảo vệ RAM/CPU; và nếu user bấm Hủy giữa chừng, khóa nguyên tử `try_begin_finalizing` chống race-condition đảm bảo chỉ ghi duy nhất một bản ghi `FAILED`. Tiếp đó, **`PDFService`** chạy động cơ **Hybrid Fast Path**: tự phân loại từng trang, trang chữ số thì bóc nhanh kết hợp thuật toán **Natural Reading Order** giữ đúng thứ tự đọc 2 cột, còn trang scan mới tự gọi sang **`OCRService`** tiền xử lý ảnh và nhận dạng bằng **Tesseract (`vie+eng`)**. Cuối cùng, văn bản qua **`TranslationService`** tự nhận diện ngôn ngữ, chia đoạn **Smart Chunking** dịch theo từng trang, rồi **`HistoryService`** lưu file kết quả JSON và bắn tín hiệu hoàn tất về màn hình."

### Phần 4: Workspace Song Ngữ, Dịch Lại, Xuất File & Kho Lưu Trữ (2:45 - 3:35 | 50 giây)

> **MÀN HÌNH / THAO TÁC:** Chỉ vào **Dual-pane Workspace** (trái: xem PDF gốc/text gốc, phải: bản dịch theo trang) → bấm thử **Dịch lại** → bấm **Xuất file** (TXT / PDF / DOCX hoặc ZIP) → mở nhanh Sidebar (**Tài liệu của tôi** & **Lịch sử**).

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `workspace.js` nhận kết quả hiển thị song song; `pdf_preview.js` gọi `GET /api/documents/{id}/preview` render PDF bằng PDF.js **(nghiệp vụ cô lập sở hữu: kiểm `user_id` của tài liệu trước khi trả luồng file)**.
2. Đổi ngôn ngữ đích → `POST /api/process/retranslate` đi thẳng xuống `TranslationService` **(nghiệp vụ tối ưu chi phí xử lý: tái sử dụng text đã bóc, bỏ qua bước OCR)**.
3. Bấm tải về → `POST /api/process/download` (hoặc `/batch-download`) → `ExportService` sinh **TXT** (UTF-8), **PDF** (ReportLab nhúng font Unicode tiếng Việt), **DOCX**, hoặc nén **ZIP** trả `StreamingResponse`.
4. `sidebar.js` gọi `/api/documents` & `/api/history` qua `HistoryService` **(nghiệp vụ quản lý vòng đời lưu trữ: Free tối đa 3 tài liệu / 50 MB / 7 ngày, Pro 50 tài liệu / 2 GB, Ultra 10 GB; lịch sử quá 30 ngày có API dọn dẹp `/cleanup`)**.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Khi job báo xong, `workspace.js` tự chuyển sang không gian làm việc song ngữ: bên trái là văn bản gốc hoặc bản xem trước PDF do **`pdf_preview.js`** kéo từ `/api/documents/{id}/preview` - luôn đi qua bước kiểm tra đúng chủ sở hữu tài liệu rồi mới trả file; bên phải là bản dịch đối chiếu từng trang.
>
> Nếu muốn đổi sang ngôn ngữ khác, bấm **Dịch lại** sẽ gọi thẳng `POST /api/process/retranslate` xuống **`TranslationService`**, tận dụng lại văn bản đã trích xuất mà không cần chạy lại OCR. Còn khi bấm xuất file, `/api/process/download` chuyển dữ liệu qua **`ExportService`** để tạo file **TXT**, **PDF** có nhúng font Unicode không vỡ dấu tiếng Việt, **DOCX**, hoặc gom thành một file **ZIP** qua `/batch-download` khi xử lý hàng loạt.
>
> Mở thanh Sidebar, `sidebar.js` gọi `/api/documents` và `/api/history` qua **`HistoryService`**: mọi thao tác xem, tải, xóa đều kiểm tra quyền sở hữu `verify_document_ownership` để cô lập dữ liệu, đồng thời áp định mức lưu trữ theo gói - như Free giữ tối đa 3 tài liệu trong 7 ngày và cơ chế dọn lịch sử quá 30 ngày."

### Phần 5: Trợ Lý AI - Tóm Tắt Thông Minh & AI Copilot Hỏi Đáp (3:35 - 4:30 | 55 giây)

> **MÀN HÌNH / THAO TÁC:** Mở thẻ **AI Summary** chọn kiểu *Gạch đầu dòng* → bấm Tóm tắt → mở khung chat **AI Copilot** bên phải và đặt 1 câu hỏi trực tiếp về nội dung tài liệu.

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `ai_summary.js` / `ai_copilot.js` gửi request đến `POST /api/ai/summarize` (10 req/phút) hoặc `POST /api/ai/chat` (15 req/phút).
2. Router gọi ngay **`SubscriptionService.sync_user_role_from_subscription()` (nghiệp vụ cổng trả phí thời gian thực: hết hạn Pro lập tức hạ quyền & trả `403 PRO_REQUIRED`)**, sau đó với Chat sẽ đếm `ProcessingHistory` từ `00:00 UTC` **(nghiệp vụ hạn ngạch ngày: Pro 15 câu/ngày, Ultra 50 câu/ngày, Admin không giới hạn)** và xác minh chủ sở hữu `document_id`.
3. **`AIService`** chạy bộ lọc `screen_user_input` + bọc ranh giới `sanitize_document_context` **(nghiệp vụ bảo mật AI: chặn Prompt Injection & chống ảo giác, ép trả lời bám tài liệu kèm trích dẫn)**; nếu tài liệu > 3.000 từ thì tự bật **Map-Reduce** chia đoạn 1.500 từ.
4. Gửi tới Multi-Model Gateway chuẩn OpenAI (B.AI / Gemini / OpenAI); nếu mất mạng hoặc hết credit sẽ tự rơi về **Extractive Offline Fallback (nghiệp vụ đảm bảo tính sẵn sàng)** → lọc đầu ra `redact_sensitive_output` → lưu audit log vào `ProcessingHistory` và trả về UI.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Chuyển sang phân hệ AI nâng cao gồm **AI Summary** và **AI Copilot**. Khi em bấm tóm tắt hoặc đặt câu hỏi trong khung chat, `ai_summary.js` và `ai_copilot.js` bắn request lên `/api/ai/summarize` và `/api/ai/chat` qua lớp Rate Limit.
>
> Ngay tại cổng API, hệ thống thực thi liền 3 chốt kiểm soát nghiệp vụ: đầu tiên gọi **`SubscriptionService.sync_user_role_from_subscription()`** đồng bộ trạng thái thuê bao để chặn ngay mã `403 PRO_REQUIRED` nếu tài khoản Free hoặc Pro đã hết hạn; thứ hai với Copilot, truy vấn bảng `ProcessingHistory` từ `00:00 UTC` để áp hạn ngạch **15 câu/ngày** cho Pro và **50 câu/ngày** cho Ultra; thứ ba là kiểm tra quyền sở hữu tài liệu.
>
> Qua cửa đó, tín hiệu vào **`AIService`**: câu hỏi và văn bản đi qua `screen_user_input` cùng ranh giới ngữ cảnh để **chặn Prompt Injection** và **chống ảo giác** - ép AI chỉ trả lời dựa trên tài liệu kèm trích dẫn nguồn; riêng tài liệu dài trên 3.000 từ sẽ tự chia đoạn **Map-Reduce** 1.500 từ rồi mới tổng hợp. Kết quả được gọi qua Gateway chuẩn OpenAI như B.AI hay Gemini, nhưng nếu API ngoài lỗi hoặc hết credit, service tự chuyển sang **Offline Fallback** trích xuất trọng tâm cục bộ để hệ thống không bị chết, cuối cùng ghi vết vào `ProcessingHistory` và trả lên khung chat."

### Phần 6: Bảng Giá, Nâng Cấp VietQR & Vòng Đời Thuê Bao (4:30 - 5:20 | 50 giây)

> **MÀN HÌNH / THAO TÁC:** Mở trang **Bảng giá** (Pro 39k/350k, Ultra 99k/900k) → bấm **Nâng cấp** → hiện Modal mã **VietQR** có đếm ngược 15 phút → bấm *Mô phỏng thanh toán* (giải thích song song luồng Webhook SePay thật) → thấy nâng cấp thành công và mở nhanh **Lịch sử giao dịch / Hóa đơn điện tử**.

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `pricing.js` gọi `POST /api/pricing/subscribe` → **`SubscriptionService.create_subscription_transaction()`** tạo `PaymentTransaction` trạng thái `PENDING` **(nghiệp vụ giữ đơn: gắn mã giao dịch duy nhất, tự hết hạn sau 15 phút / 900s)** và sinh URL ảnh **VietQR Napas247**.
2. Khi chuyển khoản, cổng **SePay** bắn `POST /api/pricing/webhook` (hoặc `/simulate` khi demo - **nghiệp vụ bảo mật môi trường: `/simulate` tự khóa cứng trên Production trừ Admin**). Router xác thực `X-Webhook-Secret` bằng `secrets.compare_digest` chống giả mạo.
3. **`SubscriptionService.confirm_transaction_payment()`** đối soát số tiền & mã đơn theo cơ chế **idempotent (nghiệp vụ chống cộng đúp khi webhook gọi lặp)** → chuyển gói sang `ACTIVE` **(nghiệp vụ cộng dồn: đang còn hạn thì cộng nối tiếp +30 hoặc +365 ngày vào `expires_at`; khi user `/cancel` vẫn giữ quyền đến hết chu kỳ; hết hạn tự hạ về `FREE` và bảo lưu nếu là `ADMIN`)**.
4. Song song đó, `pricing.js` polling `GET /api/pricing/transactions/{code}/status` nhận `ACTIVE` → tự nâng cấp giao diện và mở tra cứu hóa đơn tại `/billing/history` & `/billing/invoices/{code}`.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Tiếp theo là luồng thương mại hóa và thanh toán tự động. Trên bảng giá do `pricing.js` hiển thị gồm Free, Pro (39.000đ/tháng, 350.000đ/năm) và Ultra (99.000đ/tháng, 900.000đ/năm), khi em bấm nâng cấp, `POST /api/pricing/subscribe` xuống **`SubscriptionService`** tạo đơn `PENDING` chỉ có hiệu lực trong **15 phút** kèm mã nội dung duy nhất, rồi sinh động mã **VietQR Napas247** lên pop-up.
>
> Khi khách quét mã chuyển khoản, cổng **SePay** bắn callback về `POST /api/pricing/webhook` - router xác thực khóa bí mật `X-Webhook-Secret` bằng `compare_digest` chống giả mạo. Còn ở bản demo local này em bấm nút mô phỏng gọi `/simulate`, endpoint này được lập trình tự khóa cứng khi deploy lên Production trừ tài khoản Admin.
>
> Lúc nhận tín hiệu thanh toán, **`SubscriptionService.confirm_transaction_payment()`** đối soát mã đơn và số tiền theo cơ chế **idempotent** để webhook gửi trùng không bị kích hoạt 2 lần; nếu user đang có gói còn hạn thì tự **cộng dồn** thêm 30 hoặc 365 ngày thay vì ghi đè. Cùng lúc, trình duyệt đang polling `/transactions/{code}/status` nhận trạng thái `ACTIVE`, lập tức nâng quyền trên UI và cho xem hóa đơn điện tử trong lịch sử thanh toán. Khi quá hạn, vòng đời thuê bao sẽ tự động hạ user về Free."

### Phần 7: Admin Dashboard & Quản Trị Bảo Mật (5:20 - 6:05 | 45 giây)

> **MÀN HÌNH / THAO TÁC:** Chuyển sang Tab 2 (**Admin**) → mở **Admin Dashboard** → lướt nhanh qua **Thống kê**, **Quản lý User**, **Giao dịch VietQR**, **Nhật ký truy cập (Access Logs)** và **Phản hồi (Feedback)**.

**▸ Luồng vận hành tích hợp Nghiệp vụ:**

1. `admin.js` gọi nhóm API `/api/admin/*` → toàn bộ router gắn cứng `Depends(require_roles(UserRole.ADMIN))` **(nghiệp vụ chặn đặc quyền: mọi role khác đều nhận `403 Forbidden`)**.
2. Xuống **`AdminService`** xử lý 4 luồng nghiệp vụ quản trị:
   - `/stats`: tổng hợp user, tài liệu, doanh thu và tỷ lệ dùng OCR/Dịch/Tóm tắt/Chat.
   - `/users/{id}/status` & `/role`: khóa/mở khóa, đổi gói **(nghiệp vụ chống tự khóa: chặn Admin tự khóa hoặc tự hạ quyền chính mình)**.
   - `/transactions/{code}/approve` & `/reject`: gọi sang `SubscriptionService` **(nghiệp vụ đối soát dự phòng: duyệt tay kích hoạt gói khi webhook ngân hàng chậm hoặc từ chối đơn gian lận)**.
   - `/access-logs` & `/feedbacks`: lọc **`multi_ip_only` (nghiệp vụ phát hiện chia sẻ/lộ tài khoản: tự khoanh vùng user đăng nhập ≥ 3 IP trong 24 giờ)** và theo dõi xử lý báo lỗi từ `pending` đến `resolved`.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Cuối cùng là phân hệ quản trị. Toàn bộ router `/api/admin/*` được khóa cứng bằng `require_roles(UserRole.ADMIN)` ngay từ cửa vào nên user thường không thể truy cập.
>
> Từ giao diện `admin.js`, tín hiệu đổ xuống **`AdminService`** vận hành 4 luồng nghiệp vụ quản trị thực tế: thứ nhất là `/stats` tổng hợp nhanh lượng người dùng, doanh thu và tỷ lệ dùng từng tính năng; thứ hai là quản lý user cho phép khóa tài khoản hoặc nâng/hạ gói, nhưng có luật **chặn cứng không cho Admin tự khóa hay tự hạ quyền chính mình**; thứ ba là màn hình đối soát giao dịch VietQR, gọi thẳng sang `SubscriptionService` để duyệt kích hoạt tay phòng khi webhook ngân hàng bị trễ hoặc từ chối đơn bất thường; và cuối cùng là **Access Logs** có bộ lọc `multi_ip_only` tự cảnh báo tài khoản đăng nhập từ **3 địa chỉ IP trở lên trong 24 giờ**, đi kèm mục quản lý **Feedback** cập nhật trạng thái xử lý báo lỗi cho người dùng."

### Phần 8: Tổng Kết & Chốt Demo (6:05 - 6:20 | 15 giây)

> **MÀN HÌNH / THAO TÁC:** Quay lại màn hình Workspace đang hiển thị bản dịch song ngữ + AI Copilot để làm nền Q&A.

> **LỜI NÓI THUYẾT TRÌNH (ĐỌC NHANH, LIỀN MẠCH)**
>
> "Như vậy, PDF-Lingua vận hành trọn vẹn một chu trình sản phẩm khép kín: từ bảo mật đầu vào, xử lý nền Hybrid PDF/OCR giữ bố cục, trợ lý AI có rào chắn an toàn, đến tự động hóa thanh toán VietQR và giám sát quản trị. Phần demo của em xin kết thúc tại đây, em rất mong nhận được câu hỏi từ thầy/cô ạ!"

## Mẹo Xử Lý Nhanh Nếu Gặp Sự Cố Khi Demo

- **Mạng lag / LLM timeout:** Chỉ thẳng vào kết quả và nói luôn *"Đây là lúc cơ chế Offline Fallback trong `AIService` tự kích hoạt để giữ trải nghiệm không gián đoạn"* - biến rủi ro thành điểm cộng kỹ thuật.
- **Lố giờ ở phút 4:30:** Ở Phần 6 chỉ mở Bảng giá + VietQR (bỏ bước mở Hóa đơn), ở Phần 7 chỉ lướt tab Thống kê + Access Logs - rút gọn ngay ~40 giây để chốt đúng **6:00**.
