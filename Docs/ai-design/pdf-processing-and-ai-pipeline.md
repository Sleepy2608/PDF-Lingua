# THIẾT KẾ THUẬT TOÁN XỬ LÝ PDF, OCR & PIPELINE TRÍ TUỆ NHÂN TẠO

## DỰ ÁN: NỀN TẢNG DỊCH THUẬT TÀI LIỆU PDF HỌC THUẬT & TRỢ LÝ AI (PDF-LINGUA)

| Thông tin | Chi tiết |
|---|---|
| **Tên dự án (EN)** | PDF-Lingua: Academic PDF Translation & AI Research Assistant |
| **Tên dự án (VN)** | Nền tảng Dịch thuật PDF Học thuật & Trợ lý Nghiên cứu AI |
| **Loại tài liệu** | AI & Processing Pipeline Design Document |
| **Viết tắt** | PDF-Lingua |
| **Phiên bản tài liệu** | 1.2 |
| **Ngày tạo** | 15/09/2026 |
| **Ngày chỉnh sửa lần cuối** | 20/11/2026 |
| **Trạng thái** | Hoàn thành (Release) |

---

## 1. Tổng Quan Quy Trình Pipeline Xử Lý (End-to-End Pipeline)

Quy trình xử lý một tệp PDF từ khi người dùng tải lên đến khi hoàn tất bản dịch và sinh báo cáo AI được tự động hóa qua 5 giai đoạn:

```mermaid
flowchart TD
    A["1. Tệp PDF Tải Lên"] --> B["2. Phân Loại Trang (Hybrid Fast Path)"]
    B -->|Trang văn bản số| C["3A. Trích xuất trực tiếp (PyMuPDF - fitz)"]
    B -->|Trang hình ảnh quét| D["3B. Tiền xử lý & OCR (Tesseract Engine)"]
    C --> E["4. Tái cấu trúc Luồng đọc (Smart Layout Engine)"]
    D --> E
    E --> F["5. Tách đoạn thông minh (Smart Chunking & Script Category)"]
    F --> G["6. Động cơ Dịch thuật Đa ngôn ngữ"]
    G --> H["7. Tóm tắt Map-Reduce & Trợ lý AI Copilot"]
    H --> I["8. Xuất Bản Dịch (DOCX / PDF Unicode / TXT / Song ngữ)"]
```

---

## 2. Cơ Chế Hybrid Fast Path (Tự Động Phân Loại Trang Số vs Trang Scan)

Trong các tài liệu học thuật hoặc báo cáo thực tế, tệp PDF thường có tính chất hỗn hợp: một số trang là văn bản điện tử nguyên bản (Digital text), trong khi một số trang là hình ảnh chụp/scan (Scanned image).

Nếu chạy OCR cho toàn bộ tệp, thời gian xử lý sẽ rất lâu và tiêu tốn CPU. Nếu chỉ trích xuất text thuần thì các trang scan sẽ bị trống (0 chữ). **Cơ chế Hybrid Fast Path** giải quyết triệt để vấn đề này:

```mermaid
flowchart TD
    P["Duyệt từng trang PDF"] --> T1["Trích xuất ký tự thô qua Text Layer"]
    T1 --> C1{"Số lượng ký tự >= 25 ký tự?"}
    C1 -->|Đúng (Digital Page)| D1["Fast Path: Trích xuất tọa độ khối chữ trực tiếp"]
    C1 -->|Sai (Scanned/Image Page)| O1["Kiểm tra trang trống (is_blank_page)"]
    O1 --> C2{"Tỉ lệ điểm ảnh tối > 0.05%?"}
    C2 -->|Trang trắng hoàn toàn| D2["Bỏ qua OCR, đánh dấu trang trống"]
    C2 -->|Có nội dung scan| D3["Render ảnh độ phân giải cao (150-300 DPI)"]
    D3 --> D4["Xoay chuẩn OSD (0, 90, 180, 270 độ)"]
    D4 --> D5["OCR Tesseract tiếng Việt + tiếng Anh"]
    D1 --> M1["Hợp nhất dữ liệu văn bản theo trang"]
    D2 --> M1
    D5 --> M1
```

- **Tiết kiệm tài nguyên**: Giảm hơn 70% thời gian xử lý đối với các tệp PDF tài liệu văn phòng thông thường.
- **Lọc nhiễu trang trắng**: Tự động phát hiện và bỏ qua các trang trắng quét scan bị lấm chấm nhiễu hạt bụi (`content_ratio_threshold = 0.0005`), tránh gửi dữ liệu rác vào mô hình AI.

---

## 3. Thuật Toán Smart Layout & Tái Cấu Trúc Luồng Đọc Hai Cột

Một trong những hạn chế lớn nhất của việc đọc PDF thông thường là văn bản hai cột (báo cáo khoa học IEEE/ACM) thường bị đọc theo chiều ngang ngang qua hai cột, làm đảo lộn hoàn toàn thứ tự các câu.

### Nguyên lý giải quyết của Smart Layout:
1. **Phân tích tọa độ hình học (Bounding Boxes)**: Thu thập danh sách các khối văn bản gồm `(x0, top, x1, bottom, text)`.
2. **Xác định đường phân cách cột (Column Divider)**: Tính toán phân bố trục ngang `X` của trang để nhận diện khoảng trống giữa 2 cột (`gutter`).
3. **Sắp xếp thứ tự tự nhiên (Natural Reading Flow)**:
   - Phần Tiêu đề / Tóm tắt nằm trên cùng (chiếm toàn bộ chiều rộng) được đọc trước.
   - Cột bên trái được đọc tuần tự từ trên xuống dưới cho đến hết cột.
   - Cột bên phải được đọc tiếp theo từ trên xuống dưới.
   - Phần Chân trang / Bản quyền nằm dưới cùng được đọc sau cùng.

---

## 4. Thuật Toán Smart Chunking & Script Categorization

Dịch thuật tự động yêu cầu văn bản đầu vào không vượt quá độ dài cửa sổ ngữ cảnh (thường từ 1000 đến 1500 ký tự) nhưng **không được ngắt đôi câu văn**, không được làm hỏng link web, email, công thức toán hay bảng chữ cái.

### Phân loại hệ chữ (Script Category Algorithm):
Hệ thống sử dụng bảng tra cứu dải mã Unicode để nhận diện từng đoạn:
- **Latin / Vietnamese**: Hỗ trợ tiếng Việt đầy đủ dấu thanh (`Unicode Vietnamese Precomposed & Combining`).
- **CJK (Chinese, Japanese, Korean)**: Nhận diện chữ Hán, Hiragana, Katakana, Hangul.
- **Cyrillic**: Tiếng Nga và các ngôn ngữ Đông Âu.
- **Preserved Blocks (Khối bảo tồn)**:
  - Đường dẫn URL (`https://...`), Địa chỉ Email (`contact@...`).
  - Biến môi trường hệ thống (`.env`, `PORT=8000`).
  - Công thức vật lý / toán học (`E = mc^2`).
  - Dấu đầu dòng phân cấp danh sách (Số La Mã `I, II, III`, ký tự gạch đầu dòng `-`, `•`).

### Chuỗi Fallback Dịch Thuật Đa Tầng (Cloud-Resilient Translation Pipeline):
Để đảm bảo dịch ổn định trên cả môi trường Local lẫn Cloud Datacenter (Render), `TranslationService.translate_chunk()` kết hợp **LRU Cache**, **Circuit Breaker** (tự bỏ qua tầng miễn phí khi liên tiếp dính `429`) và thực thi tuần tự 4 tầng:
1. **Tầng 1 - Google GTX (`_translate_google_gtx`)**: Miễn phí, nhanh ở Local; retry tối đa 2 lần trước khi mở circuit breaker khi bị chặn IP.
2. **Tầng 2 - `GoogleTranslator` (`deep_translator`)**: Dự phòng khi Google GTX lỗi, có retry và circuit breaker riêng.
3. **Tầng 3 - `MyMemoryTranslator`**: Tự động nhận diện ngôn ngữ nguồn khi `source_lang="auto"`, có circuit breaker riêng.
4. **Tầng 4 - Authenticated LLM Fallback (`_translate_via_llm`)**: Tách chuỗi nhiều API key theo dấu `,`/`;`, chạy theo thứ tự **`Gemini` -> `Groq` (`openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-120b`) -> `B.AI` -> `OpenAI`** (hoặc ưu tiên `Groq` lên trước nếu `TRANSLATION_ENGINE=groq`), kèm cooldown riêng cho geo-block `400`, model `404` và key `401/403/429`. Nếu toàn bộ đều lỗi, trả về `fallback_raw` kèm thông báo lỗi rõ ràng trên giao diện.

---

## 5. Cơ Chế Tóm Tắt Văn Bản Lớn Map-Reduce & Offline Fallback

Khi người dùng cần tóm tắt các tài liệu học thuật dài hàng chục trang (vượt quá giới hạn token đơn lẻ của mô hình LLM), hệ thống áp dụng kỹ thuật **Map-Reduce Summarization**:

```mermaid
flowchart TD
    DOC["Tài liệu lớn (> 3000 từ)"] --> SPLIT["1. Map Phase: Chia nhỏ thành các phân đoạn 1500 từ"]
    SPLIT --> C1["Khối 1"]
    SPLIT --> C2["Khối 2"]
    SPLIT --> CN["Khối N"]
    C1 --> M1["Tóm tắt cục bộ Khối 1 (Async)"]
    C2 --> M2["Tóm tắt cục bộ Khối 2 (Async)"]
    CN --> MN["Tóm tắt cục bộ Khối N (Async)"]
    M1 --> REDUCE["2. Reduce Phase: Tổng hợp các bản tóm tắt thành phần"]
    M2 --> REDUCE
    MN --> REDUCE
    REDUCE --> FINAL["3. Sinh Báo Cáo Tóm Tắt Cuối Cùng (Ngắn gọn / Gạch đầu dòng / Chuyên sâu)"]
```

### Cơ chế Offline Mock Fallback:
- Trong trường hợp mất kết nối mạng internet hoặc cổng API ngoài (B.AI / Gemini) báo lỗi thiếu hạn ngạch (`credit_insufficient`), hệ thống **tự động chuyển sang động cơ tóm tắt trích xuất offline (Extractive Heuristic Fallback)**.
- Phân tích tần suất từ khóa TF (Term Frequency) và chọn lọc các câu chủ đề quan trọng nhất mà không làm gián đoạn trải nghiệm của người dùng.

---

## 6. Trợ Lý AI Copilot Hỏi Đáp Theo Ngữ Cảnh (BM25 Bigram RAG: Standard vs Deep)

Tính năng **Hỏi đáp AI Copilot** (`/api/ai/chat`) áp dụng kiến trúc truy xuất **BM25 + Vietnamese Bigram Overlap + Folded-Accent** phân tầng theo gói dịch vụ (`rag_mode` trong `Code/backend/app/api/ai.py` và `Code/backend/app/services/ai_service.py`):

- **Phân tách & trọng số token (`_tokenize_rag`)**: Kết hợp unigram (`1.0`), bigram tiếng Việt (`1.4`), token bỏ dấu tiếng Việt (`0.35` cho unigram, `0.5` cho bigram) và tiền tố từ (`0.55` cho từ >= 5 ký tự), giúp truy xuất chính xác cả khi người dùng gõ có dấu hoặc không dấu.
- **Hai chế độ truy xuất theo phân hạng gói**:

| Tiêu chí | Standard RAG (Gói Pro) | Deep RAG (Gói Ultra / Admin) |
| :--- | :--- | :--- |
| **Cửa sổ chunk (`_split_into_paged_chunks`)** | Tối đa `300` từ, `overlap = 40` từ | Tối đa `300` từ, `overlap = 60` từ |
| **Chiến lược truy vấn** | BM25 một lượt (`_score_chunks_bm25`) | Mở rộng đa truy vấn (`_build_deep_subqueries`) |
| **Tổng hợp & đa dạng hóa** | Sắp xếp trực tiếp theo điểm BM25 | **RRF Fusion** (`rrf_k = 60`) + **MMR** (`lambda = 0.72`) |
| **Số đoạn ngữ cảnh (`top_k`)** | `3` đoạn liên quan nhất | `6` đoạn đa dạng theo trang/ý |

- **Sơ đồ tương tác (Archify)**: [`Docs/ai-design/bm25-rag-tiers-workflow.html`](file:///c:/University%20Coding%20Project/PDF-Lingua/Docs/ai-design/bm25-rag-tiers-workflow.html)
- **Ngữ cảnh hóa & Chống ảo giác (Anti-Hallucination Guardrail)**: Trợ lý AI chỉ trả lời bám sát các đoạn trích xuất được kèm số trang; nếu câu hỏi nằm ngoài tài liệu sẽ từ chối trung thực (*"Thông tin này không được đề cập trong nội dung tài liệu hiện tại."*).
- **Hỗ trợ đa ngôn ngữ đối chiếu**: Người dùng có thể hỏi bằng tiếng Việt về một tài liệu gốc viết bằng tiếng Anh, tiếng Nhật hoặc tiếng Pháp.

---

## 7. Tri Thức Hệ Thống Động & Hỗ Trợ Phân Hạng Pro / Ultra

- **Phân quyền truy cập AI**: Cả hai vai trò `pro` (15 câu AI Copilot/ngày) và `ultra` (50 câu AI Copilot/ngày, tóm tắt theo chương và Deep RAG) đều được cấp quyền đầy đủ vào `/api/ai/chat` và `/api/ai/summarize`.
- **Tóm tắt tri thức hệ thống (`Code/backend/app/services/system_knowledge.py`)**: Khi người dùng đặt câu hỏi về bảng giá, hạn mức gói Free/Pro/Ultra, định dạng xuất tệp, thanh toán VietQR hoặc hướng dẫn sử dụng PDF-Lingua, hệ thống tự động nạp bản tóm tắt cấu hình động từ `settings` vào ngữ cảnh LLM, đồng thời cung cấp bộ trả lời Offline FAQ Fallback chính xác ngay cả khi chưa cấu hình API key.

