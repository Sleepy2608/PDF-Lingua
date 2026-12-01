"""
PDF-Lingua System Knowledge Base & Offline FAQ Responder.

Provides a unified, settings-driven text summary of PDF-Lingua's plans,
quotas, features, export formats, billing, security, and usage guide so both
online LLMs and offline fallback mode can answer system questions accurately.
"""

import re
from app.core.config import settings


SYSTEM_INFO_PATTERNS: list[str] = [
    r"(?i)\bpdf[-\s]?lingua\b",
    r"(?i)\b(gói\s+(free|miễn\s+phí|pro|ultra)|gói\s+cước|bảng\s+giá|giá\s+gói|nâng\s+cấp|vietqr)\b",
    r"(?i)\b(free|pro|ultra)\b.{0,30}\b(plans?|tiers?|pricing|limits?|quotas?|features?)\b",
    r"(?i)\b(pricing|plans?|tiers?|quotas?|subscription)\b.{0,30}\b(free|pro|ultra|pdf[-\s]?lingua)\b",
    r"(?i)\b(hạn\s+mức|giới\s+hạn\s+(tải|upload|trang|ocr|lưu\s+trữ|copilot)|quyền\s+lợi\s+gói)\b",
    r"(?i)\b(upload|page|ocr|daily|storage)\b.{0,20}\blimits?\b",
    r"(?i)\b(xuất\s+(file|tệp|docx|word)|định\s+dạng\s+(hỗ\s+trợ|tải\s+xuống|xuất)|export\s+formats?)\b",
    r"(?i)\b(cách\s+sử\s+dụng\s+(hệ\s+thống|web|trang\s+web)|hướng\s+dẫn\s+sử\s+dụng|liên\s+hệ\s+hỗ\s+trợ)\b",
    r"(?i)\b(how\s+to\s+use\s+(this\s+app|the\s+system)|contact\s+support)\b",
]


def is_system_info_intent(query: str) -> bool:
    """Return True when the user is explicitly asking about PDF-Lingua system info, plans, or usage."""
    if not query or not query.strip():
        return False
    cleaned = query.strip()
    return any(re.search(pat, cleaned) for pat in SYSTEM_INFO_PATTERNS)


def get_system_knowledge_summary(lang: str = "vi") -> str:
    """
    Build a complete text summary of PDF-Lingua's features, pricing tiers,
    quotas (synced dynamically from settings), billing, security, and support.
    """
    free_mb = settings.MAX_UPLOAD_SIZE_FREE_MB
    pro_mb = settings.MAX_UPLOAD_SIZE_PRO_MB
    ultra_mb = settings.MAX_UPLOAD_SIZE_ULTRA_MB

    free_pages = settings.MAX_PAGES_FREE
    pro_pages = settings.MAX_PAGES_PRO
    ultra_pages = settings.MAX_PAGES_ULTRA

    pro_copilot = settings.AI_COPILOT_DAILY_LIMIT_PRO
    ultra_copilot = settings.AI_COPILOT_DAILY_LIMIT_ULTRA

    free_batch = settings.BATCH_MAX_FILES_FREE
    pro_batch = settings.BATCH_MAX_FILES_PRO
    ultra_batch = settings.BATCH_MAX_FILES_ULTRA

    free_docs = settings.STORAGE_MAX_DOCS_FREE
    free_store_mb = settings.STORAGE_MAX_MB_FREE
    free_days = settings.STORAGE_RETENTION_DAYS_FREE
    pro_docs = settings.STORAGE_MAX_DOCS_PRO

    if lang == "en":
        return (
            "=== PDF-LINGUA SYSTEM KNOWLEDGE SUMMARY ===\n"
            "1. Overview: PDF-Lingua is a web platform for PDF text extraction, multilingual OCR "
            "(Tesseract with deskew, orientation correction, and blank-page filtering), bilingual translation, "
            "AI Summarization (Map-Reduce), and AI Copilot QA (RAG).\n"
            "2. Plans & Quotas:\n"
            f"- Free (0 VND): up to {free_mb} MB/file, {free_pages} OCR/translation pages, "
            f"storage for {free_docs} recent files ({free_days} days / {free_store_mb} MB max), "
            f"{free_batch} file/batch, PDF & TXT export, Standard queue (no AI Copilot, no AI Summary, no .docx).\n"
            f"- Pro (39,000 VND/month or 350,000 VND/year, save 25%): up to {pro_mb} MB/file, "
            f"{pro_pages} OCR/translation pages, {pro_copilot} AI Copilot queries/day, "
            f"per-document AI Summary & Glossary, storage up to {pro_docs} files (2 GB max), "
            f"{pro_batch} files/batch, PDF / Word (.docx) / TXT export, Fast-track queue, Pro VIP badge.\n"
            f"- Ultra (99,000 VND/month or 900,000 VND/year, save 24%): up to {ultra_mb} MB/file, "
            f"{ultra_pages} OCR/translation pages, {ultra_copilot} AI Copilot queries/day, "
            "chapter-level AI Summary + reusable Glossary + deep RAG, unlimited file count (10 GB max), "
            f"{ultra_batch} files/batch, PDF / Word (.docx) / TXT export, highest Ultra Priority queue, Ultra VIP badge.\n"
            "3. Billing & Upgrade: Online VietQR checkout (30-day monthly or 365-day yearly cycle), "
            "instant activation after payment confirmation, cancel anytime.\n"
            "4. Security & Privacy: bcrypt password hashing, JWT auth, per-user document isolation, "
            "and prompt-injection defense.\n"
            "5. Quick Guide & Support: Upload or drag-and-drop a PDF -> select target language -> "
            "run OCR/translation -> preview or use AI Summary / AI Copilot -> export PDF/TXT/DOCX. "
            "Support email: support.pdflingua@gmail.com.\n"
            "=== END SYSTEM KNOWLEDGE SUMMARY ==="
        )

    return (
        "=== TOM TAT THONG TIN HE THONG PDF-LINGUA ===\n"
        "1. Tong quan: PDF-Lingua la nen tang Web trich xuat van ban PDF, nhan dang OCR da ngon ngu "
        "(Tesseract kem khu nghieng, xoay trang, loc trang trang), dich thuat song ngu, "
        "Tom tat AI (Map-Reduce) va Tro ly AI Copilot hoi dap tai lieu (RAG).\n"
        "2. Bang gia & Quyen loi 3 goi:\n"
        f"- Goi Free (0d): toi da {free_mb} MB/tep, {free_pages} trang OCR/dich, "
        f"luu {free_docs} tep gan nhat ({free_days} ngay / {free_store_mb} MB max), "
        f"{free_batch} tep/luot, xuat PDF & TXT, hang doi Tieu chuan (chua co AI Copilot, AI Summary, .docx).\n"
        f"- Goi Pro (39.000d/thang hoac 350.000d/nam, tiet kiem 25%): toi da {pro_mb} MB/tep, "
        f"{pro_pages} trang OCR/dich, {pro_copilot} cau AI Copilot/ngay, "
        f"AI Summary & Glossary theo tung tai lieu, luu toi da {pro_docs} tep (2 GB max), "
        f"{pro_batch} tep/luot, xuat PDF / Word (.docx) / TXT, hang doi Fast-track, huy hieu Pro VIP.\n"
        f"- Goi Ultra (99.000d/thang hoac 900.000d/nam, tiet kiem 24%): toi da {ultra_mb} MB/tep, "
        f"{ultra_pages} trang OCR/dich, {ultra_copilot} cau AI Copilot/ngay, "
        "AI Summary theo chuong + Glossary tai su dung + RAG doc sau, luu khong gioi han so tep (10 GB max), "
        f"{ultra_batch} tep/luot, xuat PDF / Word (.docx) / TXT, hang doi Ultra Priority cao nhat, huy hieu Ultra VIP.\n"
        "3. Thanh toan & Nang cap: Thanh toan qua VietQR (chu ky thang 30 ngay hoac nam 365 ngay), "
        "kich hoat ngay sau khi xac nhan giao dich, co the huy gia han bat cu luc nao.\n"
        "4. Bao mat & Quyen rieng tu: Ma hoa mat khau bcrypt, xac thuc JWT, co lap du lieu tung nguoi dung "
        "va phong ve prompt injection.\n"
        "5. Huong dan & Ho tro: Tai PDF len -> chon ngon ngu dich -> xu ly OCR/dich -> xem truoc hoac dung "
        "Tom tat AI / Hoi dap AI -> tai PDF/TXT/DOCX. Email ho tro: support.pdflingua@gmail.com.\n"
        "=== HET TOM TAT THONG TIN HE THONG ==="
    )


def generate_system_knowledge_answer(query: str, lang: str = "vi") -> str:
    """
    Return a targeted, user-friendly answer about PDF-Lingua in offline fallback mode
    based on the user's question topic (pricing/quotas, formats, billing, security, or overview).
    """
    q = (query or "").lower()
    free_mb = settings.MAX_UPLOAD_SIZE_FREE_MB
    pro_mb = settings.MAX_UPLOAD_SIZE_PRO_MB
    ultra_mb = settings.MAX_UPLOAD_SIZE_ULTRA_MB
    free_pages = settings.MAX_PAGES_FREE
    pro_pages = settings.MAX_PAGES_PRO
    ultra_pages = settings.MAX_PAGES_ULTRA
    pro_copilot = settings.AI_COPILOT_DAILY_LIMIT_PRO
    ultra_copilot = settings.AI_COPILOT_DAILY_LIMIT_ULTRA
    free_docs = settings.STORAGE_MAX_DOCS_FREE
    free_days = settings.STORAGE_RETENTION_DAYS_FREE
    free_store_mb = settings.STORAGE_MAX_MB_FREE
    pro_docs = settings.STORAGE_MAX_DOCS_PRO

    if lang == "en":
        if any(k in q for k in ("price", "pricing", "plan", "free", "pro", "ultra", "upgrade", "vietqr", "limit", "quota")):
            return (
                "PDF-Lingua offers 3 plans:\n"
                f"- Free (0 VND): {free_mb} MB/file, {free_pages} OCR pages, {free_docs} recent files ({free_days} days / {free_store_mb} MB), PDF & TXT export.\n"
                f"- Pro (39,000 VND/month or 350,000 VND/year, -25%): {pro_mb} MB/file, {pro_pages} OCR pages, {pro_copilot} AI Copilot queries/day, AI Summary, {pro_docs} files (2 GB), PDF/DOCX/TXT export, Fast-track queue.\n"
                f"- Ultra (99,000 VND/month or 900,000 VND/year, -24%): {ultra_mb} MB/file, {ultra_pages} OCR pages, {ultra_copilot} AI Copilot queries/day, chapter Summary + Glossary + deep RAG, unlimited files (10 GB), PDF/DOCX/TXT export, Ultra Priority queue.\n"
                "You can upgrade anytime via VietQR in the Pricing section."
            )
        if any(k in q for k in ("format", "export", "docx", "word")):
            return (
                "PDF-Lingua accepts digital and scanned PDFs as input. "
                "Free users can export translated PDF and TXT files, while Pro and Ultra users can also export Microsoft Word (.docx)."
            )
        return (
            "PDF-Lingua is a web platform for PDF text extraction, multilingual OCR, bilingual translation, "
            "AI Summarization, and AI Copilot document QA.\n"
            f"- Plans: Free ({free_mb} MB / {free_pages} pages), Pro (39,000 VND/mo: {pro_mb} MB / {pro_pages} pages / {pro_copilot} AI queries/day), "
            f"and Ultra (99,000 VND/mo: {ultra_mb} MB / {ultra_pages} pages / {ultra_copilot} AI queries/day).\n"
            "- Support: support.pdflingua@gmail.com."
        )

    if any(k in q for k in ("giá", "gia", "gói", "goi", "free", "pro", "ultra", "nâng cấp", "nang cap", "vietqr", "hạn mức", "han muc", "giới hạn", "gioi han", "quyền lợi", "quyen loi")):
        return (
            "PDF-Lingua hiện có 3 gói dịch vụ:\n"
            f"- Gói Free (0đ): tối đa {free_mb} MB/tệp, {free_pages} trang OCR/dịch, lưu {free_docs} tệp gần nhất ({free_days} ngày / {free_store_mb} MB), xuất PDF & TXT.\n"
            f"- Gói Pro (39.000đ/tháng hoặc 350.000đ/năm, tiết kiệm 25%): tối đa {pro_mb} MB/tệp, {pro_pages} trang OCR/dịch, {pro_copilot} câu AI Copilot/ngày, Tóm tắt AI theo tài liệu, lưu {pro_docs} tệp (2 GB), xuất PDF/Word (.docx)/TXT, hàng đợi Fast-track.\n"
            f"- Gói Ultra (99.000đ/tháng hoặc 900.000đ/năm, tiết kiệm 24%): tối đa {ultra_mb} MB/tệp, {ultra_pages} trang OCR/dịch, {ultra_copilot} câu AI Copilot/ngày, Tóm tắt theo chương + Glossary + RAG đọc sâu, lưu không giới hạn số tệp (10 GB), xuất PDF/Word (.docx)/TXT, hàng đợi Ultra Priority.\n"
            "Bạn có thể nâng cấp nhanh qua VietQR ngay tại mục Bảng giá."
        )
    if any(k in q for k in ("định dạng", "dinh dang", "xuất", "xuat", "docx", "word")):
        return (
            "PDF-Lingua hỗ trợ đầu vào là tệp PDF văn bản và PDF scan (OCR). "
            "Kết quả có thể tải xuống dưới dạng PDF và TXT (mọi gói), hoặc Microsoft Word (.docx) cho gói Pro và Ultra."
        )
    return (
        "PDF-Lingua là nền tảng Web trích xuất văn bản PDF, nhận dạng OCR đa ngôn ngữ, dịch thuật song ngữ, "
        "Tóm tắt AI và Trợ lý hỏi đáp AI Copilot.\n"
        f"- 3 gói dịch vụ: Free ({free_mb} MB / {free_pages} trang), Pro (39.000đ/tháng: {pro_mb} MB / {pro_pages} trang / {pro_copilot} câu AI/ngày), "
        f"Ultra (99.000đ/tháng: {ultra_mb} MB / {ultra_pages} trang / {ultra_copilot} câu AI/ngày).\n"
        "- Liên hệ hỗ trợ: support.pdflingua@gmail.com."
    )
