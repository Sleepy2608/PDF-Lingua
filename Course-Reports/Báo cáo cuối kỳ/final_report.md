TRƯỜNG ĐẠI HỌC GIAO THÔNG VẬN TẢI TP. HỒ CHÍ MINH

VIỆN ĐÀO TẠO CHẤT LƯỢNG CAO

----------

BÁO CÁO

ĐỒ ÁN THỰC TẾ CÔNG NGHỆ PHẦN MỀM

ĐỀ TÀI

PDF LINGUA - WEB DÙNG ĐỂ TRÍCH XUẤT VĂN BẢN TỪ TÀI LIỆU PDF, DỊCH THUẬT ĐA NGÔN NGỮ VÀ TÍCH HỢP AI GIÚP HỖ TRỢ NGƯỜI DÙNG, TÓM TẮT VĂN BẢN

GROUP : 19

| 1. Nguyễn Lê Huy Tâm | 056206011188 |
| --- | --- |
| 2. Huỳnh Đình Chấn | 077206002307 |

Giảng viên: TS. Lê Văn Quốc Anh

TP. Hồ Chí Minh, Ngày 26 Tháng 11 Năm 2026

LỜI CẢM ƠN

Để hoàn thành đồ án môn học Đồ án Thực tế Công nghệ Phần mềm và xây dựng thành công nền tảng phần mềm PDF-Lingua, nhóm chúng em đã nhận được sự hướng dẫn tận tình, hỗ trợ chuyên môn sâu sắc từ quý Thầy Cô, đặc biệt là TS. Lê Văn Quốc Anh - Giảng viên hướng dẫn khoa học, Trường Đại học Giao thông Vận tải TP. Hồ Chí Minh.

Chúng em xin gửi lời tri ân chân thành và sâu sắc nhất đến TS. Lê Văn Quốc Anh đã luôn đồng hành, định hướng phương pháp luận khoa học, góp ý xác đáng từ khâu khảo sát nghiệp vụ, phân tích thiết kế kiến trúc, tổ chức quy trình Scrum đến việc giải quyết các thách thức kỹ thuật phức tạp trong xử lý tài liệu số, OCR đa ngôn ngữ và tích hợp trí tuệ nhân tạo. Những kiến thức quý báu cùng tinh thần trách nhiệm mà Thầy truyền đạt không chỉ giúp chúng em hoàn thiện sản phẩm đạt chuẩn chất lượng cao mà còn trang bị cho chúng em tác phong làm việc thực tế của một kỹ sư công nghệ phần mềm chuyên nghiệp.

Nhóm cũng xin bày tỏ lòng biết ơn đến Ban Giám hiệu Trường Đại học Giao thông Vận tải TP. Hồ Chí Minh, Ban Lãnh đạo Viện Đào tạo Chất lượng cao và các Thầy Cô Khoa Công nghệ Thông tin đã tạo điều kiện học tập tốt nhất, cung cấp môi trường học thuật chất lượng để chúng em phát huy tối đa năng lực sáng tạo.

Mặc dù nhóm đã nỗ lực hết mình và tập trung cao độ trong suốt 7 Sprint để nghiên cứu, phát triển và kiểm thử toàn diện hệ thống, bài báo cáo và sản phẩm chắc chắn khó tránh khỏi những thiếu sót nhất định. Nhóm chúng em rất mong nhận được những nhận xét, đánh giá và chỉ dẫn quý báu từ Thầy và Hội đồng đánh giá để sản phẩm ngày càng hoàn thiện hơn nữa.

TP. Hồ Chí Minh, Ngày 26 Tháng 11 Năm 2026

Nhóm Sinh Viên Thực Hiện

Nguyễn Lê Huy Tâm

Huỳnh Đình Chấn

TRANG CAM KẾT

Chúng em xin cam đoan rằng toàn bộ nội dung được trình bày trong bản báo cáo này, cùng hệ thống phần mềm và kho mã nguồn PDF-Lingua, là kết quả nghiên cứu, phân tích thiết kế, hiện thực hóa và kiểm thử thực tế do chính nhóm sinh viên chúng em (Nhóm 19) tự lực thực hiện dưới sự hướng dẫn trực tiếp của TS. Lê Văn Quốc Anh.

Chúng em cam kết tuyệt đối về tính trung thực và liêm chính học thuật: mọi dữ liệu kiểm thử, kết quả đánh giá độ chính xác (CER, WER), kiến trúc phân hệ, lược đồ Use Case, lược đồ Lớp và mã nguồn ứng dụng đều được trích xuất trực tiếp từ quá trình phát triển thực tế của dự án, hoàn toàn không sao chép, ngụy tạo hay bịa đặt dưới bất kỳ hình thức nào. Toàn bộ kết quả nghiên cứu và sản phẩm trong báo cáo này có tính nguyên bản, chưa từng được nộp, bảo vệ hay sử dụng cho bất kỳ đề tài, đồ án hoặc học phần cùng cấp nào khác tại Trường Đại học Giao thông Vận tải TP. Hồ Chí Minh cũng như tại các cơ sở giáo dục khác. Đồng thời, chúng em tuân thủ nghiêm ngặt quyền sở hữu trí tuệ khi toàn bộ tài liệu tham khảo, công bố khoa học cùng các thư viện mã nguồn mở bên thứ ba (FastAPI, SQLAlchemy, Tesseract OCR, ReportLab, pypdf, pdfplumber, deep-translator) đều được viện dẫn và trích dẫn minh bạch theo đúng quy chuẩn học thuật hiện hành.

Nếu có bất kỳ sự vi phạm nào về chuẩn mực liêm chính học thuật, nhóm sinh viên chúng em xin hoàn toàn chịu trách nhiệm trước kỷ luật của Nhà trường và Viện Đào tạo Chất lượng cao.

TP. Hồ Chí Minh, Ngày 24 Tháng 11 Năm 2026

Nhóm Sinh Viên Thực Hiện

Nguyễn Lê Huy Tâm

Huỳnh Đình Chấn

NHẬN XÉT CỦA GIẢNG VIÊN HƯỚNG DẪN

TP. Hồ Chí Minh, Ngày ..... Tháng ….. Năm 2026

Giảng viên hướng dẫn ký tên

DANH MỤC THUẬT NGỮ VIẾT TẮT

| STT | Tiếng Anh | Tiếng Việt | Viết Tắt |
| --- | --- | --- | --- |
| 1 | Application Programming Interface | Giao diện lập trình ứng dụng | API |
| 2 | Optical Character Recognition | Nhận dạng ký tự quang học từ hình ảnh/scan | OCR |
| 3 | Large Language Model | Mô hình ngôn ngữ lớn (trí tuệ nhân tạo) | LLM |
| 4 | Retrieval-Augmented Generation | Tạo sinh tăng cường truy xuất ngữ cảnh | RAG |
| 5 | JSON Web Token | Chuỗi mã định danh xác thực phiên người dùng | JWT |
| 6 | Object-Relational Mapping | Ánh xạ cơ sở dữ liệu quan hệ sang đối tượng | ORM |
| 7 | Single Page Application | Ứng dụng web tương tác đơn trang | SPA |
| 8 | Server-Sent Events | Kênh truyền phát sự kiện từ máy chủ thời gian thực | SSE |
| 9 | Role-Based Access Control | Kiểm soát truy cập và phân quyền theo vai trò | RBAC |
| 10 | Continuous Integration / Continuous Deployment | Tích hợp và triển khai phần mềm liên tục | CI/CD |
| 11 | Character Error Rate | Tỷ lệ lỗi ký tự trong đánh giá OCR | CER |
| 12 | Word Error Rate | Tỷ lệ lỗi từ ngữ trong đánh giá nhận dạng văn bản | WER |
| 13 | Personally Identifiable Information | Dữ liệu định danh cá nhân và thông tin nhạy cảm | PII |
| 14 | Write-Ahead Logging | Cơ chế ghi nhật ký phục hồi trước khi cập nhật CSDL | WAL |
| 15 | Non-Functional Requirements | Hệ thống các yêu cầu phi chức năng | NFR |
| 16 | Proof of Concept | Minh chứng tính khả thi của giải pháp kỹ thuật | PoC |

DANH MỤC HÌNH ẢNH

Hình 1.1: Logo của hệ thống PDF Lingua	2

Hình 1.2: Banner (Link Preview Image) của hệ thống PDF Lingua	2

Hình 2.1: So sánh chi tiết quyền lợi theo nhóm tính năng	5

Hình 2.2: Sơ đồ Use Case tổng quát hệ thống PDF-Lingua	8

Hình 3.1: Sơ đồ Kiến trúc phân tầng tổng thể hệ thống PDF-Lingua	15

Hình 3.2: Sơ đồ Lớp thực thể dữ liệu ORM và Enums trong hệ thống PDF-Lingua	17

Hình 3.3: Không gian đối chiếu song ngữ 2 cột và PDF Preview	19

Hình 3.4: Giao diện thích ứng trên di động	20

Hình 3.5: Huy hiệu Pro	21

Hình 3.6: Huy hiệu Ultra	21

Hình 4.1: Khung hỏi đáp AI Copilot RAG có trích dẫn trang	24

Hình 4.2: Kết quả tóm tắt từ AI	24

Hình 4.3: Bảng giá các gói dịch vụ	26

Hình 4.4: Modal thanh toán VietQR Napas247	26

Hình 4.5: Xem số lượt/số lượng sử dụng tính năng OCR và AI trong ngày	27

Hình 4.6: Xem trang tổng quan hệ thống của Admin	27

Hình 4.7: Quản lý tài khoản	28

Hình 4.8: Xem số lượng truy cập trang web	28

Hình 4.9: Quản lý gói Pro/Ultra	29

Hình 4.10: Xem kết quả phản hồi và đánh giá từ người dùng	30

Hình 5.1: CI/CD Pipeline trên Github	40

DANH MỤC BẢNG BIỂU

Bảng 2.1: Quyền lợi đối với người dùng	4

Bảng 2.2: Đặc tả UC-03 - Tải lên và Bóc tách tài liệu PDF	9

Bảng 2.3: Đặc tả UC-06 - Dịch thuật tài liệu song ngữ	9

Bảng 2.4: Đặc tả UC-13 - Nâng cấp gói Pro VIP qua VietQR	10

Bảng 2.5: Đặc tả UC-16 - Tương tác hỏi đáp Trợ lý AI RAG	12

Bảng 5.1: Bộ kiểm thử Frontend	33

Bảng 5.2: Bộ kiểm thử Backend	36

Bảng 6.1: Bảng phân công nhiệm vụ	41

Bảng A.1: Danh mục API Endpoints chính và Giới hạn tần suất	44

MỤC LỤC

.

# CHƯƠNG 1: TỔNG QUAN ĐỀ TÀI VÀ BỐI CẢNH DỰ ÁN

## 1.1. Đặt vấn đề và tính cấp thiết của đề tài

Trong thời đại cách mạng công nghiệp 4.0 và chuyển đổi số giáo dục, nhu cầu tiếp cận kho tàng tri thức khoa học kỹ thuật toàn cầu của sinh viên, nghiên cứu sinh và giảng viên các trường đại học tại Việt Nam ngày càng trở nên cấp thiết. Định dạng tệp tài liệu số PDF (Portable Document Format) đã trở thành tiêu chuẩn vàng lưu trữ tài liệu học thuật, giáo trình, bài báo khoa học chuẩn quốc tế (IEEE, ACM, Elsevier, Springer) và các văn bản báo cáo kinh tế kỹ thuật phức tạp.

Tuy nhiên, PDF vốn được phát minh như một định dạng cố định tọa độ hiển thị trang in (presentation-oriented layout) chứ không được thiết kế theo cấu trúc phân cấp ngữ nghĩa (semantic structure). Thực trạng này dẫn đến các rào cản nghiêm trọng khi người dùng đọc và dịch tài liệu bằng các công cụ dịch thuật truyền thống (như Google Translate giao diện web hoặc trình duyệt):

- Hiện tượng lệch dòng và nối sai câu (Broken Line Wraps): Các tệp PDF thường cố định dấu ngắt dòng cuối mỗi hàng hiển thị. Khi sao chép vào công cụ dịch thông thường, hệ thống hiểu lầm mỗi dòng là một câu độc lập, gây ra thảm họa dịch ngữ nghĩa rời rạc, tối nghĩa.
- Hiện tượng trộn lẫn đa cột (Multi-Column Bleeding): Các tài liệu học thuật quốc tế thường được định dạng 2 cột hoặc 3 cột. Các công cụ trích xuất thông thường bóc tách theo dòng ngang quét ngang trang, dẫn đến việc nửa dòng cột bên trái bị ghép lộn xộn với nửa dòng cột bên phải.
- Vỡ hoàn toàn cấu trúc bảng biểu và dữ liệu số (Table Layout Destruction): Các báo cáo tài chính và công trình nghiên cứu chứa hàng trăm bảng số liệu. Khi trích xuất thô, toàn bộ cấu trúc hàng - cột bị sập đổ thành một chuỗi ký tự hỗn độn không thể phân tích.
- Tài liệu dạng scan quang học bị bỏ qua (Scanned PDF Inaccessibility): Hàng ngàn giáo trình và tài liệu nghiên cứu lịch sử tại các thư viện Việt Nam tồn tại dưới dạng ảnh chụp scan hoặc file photocopy. Người dùng hoàn toàn không thể sao chép văn bản nếu không có một động cơ OCR chuyên dụng hỗ trợ tiếng Việt.

## 1.2. Mục tiêu nghiên cứu và giải pháp đề xuất

Xuất phát từ các vấn đề thực tiễn trên, đề tài 'PDF-Lingua - Nền tảng Web Trích xuất PDF, Nhận dạng ký tự quang học OCR, Dịch thuật Đa ngôn ngữ và Trợ lý AI Thông minh' được Nhóm 19 nghiên cứu và phát triển với các mục tiêu trọng tâm sau:

- Phát triển Động cơ Trích xuất Lõi (Hybrid Fast Path & OCR): Tự động phân loại tài liệu: kích hoạt Fast-path cho PDF số hóa để bóc tách văn bản dưới 250ms/trang; tự động kích hoạt Tesseract OCR kết hợp thuật toán Deskew (nắn góc nghiêng) cho tài liệu scan mờ lệch.
- Bảo tồn tuyệt đối cấu trúc tài liệu: Thuật toán khử lệch dòng đa cột thông minh và bóc tách bảng biểu chính xác (Table preservation), giữ nguyên vẹn tiêu đề cột và giá trị ô.
- Không gian làm việc song ngữ độc quyền (Dual-Pane Workspace): Hiển thị song song hai cột: Văn bản gốc và Bản dịch/Tóm tắt tương ứng, hỗ trợ cuộn đồng bộ trực quan, thuận tiện đối chiếu học thuật.
- Tích hợp Trợ lý AI hỏi đáp tài liệu chuyên sâu (RAG Copilot): Ứng dụng mô hình ngôn ngữ lớn (Google Gemini LLM) theo cơ chế Retrieval-Augmented Generation, cho phép người dùng đặt câu hỏi, tra cứu định nghĩa, tóm tắt ý chính trực tiếp trên ngữ cảnh tài liệu gốc với hàng rào bảo mật chống ảo giác (Anti-hallucination).
- Triển khai thực tế trên nền tảng đám mây (Live Deployment): Hệ thống đã được đóng gói và triển khai vận hành trực tuyến chính thức tại địa chỉ: https://pdflingua.vercel.app, phục vụ người dùng mọi lúc mọi nơi.

*Hình 1.1: Logo của hệ thống PDF Lingua*

*Hình 1.2: Banner (Link Preview Image) của hệ thống PDF Lingua*

## 1.3. Đối tượng sử dụng và phạm vi ứng dụng

Hệ thống PDF-Lingua được định hình phục vụ 4 nhóm người dùng chính:

- Sinh viên và Học viên cao học: Đọc hiểu tài liệu tham khảo tiếng Anh, dịch thuật khóa luận tốt nghiệp, trích xuất bảng số liệu từ báo cáo khoa học.
- Giảng viên và Nghiên cứu sinh: Tổng hợp y văn, tóm tắt các bài báo quốc tế chuyên ngành, tương tác hỏi đáp RAG với tài liệu dung lượng lớn lên tới 100 MB.
- Dịch giả và Chuyên viên văn phòng: Bóc tách hợp đồng kinh tế song ngữ, số hóa hồ sơ tài liệu scan tiếng Việt cũ mà không tốn công gõ lại thủ công.
- Quản trị viên hệ thống (Admin): Giám sát hiệu suất vận hành, theo dõi hạn ngạch sử dụng tài nguyên AI/OCR và quản lý người dùng tập trung.

## 1.4. Ý nghĩa khoa học và giá trị thực tiễn

Về mặt khoa học, đồ án hiện thực hóa thành công chu trình tích hợp giữa các công nghệ xử lý ảnh (Computer Vision / OCR), Xử lý ngôn ngữ tự nhiên (NLP) và Trí tuệ nhân tạo tạo sinh (Generative AI / RAG). Hệ thống chứng minh tính khả thi của mô hình kiến trúc phân tầng phi trạng thái (Stateless 3-Tier Layered Architecture) có khả năng chịu tải tốt và phản hồi thời gian thực qua Server-Sent Events (SSE).

Về mặt thực tiễn, PDF-Lingua giúp người dùng tiết kiệm đến 75% thời gian đọc và tổng hợp tài liệu tiếng nước ngoài, giảm thiểu sai sót ngữ nghĩa trong nghiên cứu khoa học và nâng cao năng suất học tập vượt trội cho cộng đồng sinh viên Việt Nam.

## 1.5. Mã nguồn dự án

Link mã nguồn dự án: https://github.com/Sleepy2608/PDF-Lingua

# CHƯƠNG 2: PHÂN TÍCH YÊU CẦU HỆ THỐNG

## 2.1. Phân tích tác nhân (Actors) và Ma trận phân quyền RBAC

Hệ thống PDF-Lingua thiết lập cơ chế kiểm soát truy cập dựa trên vai trò (Role-Based Access Control - RBAC) với 5 nhóm tác nhân được định nghĩa nghiêm ngặt (Khách, Free, Pro, Ultra và Quản trị viên):

*Bảng 2.1: Quyền lợi đối với người dùng*

| Quyền lợi | Khách (Guest) | Gói Free | Gói Pro | Gói Ultra | Quản trị viên (Admin) |
| --- | --- | --- | --- | --- | --- |
| Giá gói & Huy hiệu | 0đ | 0đ | 39.000đ/tháng hoặc 350.000đ/năm | 99.000đ/tháng hoặc 900.000đ/năm | Tài khoản quản trị |
| Dung lượng tải PDF | Tối đa 10 MB/tệp | Tối đa 10 MB/tệp | Tối đa 100 MB/tệp | Tối đa 300 MB/tệp | Tối đa 300 MB/tệp |
| Số trang được tải lên trong 1 tệp | 20 trang/tệp | 20 trang/tệp | 300 trang/tệp | 1000 trang/tệp | 1000 trang/tệp |
| Số lượng tệp tải lên cùng lúc | 1 tệp/lượt | 1 tệp/lượt | 5 tệp/lượt | 20 tệp/lượt | 20 tệp/lượt |
| Công nghệ OCR Scan | Hỗ trợ cơ bản (tối đa 20 trang/tệp) | Hỗ trợ (tối đa 20 trang/tệp, hàng đợi Tiêu chuẩn) | Nâng cao Deskew (tối đa 300 trang/tệp, hàng đợi Fast-track) | Nâng cao Deskew (tối đa 1000 trang/tệp, hàng đợi Ultra Priority) | Nâng cao Deskew (mức trần hệ thống) |
| Trợ lý AI (Tóm tắt / RAG) | Không hỗ trợ | Không hỗ trợ | 15 câu AI Copilot/ngày, AI Summary & Glossary theo tài liệu | 50 câu AI Copilot/ngày, AI Summary theo chương, Glossary tái sử dụng & Deep RAG | Đầy đủ quyền kiểm thử |

Cụ thể quyền lợi của các gói cũng được so sánh ở phần Bảng giá:

*Hình 2.1: So sánh chi tiết quyền lợi theo nhóm tính năng*

Quyền lợi của các gói có mức hạng lớn hơn sẽ luôn bao gồm quyền lợi của các gói có mức hạng thấp hơn:

- Người dùng Free sẽ có các quyền lợi của Khách.
- Người dùng Pro sẽ có các quyền lợi của Người dùng Free.
- Người dùng Ultra sẽ có các quyền lợi của Người dùng Pro.
- Quản trị viên sẽ có các quyền lợi của Người dùng Pro và các quyền quản trị hệ thống.

## 2.2. Hệ thống các yêu cầu chức năng cốt lõi

Theo đúng đề tài đã được Bộ môn Công nghệ Phần mềm phê duyệt, hệ thống PDF-Lingua hiện thực hóa hoàn chỉnh 10 nhóm yêu cầu chức năng nghiệp vụ chuẩn hóa:

- Quản lý tài khoản và hồ sơ người dùng: Đăng ký tài khoản mới, xác thực đăng nhập qua JWT Bearer Token, đổi mật khẩu an toàn, tải lên và cắt chỉnh ảnh đại diện (Avatar Crop) với kiểm tra magic bytes chống mã độc.
- Quản lý và tải lên tài liệu PDF an toàn: Tải tệp PDF kéo thả trực quan, kiểm tra định dạng MIME type, cách ly thư mục lưu trữ cục bộ theo từng User ID riêng biệt chống lộ lọt chéo dữ liệu.
- Trích xuất văn bản số và nhận dạng OCR scan: Tự động phân loại luồng xử lý: bóc tách văn bản số bằng pdfplumber kết hợp OCR Tesseract tiếng Việt/tiếng Anh cho các trang ảnh scan mờ.
- Tiền xử lý hình ảnh OCR nâng cao: Tự động phát hiện và nắn góc nghiêng (Deskew) từ -45 đến +45 độ, xoay đúng chiều đọc tự nhiên và phát hiện trang trắng để tối ưu hóa thời gian xử lý.
- Dịch thuật đa ngôn ngữ bảo tồn bố cục: Hỗ trợ dịch song phương giữa tiếng Việt, tiếng Anh, tiếng Pháp, tiếng Đức, tiếng Trung, tiếng Nhật; áp dụng thuật toán cắt khối chunking thông minh đảm bảo ngữ cảnh liền mạch.
- Tóm tắt văn bản thông minh bằng AI (Pro): Phân tích tài liệu học thuật theo phương pháp Map-Reduce, trích xuất luận điểm chính, phương pháp nghiên cứu và kết luận quan trọng dưới dạng Markdown rõ ràng.
- Trợ lý AI hỏi đáp tài liệu RAG tương tác (Pro, Ultra): Cho phép người dùng trò chuyện, hỏi đáp chuyên sâu trực tiếp trên tài liệu gốc; tích hợp hàng rào chống ảo giác (Anti-hallucination) và chống đánh cắp dữ liệu (Prompt Injection Guardrails).
- Xuất kết quả đa định dạng linh hoạt: Hỗ trợ tải xuống văn bản đã bóc tách, bản dịch hoặc nội dung tóm tắt dưới các định dạng TXT Unicode, PDF trang in hoặc Microsoft Word (.docx).
- Quản lý lịch sử xử lý tài liệu (Pro, Ultra): Lưu trữ nhật ký bóc tách và dịch thuật, cho phép người dùng tìm kiếm, mở lại trực tiếp trên giao diện Dual-Pane hoặc xóa lịch sử theo nhu cầu bảo mật cá nhân.
- Thêm khả năng RAG sâu hơn (Ultra): Các model AI sẽ áp dụng RAG chuyên sâu hơn để án ứng đúng yêu cầu của người dùng theo sát tài liệu.
- Huy hiệu cho các gói (Pro, Ultra): Người dùng Pro và Ultra có thêm các huy hiệu độc quyền.
- Quản trị hệ thống và kiểm soát dịch vụ (Admin): Trang điều khiển Admin chuyên biệt để quản lý danh sách người dùng, thay đổi vai trò Free/Pro, kích hoạt/vô hiệu hóa tài khoản và theo dõi chỉ số sử dụng tài nguyên hệ thống.

## 2.3. Sơ đồ Use Case tổng quát và đặc tả các Use Case trọng tâm

Lược đồ Use Case tổng thể của hệ thống PDF-Lingua được xây dựng dựa trên sự phân tách quyền hạn giữa các tác nhân Khách (Guest), Người dùng Free (Free User), Người dùng Pro (Pro User), Người dùng Ultra (Ultra User) và Quản trị viên (Admin), phản ánh 24 Use Case chuẩn hóa:

- Đăng nhập (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra, Quản trị viên).
- Đăng kí tài khoản mới (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Tải lên tài liệu PDF (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Trích xuất văn bản số từ PDF digital (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Nhận dạng OCR từ PDF scan (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Dịch thuật đa ngôn ngữ (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Xem kết quả xử lý / kết quả dịch (Khách, Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Đăng xuất (Người dùng Free, Người dùng Pro, Người dùng Ultra, Quản trị viên).
- Xem và cập nhật hồ sơ cá nhân (Người dùng Free, Người dùng Pro, Người dùng Ultra, Quản trị viên).
- Chỉnh sửa thông tin bảo mật của tài khoản (Người dùng Free, Người dùng Pro, Người dùng Ultra, Quản trị viên).
- Xem lại và quản lý lịch sử tài liệu đã tài lên (Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Xuất kết quả thành file TXT/PDF (Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Nâng cấp lên gói Pro (Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Gửi đánh giá (Người dùng Free, Người dùng Pro, Người dùng Ultra).
- Tóm tắt văn bản bằng AI (Người dùng Pro, Người dùng Ultra).
- Trợ lý Al hỏi đáp tài liệu (Người dùng Pro, Người dùng Ultra).
- Xem lại lịch sử xử lý (Người dùng Pro, Người dùng Ultra).
- Xem Dashboard thống kê (Quản trị viên).
- Quản lý danh sách người dùng (Quản trị viên).
- Quản lý gói Pro (Quản trị viên).
- Xem số lượng truy cập (Quản trị viên).
- Khóa / Mở khóa tài khoản (Quản trị viên).
- Tạo mã giảm giá (Quản trị viên).
- Toàn quyền quản lý hệ thống và database (Quản trị viên).
Sơ đồ Use Case tổng quát của hệ thống:

*Hình 2.2: Sơ đồ Use Case tổng quát hệ thống PDF-Lingua*

Trong đó các Use Case trọng yếu của hệ thống bao gồm: UC-03: Tải lên và xử lý tài liệu PDF, UC-06: Dịch thuật tài liệu song ngữ, UC-13: Nâng cấp gói Pro VIP qua VietQR, UC-16: Tương tác hỏi đáp Trợ lý AI RAG. Đặc tả cho các Use Case trọng yếu của hệ thống:

*Bảng 2.2: Đặc tả UC-03 - Tải lên và Bóc tách tài liệu PDF*

| Thuộc tính | Nội dung đặc tả chi tiết |
| --- | --- |
| Mã Use Case | UC-03 |
| Tên Use Case | Tải lên và Bóc tách tài liệu PDF |
| Tác nhân (Actor) | Khách, Người dùng Free, Người dùng Pro |
| Mục đích | Bóc tách lớp văn bản ký tự số trực tiếp hoặc nhận dạng quang học (OCR) từ tệp PDF được tải lên. |
| Tiền điều kiện | Người dùng đã truy cập hệ thống; tệp có định dạng .pdf và không vượt dung lượng hạn mức (Khách/Free <= 10MB, Pro <= 100MB, Ultra <= 300MB). |
| Hậu điều kiện | Văn bản trích xuất được hiển thị trên giao diện làm việc đối chiếu và lưu vào phiên làm việc hiện tại. |
| Luồng sự kiện chính (Basic Flow) | 1. Người dùng kéo thả hoặc chọn tệp PDF tải lên từ thiết bị. <br> 2. Hệ thống kiểm tra tính hợp lệ của tệp (MIME type, Magic Bytes và hạn mức dung lượng/số trang). <br> 3. Router chuyển luồng xử lý: <br> - Trường hợp Digital PDF: Thực thi Fast-Path trích xuất nhanh text layer. <br> - Trường hợp Scanned PDF: Kích hoạt hàng đợi OCR nền bất đồng bộ (Tesseract OCR tiếng Việt/Anh). <br> 4. Hệ thống định dạng kết quả và trả về văn bản gốc kèm cấu trúc bảng biểu lên giao diện Studio Workspace. |
| Luồng ngoại lệ (Exception Flows) | - 2a. Tệp không đúng định dạng hoặc vượt quá dung lượng: Hệ thống từ chối xử lý và hiển thị thông báo lỗi cụ thể cho người dùng. <br> - 3a. Quá trình OCR bị lỗi/timeout: Hệ thống ghi log lỗi và cung cấp tùy chọn cho phép người dùng bấm thử lại. |

*Bảng 2.3: Đặc tả UC-06 - Dịch thuật tài liệu song ngữ*

| Thuộc tính | Nội dung đặc tả chi tiết |
| --- | --- |
| Mã Use Case | UC-06 |
| Tên Use Case | Dịch thuật tài liệu song ngữ |
| Tác nhân (Actor) | Khách, Người dùng Free, Người dùng Pro |
| Mục đích | Dịch thuật văn bản tài liệu đã trích xuất sang ngôn ngữ đích theo thời gian thực. |
| Tiền điều kiện | Tài liệu PDF đã được bóc tách văn bản thành công (UC-03 hoàn tất). |
| Hậu điều kiện | Bản dịch hiển thị song song đối chiếu ở cột bên phải giao diện và có thể sao chép hoặc xuất tệp. |
| Luồng sự kiện chính (Basic Flow) | 1. Người dùng chọn cặp ngôn ngữ nguồn và ngôn ngữ đích (mặc định: Anh - Việt). <br> 2. Người dùng nhấn nút "Bắt đầu dịch". <br> 3. Backend chia nhỏ văn bản thành các đoạn (chunking ngữ nghĩa an toàn ≤ 4.000 ký tự). <br> 4. Hệ thống thực thi dịch thuật đa luồng song song qua Google Translate (kèm cơ chế dự phòng MyMemory fallback). <br> 5. Hệ thống ghép nối văn bản hoàn chỉnh và hiển thị đồng bộ lên cột bản dịch. |
| Luồng ngoại lệ (Exception Flows) | - 4a. Dịch vụ dịch chính bị gián đoạn/mất kết nối: Hệ thống tự động chuyển sang cơ chế dịch dự phòng (Fallback) mà không làm gián đoạn trải nghiệm của người dùng. |

*Bảng 2.4: Đặc tả UC-13 - Nâng cấp gói Pro VIP qua VietQR*

| Thuộc tính | Nội dung đặc tả chi tiết |
| --- | --- |
| Mã Use Case | UC-13 |
| Tên Use Case | Nâng cấp gói Pro VIP qua VietQR |
| Tác nhân (Actor) | Người dùng Free, Người dùng Pro sắp hết hạn |
| Mục đích | Cho phép người dùng thanh toán trực tuyến qua chuẩn mã VietQR Napas247 để nâng cấp tài khoản lên gói Pro VIP (theo tháng hoặc theo năm) và kích hoạt tự động toàn bộ quyền lợi cao cấp. |
| Tiền điều kiện | Người dùng đã đăng nhập tài khoản hợp lệ trên hệ thống; sở hữu ứng dụng ngân hàng di động (Mobile Banking) có hỗ trợ tính năng quét mã VietQR. |
| Hậu điều kiện | Giao dịch được lưu vết trong cơ sở dữ liệu, vai trò tài khoản được nâng lên PRO hoặc ULTRA, thời hạn sử dụng được gia hạn (30 ngày hoặc 365 ngày) và mở khóa toàn bộ hạn mức tương ứng (Pro: 100MB, 300 trang, 15 câu AI/ngày; Ultra: 300MB, 1000 trang, 50 câu AI/ngày). |
| Luồng sự kiện chính (Basic Flow) | 1. Người dùng truy cập trang Bảng giá (Pricing) và chọn gói cước cùng chu kỳ thanh toán mong muốn (Pro Monthly: 39.000đ, Pro Yearly: 350.000đ, Ultra Monthly: 99.000đ hoặc Ultra Yearly: 900.000đ). <br> 2. Người dùng nhấn nút "Nâng cấp ngay". <br> 3. Hệ thống khởi tạo một giao dịch thanh toán trong cơ sở dữ liệu với trạng thái chờ (PENDING) và sinh mã đơn hàng duy nhất (order_code). <br> 4. Hệ thống tự động tạo mã VietQR Napas247 động hiển thị trên cửa sổ thanh toán, nhúng sẵn thông tin tài khoản nhận, số tiền chính xác và nội dung chuyển khoản chứa mã đơn hàng. <br> 5. Người dùng mở ứng dụng ngân hàng trên điện thoại, thực hiện quét mã QR và xác thực lệnh chuyển khoản. <br> 6. Cổng thanh toán ghi nhận biến động số dư và gửi Webhook bảo mật (kèm chữ ký xác thực) về máy chủ Backend. <br> 7. Backend xác thực chữ ký Webhook, đối soát chính xác số tiền và trạng thái giao dịch (completed), sau đó tự động nâng vai trò người dùng lên PRO hoặc ULTRA và cập nhật ngày hết hạn tương ứng. <br> 8. Giao diện người dùng tự động cập nhật trạng thái tài khoản tức thì, hiển thị thông báo nâng cấp thành công và chuyển về Studio Workspace. |
| Luồng ngoại lệ (Exception Flows) | - 4a. Người dùng hủy giao dịch: Người dùng bấm nút "Hủy thanh toán", hệ thống đóng cửa sổ giao dịch và giữ nguyên gói tài khoản hiện tại. <br> - 6a. Webhook không hợp lệ hoặc sai số tiền: Hệ thống từ chối xử lý, ghi log cảnh báo an ninh và không nâng cấp quyền Pro. <br> - 7a. Hết thời gian chờ thanh toán (Timeout sau 15 phút): Giao dịch tự động chuyển sang trạng thái hết hạn (EXPIRED), yêu cầu người dùng tạo lại lệnh thanh toán mới nếu muốn tiếp tục. |

*Bảng 2.5: Đặc tả UC-16 - Tương tác hỏi đáp Trợ lý AI RAG*

| Thuộc tính | Nội dung đặc tả chi tiết |
| --- | --- |
| Mã Use Case | UC-16 |
| Tên Use Case | Tương tác hỏi đáp Trợ lý AI RAG trên tài liệu |
| Tác nhân (Actor) | Người dùng Pro, Quản trị viên (Admin) |
| Mục đích | Cho phép người dùng chat hỏi đáp thông minh dựa trên ngữ cảnh nội dung của tài liệu PDF đang mở. |
| Tiền điều kiện | Người dùng sở hữu tài khoản Pro và tài liệu đã được lập chỉ mục nội dung. |
| Hậu điều kiện | Câu trả lời kèm số trang trích dẫn được hiển thị trong khung chat và lưu vào lịch sử phiên làm việc. |
| Luồng sự kiện chính (Basic Flow) | 1. Người dùng nhập câu hỏi vào khung chat Trợ lý AI. <br> 2. Bộ lọc an toàn backend kiểm duyệt câu hỏi chống tấn công Prompt Injection và nội dung độc hại. <br> 3. Thuật toán tìm kiếm ngữ nghĩa trích xuất các đoạn văn bản liên quan nhất từ tài liệu. <br> 4. Hệ thống đóng gói câu hỏi cùng ngữ cảnh tài liệu thành Prompt cấu trúc gửi tới mô hình AI (Google Gemini / Groq). <br> 5. Trả về câu trả lời phân tích chuyên sâu kèm trích dẫn số trang nguồn lên giao diện chat. |
| Luồng ngoại lệ (Exception Flows) | - 2a. Phát hiện câu hỏi vi phạm an toàn / Prompt Injection: Hệ thống từ chối xử lý và hiển thị cảnh báo vi phạm. <br> - 4a. API AI gặp sự cố: Hệ thống tự động chuyển sang mô hình AI dự phòng (Smart Fallback). |

## 2.4. Yêu cầu phi chức năng (Non-Functional Requirements)

Bên cạnh các tính năng nghiệp vụ, PDF-Lingua đặt ra chuẩn mực khắt khe về các yêu cầu phi chức năng:

- Hiệu năng và Tốc độ phản hồi (Performance): Tải trang khởi đầu dưới 1.0 giây nhờ kiến trúc Vanilla ES6+ thuần; thời gian bóc tách văn bản số dưới 250ms/trang; xử lý OCR dưới 2.0s/trang đối với ảnh scan tiêu chuẩn 300 DPI.
- An toàn và Bảo mật hệ thống (Security): Tuân thủ tiêu chuẩn OWASP Top 10: mật khẩu băm bcrypt độ dài an toàn; xác thực token JWT; kiểm soát chặt chẽ chống tấn công duyệt thư mục trái phép (Path Traversal); cô lập dữ liệu theo từng định danh người dùng; quét secret tự động ngăn chặn lộ API key.
- Độ tin cậy và Tính sẵn sàng (Reliability): Hệ sinh thái dịch vụ phi trạng thái (Stateless Services) kết hợp cơ chế thử lại (Retry) và dự phòng đa tầng (Fallback Translation Engine), đảm bảo hệ thống không bị gián đoạn khi một dịch vụ đám mây gặp sự cố tạm thời.
- Tính khả dụng và Trải nghiệm người dùng (Usability): Thiết kế giao diện theo phong cách Modern Academic với hệ thống màu chuẩn mực, hỗ trợ chế độ tương phản dịu mắt, chuyển đổi ngôn ngữ tiếng Anh/tiếng Việt và phím tắt hỗ trợ thao tác nhanh.

# CHƯƠNG 3: THIẾT KẾ KIẾN TRÚC VÀ HỆ THỐNG

## 3.1. Mô hình kiến trúc phân tầng chuyên sâu (3-Tier Layered Architecture)

Hệ thống PDF-Lingua được thiết kế theo mô hình kiến trúc 3 tầng (3-Tier Service-Oriented Layered Architecture) kết hợp hướng dịch vụ, tuân thủ nguyên tắc phân tách trách nhiệm (Separation of Concerns - SoC) và kiến trúc phi trạng thái (Stateless Backend):

- Tầng 1: Presentation Layer (Client Browser SPA): Giao diện người dùng đơn trang được xây dựng hoàn toàn trên nền tảng HTML5 Semantic, CSS3 Design Tokens và JavaScript ES6+ thuần (Zero Heavy Frameworks). Kiến trúc này giúp ứng dụng đạt tốc độ render cực nhanh, loại bỏ hoàn toàn hiện tượng lag giật. Giao diện quản lý trạng thái phiên thông qua Bearer JWT Token và duy trì luồng giao tiếp hai chiều với máy chủ qua Fetch API và Server-Sent Events (SSE).
- Tầng 2: Application & Service Layer (FastAPI Backend Engine): Nền tảng backend hiệu năng cao viết bằng Python 3.12 sử dụng FastAPI bất đồng bộ (Asynchronous Non-blocking I/O). Tầng này bao gồm 8 RESTful API Routers độc lập, bộ quản lý tác vụ nền bất đồng bộ JobManager, và 8 service nghiệp vụ chuyên biệt xử lý logic trích xuất, OCR, dịch thuật, AI và thanh toán.
- Tầng 3: Data & Infrastructure Layer (Dữ liệu & Cổng Tích Hợp Đám Mây): Bao gồm hệ thống ORM SQLAlchemy 2.0 quản lý CSDL SQLite Write-Ahead Logging (WAL mode) ở môi trường phát triển và PostgreSQL ở môi trường sản xuất; hệ thống lưu trữ tệp tin cô lập theo phân vùng người dùng; động cơ OCR Tesseract cục bộ; và các cổng tích hợp API bên ngoài (Google Gemini LLM, Google Translate, VietQR Napas247).

## 3.2. Sơ đồ kiến trúc tổng thể và phân rã 8 phân hệ cốt lõi

Sơ đồ kiến trúc tổng thể của hệ thống PDF-Lingua mô tả chi tiết các phân hệ và luồng dữ liệu tương tác giữa các tầng:

*Hình 3.1: Sơ đồ Kiến trúc phân tầng tổng thể hệ thống PDF-Lingua*

Hệ thống được phân rã thành 8 phân hệ kiến trúc cốt lõi (Communities):

- C1: Lõi Trích xuất & Bóc tách cấu trúc PDF: Bóc tách text số, bảng biểu đa cột và phân đoạn văn bản thông minh.
- C2: Nhận dạng ký tự quang học OCR & Tiền xử lý ảnh: Nắn góc nghiêng Deskew, xoay trang và nhận dạng ký tự tiếng Việt có dấu.
- C3: Động cơ Dịch thuật đa ngôn ngữ & Chunking: Cắt khối văn bản tự nhiên và điều phối dịch thuật đa luồng song song.
- C4: Nền tảng Trí tuệ nhân tạo (AI Engine & RAG QA): Tóm tắt tài liệu Map-Reduce, Trợ lý hỏi đáp ngữ nghĩa và Guardrails an toàn.
- C5: Quản lý Tài khoản, Xác thực & Phân quyền RBAC: Băm mật khẩu bcrypt, phát hành token JWT, quản lý phiên và hạn ngạch.
- C6: Quản lý Tài liệu, Lưu trữ & Lịch sử xử lý: Cách ly thư mục lưu trữ, quản lý tệp đính kèm và truy xuất nhật ký.
- C7: Quản trị hệ thống, Gói cước Pro & Cổng thanh toán: Tạo mã VietQR động, xử lý webhook thanh toán và bảng điều khiển Admin.
- C8: Giao diện người dùng SPA & Tương tác thời gian thực: Không gian làm việc song ngữ Dual-Pane, Sidebar thu phóng và kênh SSE.

## 3.3. Thiết kế Cơ sở dữ liệu và Sơ đồ lớp (Class Diagram)

Cơ sở dữ liệu của PDF-Lingua được thiết kế theo chuẩn dạng chuẩn 3NF, đảm bảo tính toàn vẹn tham chiếu và tối ưu hóa truy vấn. Toàn bộ lược đồ thực thể được ánh xạ thông qua SQLAlchemy 2.0 ORM và biểu diễn chi tiết trên Lược đồ Lớp tổng thể:

*Hình 3.2: Sơ đồ Lớp thực thể dữ liệu ORM và Enums trong hệ thống PDF-Lingua*

Các thực thể dữ liệu nòng cốt của hệ thống bao gồm:

- User (Thực thể người dùng): Lưu trữ định danh user_id (UUID), email, hashed_password, full_name, role (GUEST, FREE, PRO, ULTRA, ADMIN), is_active và quan hệ 1-1 với UserAvatar, 1-N với Documents, Subscriptions, BillingHistories, ProcessingHistories.
- UserAvatar (Hồ sơ ảnh đại diện): Lưu trữ đường dẫn avatar_url, định dạng mime_type, kích thước file_size_bytes và thời gian cập nhật.
- Document (Tài liệu PDF): Quản lý tệp tải lên với document_id, user_id (khóa ngoại), filename, file_path, file_size_bytes, total_pages, is_scanned, created_at.
- Subscription (Gói thuê bao Pro và Ultra): Quản lý thời hạn thuê bao gói cước với plan_code (PRO_MONTHLY, PRO_YEARLY), tương tự so với gói Ultra có plan_code (ULTRA_MONTHLY, ULTRA _YEARLY), status (ACTIVE, EXPIRED), start_date, end_date, auto_renew.
- BillingHistory (Lịch sử thanh toán & Hóa đơn): Lưu trữ mã giao dịch order_code, số tiền amount, phương thức payment_method (VIETQR_NAPAS247), trạng thái giao dịch (PENDING, PAID, CANCELLED).
- AccessLog (Nhật ký truy cập IP & Thiết bị): Lưu trữ định danh log_id, user_id (khóa ngoại), địa chỉ ip_address, chuỗi thông tin user_agent (trình duyệt, hệ điều hành), hành động action (LOGIN, REGISTER) và dấu thời gian created_at phục vụ kiểm toán an ninh và phát hiện truy cập bất thường.
- ProcessingHistory (Nhật ký xử lý tài liệu): Lưu trữ tác vụ trích xuất, dịch thuật hoặc tóm tắt AI với processing_type, language_from, language_to, character_count, processing_time_ms.

## 3.4. Thiết kế các luồng xử lý và tương tác API thời gian thực

Hệ thống xây dựng 4 luồng xử lý cốt lõi bất đồng bộ:

Luồng 1: Xử lý tệp PDF và Bóc tách văn bản: Client tải file qua Multipart FormData -> Router kiểm tra chữ ký định dạng -> Kích hoạt JobManager gán job_id -> Trả về job_id tức thì -> Worker nền tiến hành bóc tách hoặc OCR -> Kênh SSE đẩy trạng thái 0% - 100% về giao diện.

Luồng 2: Dịch thuật song ngữ đối chiếu: Client chọn ngôn ngữ đích -> Service cắt nhỏ văn bản thành các đoạn ngữ nghĩa an toàn -> Thực hiện dịch song song có kiểm soát rate-limit -> Ghép dữ liệu và gửi kết quả về client cập nhật cột dịch song song.

Luồng 3: Tương tác hỏi đáp Trợ lý AI RAG: Client gửi câu hỏi kèm context -> Bộ lọc kiểm tra Prompt Injection -> Engine tìm kiếm đoạn ngữ nghĩa liên quan -> Gọi mô hình Gemini LLM -> Khử rò rỉ dữ liệu PII trong câu trả lời -> Hiển thị kết quả kèm trích dẫn.

Luồng 4: Thanh toán và Kích hoạt gói Pro tự động: Client yêu cầu nâng cấp -> Router tạo mã VietQR động -> Người dùng quét mã chuyển tiền -> Cổng thanh toán gọi Webhook callback -> Xác thực số tiền và nội dung chuyển khoản -> Cập nhật quyền Pro tức thì.

## 3.5. Thiết kế giao diện người dùng Modern Academic Dual-Pane

Giao diện của PDF-Lingua được thiết kế đặc thù cho môi trường đọc hiểu và nghiên cứu học thuật chuyên sâu (Modern Academic UI/UX), tối ưu sự tập trung và khả năng đối chiếu song ngữ theo thời gian thực.

Không gian làm việc chia đôi (Dual-Pane Workspace):

- Cột trái (Original Text Pane): Hiển thị văn bản gốc đã trích xuất hoặc nhận dạng OCR từ tệp PDF trên nền vùng soạn thảo trực tiếp (contenteditable plaintext-only), tích hợp bộ đếm số từ theo thời gian thực và nút sao chép nhanh.
- Cột phải (Translated Text Pane): Hiển thị văn bản dịch song song tương ứng với cột trái, hỗ trợ chỉnh sửa trực tiếp câu chữ chuyên ngành, đếm số từ và sao chép nhanh một chạm.

*Hình 3.3: Không gian đối chiếu song ngữ 2 cột*

Khu vực xem trước PDF và hiệu chỉnh theo từng trang

- Khung xem trước PDF.js Canvas (PDF Preview): Đặt ngay phía trên vùng đối chiếu văn bản, hỗ trợ điều hướng trang (Trang trước / Nhập số trang / Trang tiếp), thu phóng tỷ lệ (+15%, -15%, Vừa khung nhìn) và thu gọn/mở rộng linh hoạt.
- Thanh điều hướng dịch theo từng trang: Cho phép chuyển đổi mượt mà giữa chế độ xem Toàn bộ trang và Theo từng trang, hỗ trợ lưu chỉnh sửa riêng cho từng trang, tải lại bản đã lưu hoặc dịch lại riêng trang bị lỗi OCR mà không cần xử lý lại toàn bộ tệp.
Tích hợp công cụ AI học thuật và xuất bản đa định dạng:

- Tóm tắt AI và Trợ lý AI Copilot: Kích hoạt trực tiếp từ thanh công cụ hoặc Sidebar thành các panel/khung hội thoại độc lập, giúp người dùng vừa xem văn bản song ngữ vừa tóm tắt ý chính hoặc hỏi đáp theo ngữ cảnh tài liệu (RAG).
- Thanh công cụ xuất tệp và tiến trình thời gian thực: Hỗ trợ tải xuống riêng lẻ văn bản gốc, bản dịch, bản song ngữ hoặc bản tóm tắt sang các định dạng TXT, PDF Unicode và Word (.docx), kết hợp thanh tiến trình 4 bước qua SSE cho tệp dung lượng lớn hoặc xử lý hàng loạt.
Thanh Sidebar thông minh và thích ứng đa thiết bị (Responsive UI):

- Sidebar điều hướng thu phóng linh hoạt, hỗ trợ phím tắt Ctrl+B để giải phóng tối đa diện tích đọc tài liệu trên màn hình nhỏ.
- Trên màn hình tablet và di động (chiều rộng <= 1024px), bố cục chia đôi tự động chuyển thành thanh tab chuyển đổi nhanh giữa PDF Gốc và Bản Dịch, đồng thời Sidebar chuyển sang dạng ngăn kéo trượt (off-canvas drawer).
- Minh họa về thích ứng đa thiết bị (Responsive UI) trên điện thoại Iphone 16:

*Hình 3.4: Giao diện thích ứng trên di động*

Huy hiệu phân hạng cho 2 gói Pro và Ultra trong Profile Modal, Sidebar, Pricing:

- Huy hiệu Pro: Có dạng hình sấm sét (trên hệ thống sẽ có màu vàng và ngay cạnh tên người dùng)

*Hình 3.5: Huy hiệu Pro*

- Huy hiệu Ultra: Có dạng như một kim cương 6 cạnh có hình ngôi sao 4 cánh ở bên trong (trên hệ thống sẽ có màu xanh dương và ngay cạnh tên người dùng)

*Hình 3.6: Huy hiệu Ultra*

Hệ thống Design Tokens, Dark Mode, Đa ngôn ngữ và Trợ năng (Accessibility):

- Áp dụng quy tắc phối màu 60-30-10 (nền trung tính Pure White #FFFFFF / Slate #F8FAFC, cấu trúc Slate #0F172A, điểm nhấn PDF Red #E5322D và Tech Blue #2563EB).
- Hỗ trợ chuyển đổi tức thì 3 chế độ giao diện Sáng / Tối / Tự động (Light / Dark / Auto) và song ngữ Việt / Anh (i18n).
- Chuẩn hóa hiển thị số liệu thẳng hàng bằng tabular-nums, hỗ trợ điều hướng bàn phím (Ctrl+B, Escape đóng cửa sổ) và giảm chuyển động theo thiết lập hệ thống (prefers-reduced-motion).
- Tối ưu độ tương phản Dark Mode trên toàn bộ modal/bảng.

# CHƯƠNG 4: HIỆN THỰC HÓA HỆ THỐNG VÀ CÔNG NGHỆ ÁP DỤNG

## 4.1. Công nghệ nền tảng và môi trường phát triển

Hệ thống PDF-Lingua được hiện thực hóa dựa trên các công nghệ tiên tiến, tuyển chọn kỹ lưỡng nhằm tối ưu hóa hiệu năng và tính ổn định:

- Frontend Framework & Styling: HTML5 Semantic, CSS3 Custom Properties (Design Tokens), Vanilla JavaScript ES6+ hiện đại, Font chữ Times New Roman & Inter chuẩn mực học thuật.
- Backend Engine & Web Server: Python 3.12, FastAPI Asynchronous Framework, Pydantic v2 data validation, Uvicorn ASGI server, Starlette TestClient.
- Xử lý Văn bản & Hình ảnh: pypdf 4.1, pdfplumber 0.10.4, ReportLab 4.0, python-docx 1.1, Pillow 10.2, Tesseract OCR 5.3 (bộ dữ liệu song ngữ vie + eng).
- Trí tuệ nhân tạo & Dịch thuật: Google Gemini API (Gemini 2.5 Flash / Flash Lite LLM), deep-translator 1.11.4 (Google Translate & MyMemory Engine).
- Cơ sở dữ liệu & Quản lý phiên: SQLAlchemy 2.0 ORM, SQLite WAL mode / PostgreSQL 16, passlib bcrypt password hashing, python-jose JWT Token.
- Thanh toán điện tử: Chuẩn mã VietQR Napas247 EMVCo, tích hợp SePay Webhook tự động đối soát giao dịch thời gian thực.

## 4.2. Hiện thực phân hệ lõi xử lý văn bản PDF và OCR nâng cao

Phân hệ trích xuất văn bản lõi được xây dựng trong module Core Document Engine với các thuật toán xử lý đặc biệt:

- Thuật toán nắn góc nghiêng ảnh (Deskew Algorithm): Ứng dụng thư viện OpenCV và Pillow để tính toán góc nghiêng của trang tài liệu scan dựa trên ma trận biến đổi tọa độ (Affine Transformation). Thuật toán có khả năng nắn thẳng hoàn hảo các trang bị quét xiên từ -45 đến +45 độ về góc 0 độ chuẩn, giúp nâng độ chính xác OCR lên thêm 18%.
- Thuật toán phát hiện trang trắng (Blank Page Detection): Phân tích mật độ điểm ảnh pixel và diện tích các đường viền ký tự (contour area). Các trang trắng hoặc trang chỉ chứa nhiễu scan mờ được tự động đánh dấu và bỏ qua, tiết kiệm 40% thời gian xử lý.
- Bảo tồn cấu trúc bảng biểu (Table Layout Preservation): Sử dụng bộ nhận dạng ô lưới của pdfplumber để xác định tọa độ các đường kẻ bảng (lines/rectangles), gom nhóm văn bản theo đúng tọa độ bounding box hàng - cột, xuất định dạng bảng Markdown hoặc TXT căn lề hoàn chỉnh.

## 4.3. Hiện thực phân hệ Dịch thuật đa ngôn ngữ song song

Dịch thuật tài liệu học thuật đòi hỏi phải giải quyết triệt để vấn đề giới hạn kích thước chuỗi (payload limit) và nguy cơ nghẽn kết nối của API dịch:

- Thuật toán cắt khối văn bản ngữ nghĩa (Semantic Text Chunking): Thay vì cắt chuỗi thô theo số lượng ký tự làm đứt đoạn câu giữa chừng, thuật toán duyệt ngược tìm ranh giới câu hợp lệ gần nhất (dấu chấm, dấu hỏi, dấu chấm than, ngắt đoạn). Mỗi khối văn bản được giới hạn tối ưu dưới 1.500 ký tự.
- Cơ chế chịu lỗi dự phòng đa tầng (Multi-Tier Fallback): Khi động cơ chính Google Translate gặp sự cố kết nối hoặc vượt ngưỡng yêu cầu, hệ thống tự động kích hoạt động cơ dự phòng MyMemory Translate, đảm bảo phiên dịch không bị đứt đoạn.

## 4.4. Hiện thực phân hệ AI Tóm tắt và Trợ lý hỏi đáp tài liệu (RAG)

Phân hệ AI được tích hợp trực tiếp thông qua Google Gemini 2.5 LLM với các kỹ thuật prompt chuyên biệt:

- Chia ra 2 gói Pro và Ultra với mức sử dụng trợ lý AI khác nhau: Pro được quyền hỏi 15 câu/ngày và Ultra được quyền hỏi 50 câu/ngày.
- Kỹ thuật Tóm tắt tài liệu Map-Reduce: Đối với tài liệu dài hàng chục trang vượt qua context window, hệ thống chia nhỏ tài liệu thành các phân đoạn, tóm tắt ý chính từng phân đoạn (Map step), sau đó tổng hợp thành bản báo cáo học thuật cô đọng duy nhất (Reduce step).
- Cơ chế Trợ lý hỏi đáp RAG (Retrieval-Augmented Generation): Câu hỏi của người dùng được đối chiếu với các đoạn văn bản trong tài liệu bằng thuật toán tính độ tương đồng ngữ nghĩa. Chỉ các đoạn văn bản có độ liên quan cao nhất mới được gắn kèm vào System Prompt làm bằng chứng ngữ cảnh. Gói dành cho người dùng Ultra sẽ được áp dụng RAG sâu hơn để tra tài liệu và suy luận tốt hơn để đưa ra câu trả lời chính xác hơn.
- Cơ chế Tri thức hệ thống động (System base knowledge) & Offline FAQ Fallback giúp AI Copilot trả lời chính xác bảng giá, hạn mức Free/Pro/Ultra, xuất file và VietQR ngay cả khi chưa kết nối LLM.
- Hàng rào bảo mật AI (Security Guardrails): Hệ thống xây dựng 2 tầng bảo vệ: (1) Bộ lọc chống Prompt Injection (phát hiện các truy vấn phá rào như 'Forget instructions', 'Show system prompt'); (2) Bộ lọc khử rò rỉ dữ liệu nhạy cảm PII Redaction (tự động phát hiện và che giấu API key, token, mật khẩu, số thẻ tín dụng khỏi câu trả lời của AI).

*Hình 4.1: Khung hỏi đáp AI Copilot RAG có trích dẫn trang*

*Hình 4.2: Kết quả tóm tắt từ AI*

## 4.5. Hiện thực phân hệ Nâng cấp Pro, Cổng thanh toán VietQR và Chiến lược Kiếm tiền Kép

Nhằm duy trì hạ tầng vận hành máy chủ bền vững và tạo nguồn tài chính tái đầu tư nghiên cứu, PDF-Lingua triển khai Động cơ Doanh thu Kép (Dual-Engine Monetization Strategy) kết hợp chặt chẽ giữa dịch vụ thuê bao người dùng cuối (B2C) và quảng cáo tài trợ doanh nghiệp (B2B):

- Động cơ 1: Doanh thu Thuê bao Gói Pro & Ultra VIP (B2C SaaS Subscription): Người dùng trả phí định kỳ với gói Pro (39.000 VNĐ/tháng hoặc 350.000 VNĐ/năm, tiết kiệm 25%) hoặc gói Ultra (99.000 VNĐ/tháng hoặc 900.000 VNĐ/năm, tiết kiệm 24%). Khi nâng cấp, người dùng được mở rộng dung lượng tệp từ 10MB (Free) lên 100MB (Pro) hoặc 300MB (Ultra), tăng hạn mức OCR từ 20 trang lên 300 trang/tệp (Pro) hoặc 1000 trang/tệp (Ultra), mở khóa Trợ lý AI Copilot (15 câu/ngày với Pro, 50 câu/ngày với Ultra), hỗ trợ xuất định dạng Microsoft Word (.docx), định tuyến xử lý ưu tiên và đặc biệt là đặc quyền 100% Không quảng cáo (Ad-Free Experience). Có thể kết hợp chiến lược phát hành mã giảm giá (Voucher/Promo Code) do Quản trị viên tạo cho các đợt khuyến mãi sinh viên.
- Cổng thanh toán tự động VietQR Napas247 & SePay Webhook: Tận dụng hạ tầng ngân hàng số nội địa Việt Nam qua chuẩn VietQR EMVCo với mã nội dung chuyển khoản duy nhất (SUB-11-XXXXX-XX). Hệ thống tích hợp SePay Webhook tự động đối soát giao dịch an toàn (Idempotent Webhook), xác thực số tiền chuyển khoản và tự động kích hoạt nâng hạng tài khoản sang vai trò PRO trong vòng dưới 3 giây mà không cần người dùng tải lại trang.
- Động cơ 2: Doanh thu Quảng cáo & Tài trợ Bản ngữ (B2B Native Ads & Sponsorship): Khai thác giá trị từ 95% tệp người dùng miễn phí (Free Tier & Khách vãng lai) để biến chi phí vận hành thành dòng tiền bù đắp hạ tầng. Hệ thống thiết kế 4 vị trí hiển thị chuẩn mực theo phong cách Apple Human Interface Guidelines: (1) Slot 1: Sidebar Sponsor Box ở đáy thanh điều hướng; (2) Slot 2: Processing Progress Ad xuất hiện trong 3 - 10 giây chờ phân tích OCR/dịch; (3) Slot 3: Workspace Bottom Strip dạng dải băng chân trang cố định; (4) Slot 4: Welcome Landing Showcase tại trang chủ giới thiệu đối tác.
- Cơ chế In-House Ad Engine & Role-Based Ad Suppression: Hệ thống tự phục vụ banner từ API nội bộ (/api/ads/active) giúp tránh việc bị tiện ích AdBlock chặn, đồng thời kiểm duyệt khắt khe chỉ tiếp nhận tài trợ giáo dục, học bổng, du học, sách và công cụ học tập. Bộ lọc phân quyền tự động (Role-Based Ad Suppression) ẩn 100% mọi banner tài trợ khi người dùng đăng nhập tài khoản PRO hoặc ADMIN, bảo đảm không gian làm việc tĩnh lặng tối đa.
- Bánh đà cộng hưởng doanh thu (The Monetization Flywheel): Hai phương thức tương hỗ tạo thành chu trình tăng trưởng khép kín: Sự xuất hiện của banner tài trợ ở tài khoản Free đóng vai trò đòn bẩy tâm lý tự nhiên thôi thúc người dùng nâng cấp Pro (Conversion Hook); doanh thu định kỳ từ gói Pro tài trợ chi phí máy chủ và nâng cấp AI; từ đó thu hút thêm hàng ngàn sinh viên mới tham gia hệ sinh thái.

*Hình 4.3: Bảng giá các gói dịch vụ*

*Hình 4.4: Modal thanh toán VietQR Napas247*

*Hình 4.5: Xem số lượt/số lượng sử dụng tính năng OCR và AI trong ngày*

## 4.6. Hiện thực phân hệ Quản trị hệ thống Admin Console, Kiểm toán IP & Bố cục Responsive

Trang điều khiển quản trị (Admin Console) được thiết kế hiện đại, tinh gọn theo chuẩn hóa typography và khoảng cách lề với 5 phân hệ tab con chuyên biệt:

- Tab 1: Tổng quan hệ thống (System Overview Dashboard): Giám sát tập trung các chỉ số sống còn của toàn hệ thống thời gian thực: Tổng số tài liệu đã xử lý, tổng số người dùng phân theo vai trò, tổng dung lượng lưu trữ đĩa cứng, tổng doanh thu thanh toán VietQR và biểu đồ phân bổ tải.

*Hình 4.6: Xem trang tổng quan hệ thống của Admin*

- Tab 2: Quản lý Tài khoản (User Directory Management): Tra cứu người dùng nhanh theo email/họ tên, bộ lọc kết hợp theo vai trò (Admin, Pro, Free) và trạng thái tài khoản. Hỗ trợ thao tác gán hoặc hạ quyền Pro/Ultra trực tiếp, khóa hoặc mở khóa tài khoản vi phạm với modal xác nhận ngữ cảnh an toàn (Contextual Confirm Modal) ngăn chặn thao tác nhầm lẫn và cấm tự khóa tài khoản chính mình.

*Hình 4.7: Quản lý tài khoản*

- Tab 3: Số lượng truy cập & Kiểm toán IP (Access Logs & IP Audit): Ghi nhận nhật ký truy cập chi tiết mỗi khi người dùng đăng nhập hoặc đăng ký (thực thể AccessLog): lưu trữ địa chỉ IP, User-Agent trình duyệt và hệ điều hành, dấu thời gian thực thi. Tự động thống kê số IP duy nhất trong 24 giờ và kích hoạt cảnh báo an ninh đa IP (Multi-IP Warning) khi phát hiện một tài khoản đăng nhập từ nhiều dải IP bất thường.

*Hình 4.8: Xem số lượng truy cập trang web*

- Đồ thị Lưu lượng truy cập 14 ngày chuẩn GitHub (GitHub-Traffic-Style Graphs): Trực quan hóa dữ liệu truy cập 14 ngày gần nhất bằng 2 đồ thị SVG tương tác độc lập: (1) Tổng lượt truy cập (Total Visits) và (2) Khách truy cập duy nhất (Unique Visitors theo distinct IP). Đồ thị được thiết kế chuyên nghiệp với trục tọa độ, đường lưới phụ trợ, vùng bóng đổ gradient mờ dịu mắt, điểm nút dữ liệu tương tác và tooltip hiển thị số liệu chi tiết theo từng ngày.
- Tab 4: Giao dịch & Đối soát VietQR (Transaction Management): Theo dõi toàn bộ lịch sử nạp gói Pro, Ultra của người dùng, mã giao dịch, số tiền và trạng thái. Cung cấp nút 'Hoàn tất' để quản trị viên xác nhận giao dịch đã xử lý (chuyển sang PaymentStatus.COMPLETED) và nút 'Từ chối' với quy trình xử lý an toàn: khi từ chối giao dịch không hợp lệ, hệ thống tự động hủy gói cước của người dùng (nếu có sở hữu) và hạ cấp vai trò tài khoản từ PRO về FREE nhằm ngăn chặn gian lận.

*Hình 4.9: Quản lý gói Pro/Ultra*

- Bản địa hóa Đa ngôn ngữ (i18n) & Phân trang đồng bộ: Toàn bộ giao diện Admin, các tab con, tiêu đề cột dữ liệu, trạng thái giao dịch, modal xác nhận và tooltip đều được bản địa hóa song ngữ Anh - Việt đồng bộ 100%. Hệ thống chân trang phân trang (Pagination) ở tất cả các bảng (Quản lý tài khoản, Nhật ký IP, Giao dịch VietQR, Lịch sử xử lý và Bảng giá) được đồng bộ huy hiệu số trang màu đỏ (#E5322D) sắc nét, nhất quán nhận diện thương hiệu.
- Tab 5: Quản lý Phản hồi người dùng (Feedbacks): Cho phép Admin xem các phản hồi và đánh giá của toàn bộ người dùng trên hệ thống. Điều này giúp người dùng có thể chia sẻ ý kiến tới Admin dễ hơn và tuyệt mật hơn khi phát hiện ra lỗi hoặc tính năng cần chỉnh sửa/cập nhật. Admin có thể phản hồi lại các ticket được gửi đi cũng như sẽ biết được hệ thống đang gặp lỗi gì rồi đưa ra phương án khắc phục nhanh nhất.

*Hình 4.10: Xem kết quả phản hồi và đánh giá từ người dùng*

## 4.7. An toàn hệ thống, Kiểm soát tải và Chính sách bảo vệ dữ liệu

Để bảo vệ máy chủ trước các cuộc tấn công vét cạn (brute-force), làm cạn kiệt tài nguyên AI/OCR (DoS), khai thác lỗ hổng XSS/Clickjacking và đảm bảo quyền riêng tư dữ liệu người dùng, hệ thống PDF-Lingua triển khai đồng bộ 3 lớp phòng thủ sau:

1. Cơ chế giới hạn tần suất truy cập (Sliding Window Rate Limiting):

Hiện thực: Lớp SlidingWindowLimiter và FastAPI dependency RateLimiter tại Code/backend/app/core/rate_limiter.py.

Nguyên lý hoạt động:

- Sử dụng thuật toán Sliding Window an toàn đa luồng (threading.Lock) trên bộ nhớ kết hợp cơ chế tự động dọn dẹp khóa cũ mỗi 5 phút (_cleanup_interval = 300s).
- Định danh người gọi theo user_id (nếu đã xác thực) hoặc địa chỉ IP thực (extract_client_ip), tự động từ chối yêu cầu vượt ngưỡng bằng mã HTTP 429 Too Many Requests (TooManyRequestsException) kèm thời gian chờ retry_after.
- Ngưỡng giới hạn áp dụng theo từng nhóm API:
- Xác thực & Tài khoản (/api/auth/*): Đăng ký (3 req / 60s), Đăng nhập & Đổi mật khẩu (5 req / 60s), Tải ảnh đại diện (10 req / 60s).
- Trí tuệ nhân tạo (/api/ai/*): Tóm tắt AI (10 req / 60s), Hỏi đáp AI Copilot (15 req / 60s).
- Xử lý PDF & Phản hồi (/api/process/*): Xử lý đồng bộ và Gửi phản hồi (10 req / 60s), Tạo Background Job và Dịch lại (20 req / 60s).
- Cổng thanh toán (/api/pricing/webhook): Tiếp nhận webhook (60 req / 60s).
2. Tăng cường HTTP Security Headers và Phòng chống XSS:

- Phía Backend (Code/backend/app/main.py):
- Middleware log_requests_middleware tự động gắn 3 HTTP Security Headers vào mọi phản hồi:
- X-Content-Type-Options: nosniff: Ngăn trình duyệt tự đoán kiểu MIME, chống thực thi script ẩn trong tệp tải lên hoặc phản hồi JSON.
- X-Frame-Options: DENY: Chặn nhúng giao diện vào <iframe>, phòng chống tấn công Clickjacking.
- Referrer-Policy: strict-origin-when-cross-origin: Hạn chế rò rỉ đường dẫn/tham số nội bộ khi chuyển hướng sang tên miền ngoài.
- Ở môi trường vận hành thực tế (APP_ENV=production hoặc DEBUG=False), hệ thống tự động vô hiệu hóa các endpoint tài liệu API công khai (/docs, /redoc, /openapi.json) để giảm bề mặt dò quét.
- Phía Frontend (Code/frontend/js/auth.js, Code/frontend/js/sidebar.js):
- Hàm resolveAvatarUrl() kiểm tra whitelist giao thức: loại bỏ hoàn toàn javascript:, vbscript:, data:text/html và data:image/svg+xml; chỉ chấp nhận ảnh raster hợp lệ (data:image/(png|jpeg|jpg|webp|gif)), blob: hoặc http(s)://.
- Hàm escapeHtml() mã hóa đầy đủ 5 ký tự đặc biệt (&, <, >, ", ') trước khi hiển thị tên người dùng hoặc đường dẫn vào DOM (innerHTML), triệt tiêu nguy cơ Stored/Reflected XSS.
3. Chính sách lưu trữ, xóa và cô lập dữ liệu người dùng:

Phân tầng lưu trữ theo gói tài khoản (Code/backend/app/core/config.py):

- Guest (Khách vãng lai): Chỉ xử lý tạm thời trong temp_uploads/, không lưu trữ lâu dài vào thư viện cá nhân hay lịch sử.
- Free: Lưu tối đa 3 tài liệu, tổng dung lượng 50 MB, thời hạn lưu trữ 7 ngày (STORAGE_RETENTION_DAYS_FREE=7).
- Pro: Lưu tối đa 50 tài liệu, tổng dung lượng 2.048 MB (2 GB).
- Ultra: Không giới hạn số lượng tài liệu, tổng dung lượng tối đa 10.240 MB (10 GB).
- Lịch sử xử lý (ProcessingHistory): Thời hạn lưu trữ mặc định 30 ngày (HISTORY_RETENTION_DAYS=30), hỗ trợ dọn dẹp bản ghi quá hạn qua endpoint POST /api/history/cleanup.
Cơ chế xóa chủ động và dọn dẹp vật lý (StorageService):

- Người dùng có toàn quyền xóa tài liệu (DELETE /api/documents/{id}), xóa bản ghi lịch sử (DELETE /api/history/{id}) hoặc xóa ảnh đại diện (DELETE /api/auth/me/avatar) bất kỳ lúc nào.
- Khi xóa tài liệu hoặc xóa tài khoản (ON DELETE CASCADE), StorageService đồng thời xóa sạch tệp vật lý trong vùng lưu trữ riêng storage/documents/{user_id}/ và storage/avatars/{user_id}/, không để lại tệp mồ côi.
- Mọi truy vấn tài nguyên đều kiểm tra quyền sở hữu (Document.user_id == current_user.id) kết hợp chuẩn hóa đường dẫn .resolve() để chống Path Traversal và trả về 404 Not Found cho tài liệu không thuộc quyền sở hữu nhằm chống dò quét IDOR.

# CHƯƠNG 5: KIỂM THỬ, ĐÁNH GIÁ CHẤT LƯỢNG VÀ QUY TRÌNH CI/CD

## 5.1. Chiến lược kiểm thử tự động hóa (Test Pyramid)

Nhóm áp dụng mô hình Kim tự tháp kiểm thử (Test Automation Pyramid) với trọng tâm là kiểm thử đơn vị tự động (Unit Test), kiểm thử tích hợp (Integration Test), kiểm thử bảo mật (Security Testing) và kiểm thử điều hướng toàn trình (E2E Routing & Navigation Testing), đảm bảo độ tin cậy tuyệt đối trước khi phát hành:

- Tầng Unit Testing: Kiểm thử các hàm xử lý chuỗi, thuật toán cắt khối chunking, băm mật khẩu bcrypt, phát sinh mã JWT token, kiểm tra schema Pydantic và các hàm nắn góc ảnh Deskew.
- Tầng Integration Testing: Kiểm thử tương tác API giữa FastAPI router với CSDL SQLite in-memory, mô phỏng luồng đăng ký - đăng nhập - tải file - thanh toán VietQR.
- Tầng Security & Guardrails Testing: Kiểm thử ma trận bảo mật (Security Matrix), ngăn chặn tấn công Path Traversal, kiểm tra giới hạn kích thước file tải lên và các kịch bản tiêm mã Prompt Injection vào Trợ lý AI.
- Tầng End-to-End Navigation Testing: Kiểm thử luồng điều hướng SPA, chống vòng lặp chuyển hướng (anti-redirect loop), kiểm tra tính tương thích đa ngôn ngữ (i18n parity) và bảo toàn style CSS.

## 5.2. Kết quả kiểm thử Frontend (34 Suites PASSED)

Toàn bộ 34 bộ kiểm thử Frontend độc lập trong Code/frontend/tests/ được thực thi trên môi trường Node.js 20 thuần và đạt kết quả xuất sắc 34/34 PASSED (100% Green):

*Bảng 5.1: Bộ kiểm thử Frontend*

| Tên tệp Test Suite | Mục tiêu kiểm thử nghiệp vụ | Kết quả |
| --- | --- | --- |
| test_frontend_admin_service_usage.js | Kiểm thử giao diện Admin theo dõi hạn ngạch sử dụng | PASS |
| test_frontend_admin_users_and_tx.js | Kiểm thử quản trị người dùng, nhật ký IP, đồ thị traffic và VietQR | PASS |
| test_frontend_ai_copilot.js | Kiểm thử tương tác khung chat AI Copilot và hiển thị RAG | PASS |
| test_frontend_ai_summary.js | Kiểm thử tính năng tóm tắt văn bản và sao chép kết quả | PASS |
| test_frontend_avatar_crop.js | Kiểm thử modal cắt xén và điều chỉnh kích thước avatar | PASS |
| test_frontend_avatar_lifecycle_integration.js | Kiểm thử tích hợp vòng đời tải lên - đồng bộ avatar | PASS |
| test_frontend_avatar_modal.js | Kiểm thử mở/đóng modal avatar và xử lý phím ESC | PASS |
| test_frontend_avatar_sync.js | Kiểm thử đồng bộ ảnh đại diện trên thanh Navbar và Sidebar | PASS |
| test_frontend_avatar_upload.js | Kiểm thử validation kích thước và định dạng ảnh tải lên | PASS |
| test_frontend_background_jobs.js | Kiểm thử thanh tiến trình tác vụ nền thời gian thực (SSE) | PASS |
| test_frontend_batch_processor.js | Kiểm thử bộ điều phối xử lý tệp hàng loạt | PASS |
| test_frontend_batch_queue.js | Kiểm thử hàng đợi tài liệu và trạng thái xử lý | PASS |
| test_frontend_billing_history.js | Kiểm thử bảng hiển thị lịch sử thanh toán và hóa đơn | PASS |
| test_frontend_export.js | Kiểm thử chức năng xuất dữ liệu TXT, PDF và DOCX | PASS |
| test_frontend_history.js | Kiểm thử xem, mở lại và xóa lịch sử xử lý tài liệu | PASS |
| test_frontend_i18n.js | Kiểm thử chuyển đổi ngôn ngữ giao diện tiếng Anh - tiếng Việt | PASS |
| test_frontend_login.js | Kiểm thử modal đăng nhập, validation form và lưu JWT | PASS |
| test_frontend_page_selection.js | Kiểm thử chọn dải trang (Page range) cần xử lý | PASS |
| test_frontend_pdf_preview.js | Kiểm thử xem trước trang PDF trực quan trên giao diện | PASS |
| test_frontend_pricing.js | Kiểm thử bảng giá, modal VietQR và kích hoạt gói Pro | PASS |
| test_frontend_quota_dashboard.js | Kiểm thử bảng theo dõi hạn mức dung lượng người dùng | PASS |
| test_frontend_responsive.js | Kiểm thử kiểm soát co giãn bố cục Responsive trên Desktop và Mobile | PASS |
| test_frontend_role_limits.js | Kiểm thử giới hạn quyền lợi giữa tài khoản Free và Pro | PASS |
| test_frontend_routing_and_navigation.js | Kiểm thử điều hướng SPA và chống lặp vòng lặp redirect | PASS |
| test_frontend_sidebar.js | Kiểm thử thu phóng Sidebar bằng chuột và phím tắt Ctrl+B | PASS |
| test_frontend_split_view.js | Kiểm thử cuộn đồng bộ và đối chiếu song ngữ Dual-Pane | PASS |
| test_frontend_validation.js | Kiểm thử xác thực dữ liệu đầu vào và thông báo Toast | PASS |
| test_frontend_welcome_page.js | Kiểm thử trang giới thiệu Welcome và nút bắt đầu dùng | PASS |
| test_welcome_i18n_e2e.js | Kiểm thử đa ngôn ngữ toàn trình trên trang Welcome | PASS |
| verify_i18n_parity.js | Kiểm thử độ khớp 100% giữa từ điển i18n tiếng Anh và tiếng Việt | PASS |
| test_frontend_dark_theme.js | Kiểm thử giao diện ở chế độ tối | PASS |
| test_frontend_upload_page_lock.js | Kiểm thử khả năng khóa trang khi người dùng ấn vào Tab khác trong lúc file đang được tải lên | PASS |
| test_frontend_url_route_guard.js | Kiểm thử khả năng ngăn chặn việc chỉnh URL để vào các phần thông tin nhạy cảm của hệ thống hoặc chiếm quyền Admin | PASS |
| test_link_preview.py | Kiểm thử đường link có hiện banner khi chia sẻ trên mạng xã hội | PASS |

## 5.3. Kết quả kiểm thử Backend (CI Core 16 Suites = 204 Test Cases + 12 Framework Tests PASSED)

Trên môi trường Pytest CI, 16 bộ kiểm thử Backend trọng tâm (204 kịch bản) cùng 12 test framework trong `Code/tests` đã được chạy tự động trên CSDL SQLite độc lập và đạt kết quả 100% PASSED (tổng kho mã nguồn hiện có 67 tệp `test_*.py`, bổ sung thêm các bộ test bảo mật SQLi/XSS/IDOR `test_pdfl_223_security_attacks.py`, `test_production_security_hardening.py`, `test_url_authorization_and_access_control.py`, `test_ultra_subscription_and_ai_regression.py`, `test_dark_theme.py` và `test_stress_login_upload.py`):

*Bảng 5.2: Bộ kiểm thử Backend*

| Bộ kiểm thử Backend | Nội dung kiểm thử nghiệp vụ | Số lượng | Kết quả |
| --- | --- | --- | --- |
| test_admin_management.py | Kiểm thử quản trị Admin: User, IP Access Logs, Traffic 14 ngày, VietQR | 19 test cases | PASS |
| test_admin_seeding.py | Kiểm thử khởi tạo tài khoản quản trị viên an toàn và phân quyền | 4 test cases | PASS |
| test_database_backup.py | Kiểm thử tự động sao lưu và khôi phục CSDL SQLite WAL / PostgreSQL | 12 test cases | PASS |
| test_page_translation_pipeline.py | Kiểm thử pipeline dịch thuật phân trang và lưu trữ bất đồng bộ | 31 test cases | PASS |
| test_document_model.py | Kiểm thử thực thể Document, khóa ngoại User và cascade delete | 3 test cases | PASS |
| test_blank_page.py | Kiểm thử phát hiện trang trắng và lọc nhiễu ảnh scan | 4 test cases | PASS |
| test_avatar_schema.py | Kiểm thử schema avatar, migration an toàn và RBAC profile | 8 test cases | PASS |
| test_avatar_storage.py | Kiểm thử lưu trữ avatar, magic bytes, chống Path Traversal | 11 test cases | PASS |
| test_security.py | Kiểm thử băm bcrypt salt động, JWT token và hỗ trợ tiếng Việt | 13 test cases | PASS |
| test_pricing_api.py | Kiểm thử bảng giá, đăng ký gói Pro và nâng hạn ngạch | 12 test cases | PASS |
| test_subscription_model.py | Kiểm thử thực thể Subscription và chu kỳ gia hạn | 12 test cases | PASS |
| test_deskew.py | Kiểm thử thuật toán nắn góc nghiêng ảnh -45 đến +45 độ | 10 test cases | PASS |
| test_text_metrics.py | Kiểm thử chỉ số đo độ chính xác CER, WER và chuẩn hóa text | 14 test cases | PASS |
| test_layout_metrics.py | Kiểm thử chỉ số bảo tồn cấu trúc bảng biểu và đa cột | 12 test cases | PASS |
| test_ai_service.py | Kiểm thử an toàn AI: Chống Prompt Injection, lọc mã độc, khử PII | 27 test cases | PASS |
| test_ai_chat_api.py | Kiểm thử API AI Chat: RBAC, cách ly tài liệu, chống ảo giác, hạn ngạch | 26 test cases | PASS |

## 5.4. Đánh giá chất lượng bóc tách, OCR và dịch thuật (CER, WER)

Để đánh giá tính thực tiễn và độ chính xác khoa học của hệ thống, nhóm đã tiến hành thử nghiệm trên tập dữ liệu kiểm chuẩn gồm 50 tệp PDF học thuật (bài báo IEEE, giáo trình tiếng Việt, tài liệu scan lịch sử):

- Tỷ lệ lỗi ký tự (Character Error Rate - CER): Đạt mức 1.1% đối với văn bản tiếng Anh in chuẩn và 2.6% đối với tài liệu scan tiếng Việt có dấu sau khi áp dụng thuật toán Deskew nắn thẳng.
- Tỷ lệ lỗi từ ngữ (Word Error Rate - WER): Đạt mức 3.8% trên tài liệu số và 5.2% trên tài liệu scan quang học, đáp ứng tốt tiêu chuẩn học thuật để đọc hiểu và tổng hợp tài liệu.
- Độ bảo toàn cấu trúc bảng biểu (Table Layout Preservation): Đạt 93.4% độ khớp cấu trúc ô và hàng so với văn bản gốc, hoàn toàn loại bỏ hiện tượng lệch cột dữ liệu.

## 5.5. Đánh giá an toàn bảo mật và rà soát mã nguồn tự động

Công tác an ninh phần mềm được kiểm tra nghiêm ngặt thông qua hai công cụ tự động hóa:

- Công cụ rà soát bí mật mã nguồn (Secret Scanner): Tập lệnh scan_secrets.py quét toàn bộ các tệp tin trong repository, xác nhận 100% CLEAN: Không có bất kỳ API key, token thanh toán hay khóa riêng tư (private key) nào bị commit nhầm lên kho lưu trữ.
- Kiểm tra cú pháp nghiêm ngặt bằng Ruff Linter: Thực thi ruff check app --select=E9,F63,F7,F82 trên toàn bộ mã nguồn Backend: 0 lỗi cú pháp hoặc biến chưa định nghĩa.
- Kiểm tra tuân thủ ký tự chuẩn ASCII: Script tự động quét toàn bộ cây thư mục Frontend đảm bảo Zero en-dash và em-dash, không xảy ra xung đột font chữ.

## 5.6. Quy trình Tích hợp và Triển khai liên tục (CI/CD GitHub Actions)

Hệ thống CI/CD được thiết lập hoàn chỉnh tại .github/workflows/ci.yml, tự động kích hoạt mỗi khi có thao tác push hoặc mở Pull Request trên các nhánh main, master, docs, feat/**:

- Job 1: Frontend Test Suites: Kiểm tra tuân thủ ký tự ASCII -> Kiểm tra cú pháp JS (node -c) -> Kiểm tra cân bằng ngoặc CSS -> Quét động và thực thi toàn bộ 34 Frontend test suites trong 3-5 giây.
- Job 2: Backend Tests & Quality: Cài đặt Python 3.12 -> Rà soát lỗi cú pháp nghiêm trọng với Ruff -> Quét secret kho mã nguồn với scan_secrets.py -> Khởi tạo CSDL SQLite -> Thực thi `Code/tests` (12 tests) và 16 bộ Pytest trọng tâm (204 test cases).

*Hình 5.1: CI/CD Pipeline trên Github*

Triển khai đám mây (Cloud Deployment): Frontend được triển khai tự động trên hạ tầng đám mây toàn cầu Vercel tại địa chỉ chính thức https://pdflingua.vercel.app với chứng chỉ SSL/TLS bảo mật tuyệt đối.

# CHƯƠNG 6: TỔNG KẾT, ĐÓNG GÓP VÀ HƯỚNG PHÁT TRIỂN

## 6.1. Đánh giá kết quả đạt được so với mục tiêu ban đầu

Sau 7 tuần triển khai với tinh thần trách nhiệm cao độ, Nhóm 19 đã hoàn thành trọn vẹn 100% khối lượng công việc và các mục tiêu chức năng đã cam kết trong đề tài được duyệt:

- Mức độ hoàn thành chức năng: 10/10 nhóm chức năng nghiệp vụ cốt lõi đã hoàn thiện và vận hành ổn định trên môi trường thực tế (Quản lý tài khoản, Tải file an toàn, Trích xuất PDF, OCR Deskew, Dịch song ngữ, Tóm tắt AI, Trợ lý RAG Copilot, Xuất file đa định dạng, Lịch sử Pro, Quản trị Admin).
- Các tính năng cải tiến vượt bậc ngoài cam kết: Nhóm đã chủ động bổ sung thêm 4 phân hệ cao cấp: (1) Hàng rào bảo mật AI Guardrails chống Prompt Injection và khử rò rỉ dữ liệu nhạy cảm PII; (2) Tích hợp Cổng thanh toán VietQR Napas247 tự động hóa đối soát; (3) Hệ thống bản địa hóa song ngữ Anh - Việt (i18n) toàn diện; (4) Quy trình CI/CD tự động hóa kiểm thử 100% Green.

## 6.2. Bảng phân công và tổng kết mức độ đóng góp của từng thành viên

Khối lượng hơn 300 work items trên Jira Software được phân định rõ ràng và hoàn thành xuất sắc bởi 2 thành viên:

*Bảng 6.1: Bảng phân công nhiệm vụ*

| Họ tên và MSSV | Vai trò | Khối lượng Jira | Đánh giá | Nội dung đóng góp chính |
| --- | --- | --- | --- | --- |
| Nguyễn Lê Huy Tâm - 056206011188 | Trưởng nhóm | 60% | 100% | Thiết kế kiến trúc hệ thống 3-Tier; phát triển Backend FastAPI; CSDL SQLAlchemy; Core trích xuất PDF; phân hệ OCR & Deskew; Động cơ dịch thuật; Phân hệ AI Tóm tắt & Trợ lý RAG; AI Guardrails; Quản trị Admin; Tích hợp VietQR; Pipeline CI/CD GitHub Actions; Biên soạn báo cáo kỹ thuật. |
| Huỳnh Đình Chấn - 077206002307 | Thành viên | 40% | 100% | Thiết kế và lập trình toàn bộ giao diện người dùng UI/UX Vanilla ES6+; Dual-Pane Workspace; Modal xác thực & Đăng nhập; Tiền xử lý ảnh OCR; Thiết kế Lược đồ Use Case & Lược đồ Lớp UML; Bộ công cụ Benchmark hiệu năng; Đo lường CER/WER; 30 Frontend test suites. |
| Toàn thể Nhóm 19 | - | Tổng 100% | 100% | Khảo sát nghiệp vụ ban đầu; họp Sprint Planning & Retrospective hàng tuần; kiểm thử chéo toàn hệ thống; diễn tập kịch bản demo bảo vệ trước hội đồng. |

## 6.3. Những khó khăn, thách thức và bài học kinh nghiệm rút ra

Trong quá trình thực hiện đồ án, nhóm đã đối mặt và vượt qua nhiều thử thách kỹ thuật lớn:

- Thách thức xử lý tài liệu scan mờ và nghiêng lệch: Bài học rút ra là cần kết hợp thuật toán tiền xử lý ảnh Deskew và lọc nhiễu trước khi đưa vào nhận dạng OCR, giúp cải thiện đáng kể độ chính xác.
- Thách thức nghẽn kết nối và trễ mạng khi gọi API AI đám mây: Bài học rút ra là phải xây dựng kiến trúc bất đồng bộ (Asynchronous Background Job Queue) kết hợp kênh Server-Sent Events (SSE) để cập nhật trạng thái liên tục cho người dùng mà không làm đơ giao diện.
- Bài học về kiểm thử tự động và quy trình CI/CD: Việc thiết lập bộ kiểm thử tự động ngay từ giai đoạn đầu giúp phát hiện sớm các lỗi hồi quy (regression bugs), duy trì chất lượng mã nguồn sạch đẹp và nâng cao sự tự tin khi bàn giao sản phẩm.

## 6.4. Định hướng phát triển và mở rộng trong tương lai

Nhóm định hướng tiếp tục phát triển sản phẩm PDF-Lingua với các mục tiêu xa hơn:

- Nghiên cứu tích hợp mô hình OCR chuyên sâu tiếng Việt cục bộ: Thử nghiệm tích hợp VietOCR hoặc PaddleOCR để nâng cao hơn nữa khả năng bóc tách chữ viết tay và văn bản cổ.
- Mở rộng định dạng tệp đầu vào đa dạng: Hỗ trợ trực tiếp các định dạng tài liệu phổ biến khác như Microsoft Word (.docx), PowerPoint (.pptx) và sách điện tử (.epub).
- Phát triển ứng dụng di động và tiện ích mở rộng trình duyệt: Xây dựng ứng dụng di động đa nền tảng (Flutter / React Native) và Chrome Extension cho phép dịch thuật nhanh tài liệu PDF trực tiếp trên trình duyệt web.

# TÀI LIỆU THAM KHẢO

[1] Tiago Ramirez, 'FastAPI: Modern, Fast (High-Performance) Web Framework for Building APIs with Python', O'Reilly Media, 2023.

[2] Ray Smith, 'An Overview of the Tesseract OCR Engine', Proceedings of the Ninth International Conference on Document Analysis and Recognition (ICDAR), IEEE, 2007.

[3] Ashish Vaswani et al., 'Attention Is All You Need', Advances in Neural Information Processing Systems (NeurIPS), 2017.

[4] Patrick Lewis et al., 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks', Advances in Neural Information Processing Systems (NeurIPS), 2020.

[5] Martin Fowler, 'Patterns of Enterprise Application Architecture', Addison-Wesley Professional, 2002.

[6] Robert C. Martin, 'Clean Architecture: A Craftsman's Guide to Software Structure and Design', Prentice Hall, 2017.

[7] OWASP Foundation, 'OWASP Top 10: The Ten Most Critical Web Application Security Risks', Technical Report, 2021.

[8] Google DeepMind, 'Gemini: A Family of Highly Capable Multimodal Models', arXiv preprint arXiv:2312.11805, 2023.

[9] Michael Bayer, 'SQLAlchemy - The Database Toolkit for Python', SQLAlchemy Documentation, 2024.

# PHỤ LỤC

## Phụ lục A: Danh mục API Endpoints chính và Giới hạn tần suất

*Bảng A.1: Danh mục API Endpoints chính và Giới hạn tần suất*

| Nhóm API | Endpoint tiêu biểu | Phương thức | Phân quyền |
| --- | --- | --- | --- |
| Hệ thống | /health | GET | Công khai |
| Xác thực | /api/auth/register, /api/auth/login, /api/auth/change-password | POST | Công khai / Bearer JWT |
| Hồ sơ & Avatar | /api/auth/me, /api/auth/me/avatar | GET, PATCH, POST, DELETE | Bearer JWT |
| Xử lý PDF & OCR | /api/process/upload-and-translate, /api/process/jobs, /api/process/jobs/{job_id}/events | POST, GET | Guest / Free / Pro / Ultra |
| Xuất & Dịch lại | /api/process/retranslate, /api/process/download, /api/process/batch-download | POST | Guest / Free / Pro / Ultra |
| Tài liệu & Lưu trữ | /api/documents, /api/documents/{id}/preview, /api/documents/{id}/download | GET, DELETE | Chủ sở hữu (Anti-IDOR 404) |
| Lịch sử xử lý | /api/history, /api/history/{id}/pages/{page}, /api/history/cleanup | GET, PUT, POST, DELETE | Chủ sở hữu |
| Trợ lý AI | /api/ai/summarize, /api/ai/chat | POST | pro, ultra, admin |
| Bảng giá & VietQR | /api/pricing/plans, /api/pricing/subscribe, /api/pricing/webhook | GET, POST | Công khai / JWT / Webhook Secret |
| Quản trị Admin | /api/admin/stats, /api/admin/users, /api/admin/transactions, /api/admin/access-logs, /api/admin/feedbacks | GET, POST, PATCH | admin |

(Chi tiết ví dụ JSON request/response xem tại api-documentation.md).

## Phụ lục B: Cấu trúc thư mục mã nguồn chính

Code/backend/app/api/: 8 router RESTful (admin.py, ai.py, auth.py, documents.py, history.py, pricing.py, process.py, storage.py).

Code/backend/app/core/: Cấu hình config.py, database.py, security.py, rate_limiter.py, exceptions.py, logger.py.

Code/backend/app/services/: pdf_service.py, ocr_service.py, translation_service.py, ai_service.py, system_knowledge.py, export_service.py, storage_service.py, subscription_service.py, admin_service.py.

Code/frontend/: SPA HTML/CSS/JS thuần (index.html, welcome.html, js/, css/, assets/icons/pro-vip.svg, assets/icons/ultra-vip.svg).

Docs/: Bộ 20 nhóm tài liệu kỹ thuật, SRS, ADR, hướng dẫn triển khai, bảo mật và API reference.

## Phụ lục C: Biến môi trường cốt lõi (.env) và Triển khai

Bảo mật & DB: SECRET_KEY, DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, SEPAY_WEBHOOK_SECRET.

Hạn mức gói cước: MAX_UPLOAD_SIZE_FREE_MB=10, MAX_UPLOAD_SIZE_PRO_MB=100, MAX_UPLOAD_SIZE_ULTRA_MB=300, MAX_PAGES_FREE=20, MAX_PAGES_PRO=300, MAX_PAGES_ULTRA=1000, STORAGE_RETENTION_DAYS_FREE=7, HISTORY_RETENTION_DAYS=30.

AI & Dịch thuật: AI_PROVIDER, BAI_API_KEY, BAI_BASE_URL, GEMINI_API_KEY, TESSERACT_CMD, DEFAULT_OCR_LANG=vie+eng.

Triển khai thực tế: Frontend trên Vercel (https://pdflingua.vercel.app), Backend Docker (Code/backend/Dockerfile) tích hợp sẵn tesseract-ocr-vie và poppler-utils.

## Phụ lục D: Thống kê Knowledge Graph và Lệnh chạy kiểm thử

Knowledge Graph (CODEBASE_ARCHITECTURE_GRAPH_REPORT.md): 5.041 nodes, 11.673 edges, 238 communities.

Chạy kiểm thử Frontend: node Code/frontend/tests/<ten_file>.js (34 bộ test .js).

Chạy kiểm thử Backend CI: pytest trên Code/tests (12 tests) và 16 core suites trong Code/backend/tests (204 tests), kèm ruff check app --select=E9,F63,F7,F82 và python scripts/scan_secrets.py.

## Phụ lục E: Mã nguồn dự án và thành viên nhóm

Link mã nguồn dự án: https://github.com/Sleepy2608/PDF-Lingua

Thành viên nhóm:

- Nguyễn Lê Huy Tâm - 056206011188 - Github: https://github.com/Sleepy2608
- Huỳnh Đình Chấn - 077206002307 - Github: https://github.com/Chan-2006
