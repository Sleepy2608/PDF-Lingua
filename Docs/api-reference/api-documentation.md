# TÀI LIỆU API & VÍ DỤ REQUEST/RESPONSE (API REFERENCE)

## DỰ ÁN: NỀN TẢNG DỊCH THUẬT TÀI LIỆU PDF HỌC THUẬT & TRỢ LÝ AI (PDF-LINGUA)

| Thông tin | Chi tiết |
|---|---|
| **Tên dự án** | PDF-Lingua |
| **Phiên bản API** | `1.0.0` |
| **Base URL (Local)** | `http://localhost:8000` |
| **Swagger UI (Dev)** | `http://localhost:8000/docs` |
| **ReDoc (Dev)** | `http://localhost:8000/redoc` |
| **Định dạng phản hồi chuẩn** | `application/json` (`ApiResponse<T>`) |

> **Lưu ý môi trường Production**: Khi `APP_ENV=production` hoặc `DEBUG=False`, các route `/docs`, `/redoc`, `/openapi.json` sẽ tự động bị tắt để tăng cường bảo mật.

---

## 1. Quy Ước Chung (Conventions)

### 1.1. Xác Thực (Authentication)
Các endpoint yêu cầu đăng nhập sử dụng **Bearer JWT Token** trong header `Authorization`:
```http
Authorization: Bearer <access_token>
```

### 1.2. Cấu Trúc Phản Hồi Chuẩn (`ApiResponse<T>`)
**Thành công (`200 OK` / `201 Created`)**:
```json
{
  "success": true,
  "message": "Thông báo kết quả thành công",
  "data": {}
}
```

**Lỗi (`4xx` / `5xx` - `ErrorResponse`)**:
```json
{
  "success": false,
  "error_code": "INVALID_FILE_FORMAT",
  "message": "File tải lên không phải định dạng PDF hợp lệ.",
  "details": null
}
```

### 1.3. Phân Quyền Theo Gói Tài Khoản (Roles & Quotas)
| Vai trò | Dung lượng tối đa | Số trang tối đa | AI Copilot / ngày | Lưu trữ tài liệu |
|---|---|---|---|---|
| `guest` | 10 MB | 20 trang | Không | Không lưu |
| `free` | 10 MB | 20 trang | Không | Tối đa 3 file / 50 MB (7 ngày) |
| `pro` | 100 MB | 300 trang | 15 câu/ngày | Tối đa 50 file / 2 GB |
| `ultra` | 300 MB | 1000 trang | 50 câu/ngày | Tối đa 10 GB |
| `admin` | Không giới hạn | Không giới hạn | Không giới hạn | Toàn quyền quản trị |

---

## 2. Hệ Thống & Kiểm Tra Sức Khỏe (System & Health)

### `GET /health`
Kiểm tra trạng thái hoạt động của FastAPI server và kết nối cơ sở dữ liệu.

**Response (`200 OK`)**:
```json
{
  "status": "healthy",
  "database": "connected",
  "version": "1.0.0"
}
```

---

## 3. Xác Thực & Hồ Sơ Người Dùng (`/api/auth`)

### `POST /api/auth/register`
Đăng ký tài khoản mới (Rate limit: `3 requests / 60s`).

**Request Body**:
```json
{
  "email": "student@example.com",
  "full_name": "Nguyen Van A",
  "password": "StrongPassword123!"
}
```

**Response (`201 Created`)**:
```json
{
  "success": true,
  "message": "Đăng ký tài khoản thành công.",
  "data": {
    "id": 12,
    "email": "student@example.com",
    "full_name": "Nguyen Van A",
    "avatar_url": null,
    "role": "free",
    "is_active": true,
    "created_at": "2026-12-01T10:00:00Z",
    "updated_at": "2026-12-01T10:00:00Z"
  }
}
```

### `POST /api/auth/login`
Đăng nhập và nhận JWT Access Token (Rate limit: `5 requests / 60s`).

**Request Body**:
```json
{
  "email": "student@example.com",
  "password": "StrongPassword123!"
}
```

**Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Đăng nhập thành công.",
  "data": {
    "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "token_type": "bearer",
    "user": {
      "id": 12,
      "email": "student@example.com",
      "full_name": "Nguyen Van A",
      "avatar_url": null,
      "role": "free",
      "is_active": true
    }
  }
}
```

### `GET /api/auth/me` & `PATCH /api/auth/me`
Lấy hoặc cập nhật thông tin hồ sơ người dùng hiện tại (yêu cầu Bearer Token).

**Request Body (`PATCH /api/auth/me`)**:
```json
{
  "full_name": "Nguyen Van A (Updated)"
}
```

### `POST /api/auth/change-password`
Đổi mật khẩu (Rate limit: `5 requests / 60s`, yêu cầu Bearer Token).

**Request Body**:
```json
{
  "current_password": "StrongPassword123!",
  "new_password": "NewStrongPassword456!"
}
```

### `POST /api/auth/me/avatar` & `DELETE /api/auth/me/avatar`
Tải lên (`multipart/form-data`, trường `file`, tối đa 2 MB, định dạng PNG/JPEG/WEBP/GIF) hoặc xóa ảnh đại diện.

---

## 4. Xử Lý PDF, OCR & Dịch Thuật (`/api/process`)

### `POST /api/process/upload-and-translate`
Tải lên PDF, tự động trích xuất văn bản số hoặc chạy Tesseract OCR và dịch đồng bộ sang ngôn ngữ đích.

**Request (`multipart/form-data`)**:
- `file`: Tệp `.pdf` (kiểm tra magic bytes `%PDF-`)
- `target_lang`: Mã ngôn ngữ đích (mặc định `vi`, hỗ trợ `en`, `ja`, `zh`, `ko`, `fr`, `de`, ...)
- `pages`: Chuỗi chọn trang tùy chọn (ví dụ `"1-3,5"`, bỏ trống để xử lý toàn bộ)

**Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Xử lý và dịch tài liệu thành công.",
  "data": {
    "document_id": 45,
    "history_id": 108,
    "filename": "paper.pdf",
    "page_count": 4,
    "file_size_mb": 1.24,
    "target_lang": "vi",
    "is_ocr_used": false,
    "original_text": "Introduction...",
    "translated_text": "Giới thiệu...",
    "engine_used": "deep-translator",
    "execution_time_ms": 2450,
    "pages": [
      {
        "page_number": 1,
        "original_text": "Introduction...",
        "translated_text": "Giới thiệu...",
        "is_ocr_used": false,
        "is_blank": false
      }
    ]
  }
}
```

### `POST /api/process/jobs` & `GET /api/process/jobs/{job_id}`
Tạo tác vụ xử lý bất đồng bộ (Background Job) cho tài liệu lớn và theo dõi tiến độ. Có thể lắng nghe realtime qua SSE tại `GET /api/process/jobs/{job_id}/events` hoặc hủy tác vụ qua `POST /api/process/jobs/{job_id}/cancel`.

**Response (`GET /api/process/jobs/{job_id}`)**:
```json
{
  "success": true,
  "message": "Trạng thái tác vụ.",
  "data": {
    "job_id": "job_9f2a1c3b",
    "filename": "thesis.pdf",
    "target_lang": "vi",
    "status": "PROCESSING",
    "total_pages": 20,
    "processed_pages": 10,
    "progress_percentage": 50,
    "current_step": "translating",
    "message": "Đang dịch trang 10/20..."
  }
}
```

### `POST /api/process/retranslate`
Dịch lại một đoạn văn bản với ngôn ngữ nguồn/đích mới.

**Request Body**:
```json
{
  "text": "Attention Is All You Need",
  "source_lang": "en",
  "target_lang": "vi"
}
```

### `POST /api/process/download` & `POST /api/process/batch-download`
Xuất kết quả ra tệp `txt`, `pdf`, `docx` (hoặc nén `.zip` cho nhiều tài liệu qua `batch-download`).

**Request Body (`POST /api/process/download`)**:
```json
{
  "content": "Nội dung bản dịch...",
  "original_content": "Original text...",
  "format": "docx",
  "export_type": "bilingual",
  "filename": "paper_translated",
  "title": "Academic Paper Translation"
}
```

---

## 5. Quản Lý Tài Liệu & Lịch Sử (`/api/documents`, `/api/history`)

### `GET /api/documents`
Lấy danh sách tài liệu thuộc quyền sở hữu của người dùng hiện tại (yêu cầu Bearer Token).

### `GET /api/documents/{document_id}` & `DELETE /api/documents/{document_id}`
Xem chi tiết hoặc xóa vĩnh viễn tài liệu (bao gồm tệp vật lý trong `storage/documents/{user_id}/`). Trả về `404 Not Found` nếu tài liệu không tồn tại hoặc thuộc về người dùng khác (chống IDOR).

### `GET /api/documents/{document_id}/preview` & `GET /api/documents/{document_id}/download`
Stream tệp PDF gốc để xem trực tiếp (`inline`) hoặc tải xuống (`attachment`).

### `GET /api/history`, `GET /api/history/{history_id}/result`, `DELETE /api/history/{history_id}`
Tra cứu danh sách lịch sử xử lý, lấy nội dung song ngữ đã lưu, cập nhật bản dịch từng trang (`PUT /api/history/{history_id}/pages/{page_number}`), hoặc dọn dẹp lịch sử hết hạn (`POST /api/history/cleanup`).

---

## 6. Trợ Lý AI Thông Minh (`/api/ai`)

> **Lưu ý**: Yêu cầu tài khoản gói `pro`, `ultra` hoặc `admin` (Rate limit: `10 req/min` cho summarize, `15 req/min` cho chat). Khi chưa cấu hình LLM API Key, hệ thống tự động kích hoạt chế độ Offline Fallback an toàn.

### `POST /api/ai/summarize`
Tóm tắt tài liệu theo phong cách (`concise`, `bullet_points`, `detailed`) và độ dài (`short`, `medium`, `long`).

**Request Body**:
```json
{
  "text": "Nội dung tài liệu cần tóm tắt...",
  "style": "bullet_points",
  "length": "medium",
  "document_id": 45
}
```

**Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Tóm tắt nội dung thành công.",
  "data": {
    "summary": "- Ý chính 1...\n- Ý chính 2...",
    "style": "bullet_points",
    "length": "medium",
    "word_count": 142,
    "model_used": "gpt-5-mini",
    "provider": "b.ai",
    "fallback_used": false,
    "execution_time_ms": 1820,
    "document_id": 45,
    "history_id": 109
  }
}
```

### `POST /api/ai/chat`
Hỏi đáp thông minh (AI Copilot) bám sát ngữ cảnh tài liệu kèm trích dẫn số trang và rào chắn chống Prompt Injection.

**Request Body**:
```json
{
  "query": "Phương pháp đề xuất trong tài liệu là gì?",
  "document_id": 45,
  "conversation_history": [
    { "role": "user", "content": "Tài liệu này nói về chủ đề gì?" },
    { "role": "assistant", "content": "Tài liệu trình bày về..." }
  ]
}
```

**Response (`200 OK`)**:
```json
{
  "success": true,
  "message": "Trả lời câu hỏi thành công.",
  "data": {
    "answer": "Tài liệu đề xuất kiến trúc Hybrid Fast Path [Trang 2]...",
    "citations": [
      { "page": 2, "snippet": "Hybrid Fast Path classifies digital vs scanned pages..." }
    ],
    "model_used": "gpt-5-mini",
    "provider": "b.ai",
    "fallback_used": false,
    "injection_detected": false,
    "daily_questions_remaining": 14
  }
}
```

---

## 7. Bảng Giá, Thanh Toán VietQR & Quản Trị (`/api/pricing`, `/api/admin`)

### `GET /api/pricing/plans`
Lấy danh mục các gói dịch vụ (`free_tier`, `pro_tier`, `ultra_tier`).

### `POST /api/pricing/subscribe` & `GET /api/pricing/transactions/{code}/status`
Khởi tạo giao dịch nâng cấp gói cước và nhận mã VietQR thanh toán.

**Request Body (`POST /api/pricing/subscribe`)**:
```json
{
  "plan_code": "PRO_MONTHLY",
  "payment_method": "vietqr"
}
```

### `POST /api/pricing/webhook`
Endpoint tiếp nhận thông báo giao dịch tự động từ SePay / cổng thanh toán. Bắt buộc kèm header `X-Webhook-Secret` hoặc `Authorization: Apikey <secret>`.

### Các Endpoint Quản Trị (`/api/admin/*`)
Yêu cầu tài khoản có `role == "admin"`:
- `GET /api/admin/stats`: Thống kê người dùng, tài liệu, dung lượng lưu trữ và lượt sử dụng dịch vụ.
- `GET /api/admin/users`, `PATCH /api/admin/users/{user_id}/role`, `PATCH /api/admin/users/{user_id}/status`: Quản lý tài khoản, nâng/hạ gói và khóa/mở khóa tài khoản.
- `GET /api/admin/transactions`, `POST /api/admin/transactions/{code}/approve`, `POST /api/admin/transactions/{code}/reject`: Duyệt giao dịch nâng cấp gói thủ công.
- `GET /api/admin/access-logs`: Giám sát nhật ký truy cập, IP và cảnh báo đăng nhập đa IP bất thường.
- `GET /api/admin/feedbacks`, `PATCH /api/admin/feedbacks/{feedback_id}/status`: Quản lý phản hồi từ người dùng.
