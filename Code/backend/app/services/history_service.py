"""
Processing History Service Layer
--------------------------------
Encapsulates business operations for tracking, querying, and managing
document processing histories:
- Persistence and state transitions (PENDING -> SUCCESS | FAILED).
- Execution timing and sanitized error logging.
- Strict multi-tenant data ownership verification (Anti-IDOR).
- Transaction safety with automatic rollback on database errors.
"""

import time
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional, TypeVar

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.exceptions import (
    AppException,
    BadRequestException,
    ForbiddenException,
    NotFoundException,
)
from app.core.logger import logger
from app.models.document import Document
from app.models.processing_history import ActionType, ProcessingHistory, ProcessingStatus
from app.schemas.processing_history import (
    PageTranslationItem,
    ProcessingHistoryCreate,
    ProcessingHistoryUpdate,
    sanitize_error_message,
)
from app.services.storage_service import StorageService

T = TypeVar("T")


class HistoryService:
    """Service handling ProcessingHistory persistence, lifecycle, and access control."""

    storage_service = StorageService()

    @staticmethod
    def verify_document_ownership(
        db: Session,
        document_id: int,
        user_id: int,
        is_admin: bool = False,
    ) -> Document:
        """
        Verify that `document_id` exists and is owned by `user_id` (or caller is admin).

        Raises
        ------
        NotFoundException : If document with `document_id` does not exist.
        ForbiddenException: If document is owned by a different user and caller is not admin.
        """
        doc = db.query(Document).filter(Document.id == document_id).first()
        if doc is None:
            raise NotFoundException(
                message=f"Tài liệu id={document_id} không tồn tại.",
                details={"document_id": document_id},
            )
        if not is_admin and doc.user_id != user_id:
            raise ForbiddenException(
                message=f"Người dùng id={user_id} không có quyền truy cập tài liệu id={document_id}.",
                details={"document_id": document_id, "user_id": user_id},
            )
        return doc

    @classmethod
    def create_history(
        cls,
        db: Session,
        data: ProcessingHistoryCreate,
        current_user_id: Optional[int] = None,
        *,
        reuse_pending: bool = True,
    ) -> ProcessingHistory:
        """
        Create a new ProcessingHistory record with strict ownership validation.

        Parameters
        ----------
        db              : Active database session.
        data            : Validated creation payload.
        current_user_id : ID of the authenticated user performing this action.
        reuse_pending   : If True, reuses an existing in-flight PENDING record
                          for the same (user_id, document_id, action_type).
        """
        if current_user_id is not None and current_user_id != data.user_id:
            raise ForbiddenException(
                message="Bạn không có quyền tạo bản ghi lịch sử cho người dùng khác.",
                details={"requested_user_id": data.user_id, "current_user_id": current_user_id},
            )

        try:
            # Enforce that the target document belongs to the requesting user
            cls.verify_document_ownership(db, document_id=data.document_id, user_id=data.user_id)

            if reuse_pending and data.status == ProcessingStatus.PENDING:
                existing_pending = (
                    db.query(ProcessingHistory)
                    .filter(
                        ProcessingHistory.user_id == data.user_id,
                        ProcessingHistory.document_id == data.document_id,
                        ProcessingHistory.action_type == data.action_type,
                        ProcessingHistory.status == ProcessingStatus.PENDING,
                    )
                    .order_by(ProcessingHistory.id.desc())
                    .first()
                )
                if existing_pending is not None:
                    return existing_pending

            record = ProcessingHistory(
                user_id=data.user_id,
                document_id=data.document_id,
                action_type=data.action_type,
                status=data.status,
                execution_time_ms=data.execution_time_ms,
                error_message=data.error_message,
            )
            db.add(record)
            db.commit()
            db.refresh(record)
            return record
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error creating history record: {exc}")
            raise

    @classmethod
    def update_status(
        cls,
        db: Session,
        history_id: int,
        status: ProcessingStatus | str,
        execution_time_ms: Optional[int] = None,
        error_message: Optional[str] = None,
        current_user_id: Optional[int] = None,
    ) -> ProcessingHistory:
        """
        Update the status, execution duration, and error message of a history entry.

        Validates status transitions and ownership before persisting.
        """
        try:
            record = (
                db.query(ProcessingHistory)
                .filter(ProcessingHistory.id == history_id)
                .first()
            )
            if record is None:
                raise NotFoundException(
                    message=f"Bản ghi lịch sử xử lý id={history_id} không tồn tại.",
                    details={"history_id": history_id},
                )

            if current_user_id is not None and record.user_id != current_user_id:
                raise ForbiddenException(
                    message="Bạn không có quyền cập nhật bản ghi lịch sử của người dùng khác.",
                    details={"history_id": history_id, "owner_id": record.user_id},
                )

            update_payload = ProcessingHistoryUpdate(
                status=status,
                execution_time_ms=execution_time_ms,
                error_message=error_message,
            )

            record.status = update_payload.status
            if update_payload.execution_time_ms is not None:
                record.execution_time_ms = update_payload.execution_time_ms
            record.error_message = update_payload.error_message
            record.updated_at = datetime.now(timezone.utc)

            db.commit()
            db.refresh(record)
            return record
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error updating history_id={history_id}: {exc}")
            raise

    @classmethod
    def mark_success(
        cls,
        db: Session,
        history_id: int,
        execution_time_ms: Optional[int] = None,
        current_user_id: Optional[int] = None,
    ) -> ProcessingHistory:
        """Transition a history record to SUCCESS and clear any prior error message."""
        return cls.update_status(
            db=db,
            history_id=history_id,
            status=ProcessingStatus.SUCCESS,
            execution_time_ms=execution_time_ms,
            error_message=None,
            current_user_id=current_user_id,
        )

    @classmethod
    def mark_failed(
        cls,
        db: Session,
        history_id: int,
        error_message: str,
        execution_time_ms: Optional[int] = None,
        current_user_id: Optional[int] = None,
    ) -> ProcessingHistory:
        """Transition a history record to FAILED with a sanitized error message."""
        cleaned = sanitize_error_message(error_message) or "Thao tác xử lý tài liệu thất bại."
        return cls.update_status(
            db=db,
            history_id=history_id,
            status=ProcessingStatus.FAILED,
            execution_time_ms=execution_time_ms,
            error_message=cleaned,
            current_user_id=current_user_id,
        )

    # ── Result Persistence & Retrieval ──────────────────────────

    @classmethod
    def save_history_result(
        cls,
        db: Session,
        history_id: int,
        user_id: int,
        result_data: dict,
        execution_time_ms: Optional[int] = None,
    ) -> ProcessingHistory:
        """
        Persist result data as a JSON file and link it to the ProcessingHistory record.
        Transitions status to SUCCESS and updates execution_time_ms if provided.
        Ensures consistency by cleaning up the written file if the DB transaction fails.
        """
        rel_path: Optional[str] = None
        try:
            record = (
                db.query(ProcessingHistory)
                .options(joinedload(ProcessingHistory.document))
                .filter(ProcessingHistory.id == history_id)
                .first()
            )
            if record is None:
                raise NotFoundException(
                    message=f"Bản ghi lịch sử xử lý id={history_id} không tồn tại.",
                    details={"history_id": history_id},
                )
            if record.user_id != user_id:
                raise ForbiddenException(
                    message="Bạn không có quyền lưu kết quả cho bản ghi lịch sử của người dùng khác.",
                    details={"history_id": history_id, "user_id": user_id, "owner_id": record.user_id},
                )

            enriched_result = {
                "history_id": history_id,
                "document_id": record.document_id,
                "document_filename": record.document_filename or (record.document.original_filename if record.document else None),
                "action_type": record.action_type.value if hasattr(record.action_type, "value") else str(record.action_type),
                **result_data,
            }

            rel_path, _ = cls.storage_service.save_result_file(
                user_id=user_id,
                history_id=history_id,
                result_data=enriched_result,
            )

            record.result_path = rel_path
            record.status = ProcessingStatus.SUCCESS
            record.error_message = None

            if execution_time_ms is None and isinstance(result_data, dict):
                raw_time = result_data.get("execution_time_ms")
                if raw_time is not None:
                    try:
                        parsed = int(raw_time)
                        if parsed >= 0:
                            execution_time_ms = parsed
                    except (ValueError, TypeError):
                        pass

            if execution_time_ms is not None and execution_time_ms >= 0:
                record.execution_time_ms = execution_time_ms
            record.updated_at = datetime.now(timezone.utc)

            db.commit()
            db.refresh(record)
            return record
        except SQLAlchemyError as exc:
            db.rollback()
            if rel_path is not None:
                try:
                    cls.storage_service.delete_result_file(user_id=user_id, result_path_or_filename=rel_path)
                    logger.info(f"[HistoryService] Cleaned up orphan result file {rel_path} after DB rollback.")
                except Exception as del_err:
                    logger.warning(f"[HistoryService] Failed to clean up orphan result file {rel_path}: {del_err}")
            logger.error(f"[HistoryService] DB error saving result for history_id={history_id}: {exc}")
            raise

    @classmethod
    def get_history_result(
        cls,
        db: Session,
        history_id: int,
        current_user_id: int,
        is_admin: bool = False,
    ) -> dict:
        """
        Retrieve persisted result data for a specific ProcessingHistory record.
        Enforces strict multi-tenant ownership verification (Anti-IDOR).
        Validates status, file existence, and JSON format integrity.
        """
        try:
            record = (
                db.query(ProcessingHistory)
                .options(joinedload(ProcessingHistory.document))
                .filter(ProcessingHistory.id == history_id)
                .first()
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error querying history_id={history_id}: {exc}")
            raise

        if record is None or (not is_admin and record.user_id != current_user_id):
            raise NotFoundException(
                message=f"Bản ghi lịch sử với ID {history_id} không tồn tại.",
                details={"history_id": history_id},
            )

        if record.status == ProcessingStatus.PENDING:
            raise BadRequestException(
                message="Bản ghi lịch sử đang trong quá trình xử lý, chưa có kết quả.",
                error_code="RESULT_PENDING",
                details={"history_id": history_id, "status": record.status.value},
            )

        if record.status == ProcessingStatus.FAILED:
            raise BadRequestException(
                message="Bản ghi lịch sử xử lý thất bại, không có kết quả hợp lệ.",
                error_code="RESULT_FAILED",
                details={
                    "history_id": history_id,
                    "status": record.status.value,
                    "error_message": record.error_message,
                },
            )

        if not record.result_path:
            raise NotFoundException(
                message="Bản ghi lịch sử chưa có dữ liệu kết quả được lưu trữ.",
                details={"history_id": history_id, "error_code": "RESULT_NOT_FOUND"},
            )

        target_path = cls.storage_service.get_result_path(
            user_id=record.user_id,
            result_path_or_filename=record.result_path,
        )

        if target_path is None or not target_path.is_file():
            raise NotFoundException(
                message="Dữ liệu kết quả không tồn tại trên hệ thống lưu trữ hoặc đã bị xóa.",
                details={"history_id": history_id, "result_path": record.result_path, "error_code": "RESULT_FILE_MISSING"},
            )

        result_data = cls.storage_service.read_result_file(
            user_id=record.user_id,
            result_path_or_filename=record.result_path,
        )

        if result_data is None:
            raise AppException(
                message="Tệp dữ liệu kết quả bị lỗi định dạng hoặc không thể đọc được.",
                status_code=500,
                error_code="RESULT_FILE_CORRUPT",
                details={"history_id": history_id, "result_path": record.result_path},
            )

        result_data.setdefault("history_id", record.id)
        result_data.setdefault("document_id", record.document_id)
        result_data.setdefault("document_filename", record.document_filename or (record.document.original_filename if record.document else None))
        result_data.setdefault("action_type", record.action_type.value if hasattr(record.action_type, "value") else str(record.action_type))
        result_data.setdefault("created_at", record.created_at)
        result_data.setdefault("execution_time_ms", record.execution_time_ms)

        return result_data

    # ── Per-Page Translation Persistence ────────────────────────

    @classmethod
    def get_history_pages(
        cls,
        db: Session,
        history_id: int,
        current_user_id: int,
        is_admin: bool = False,
    ) -> dict:
        """
        Retrieve the ordered list of per-page translation results for a history record.
        Reuses `get_history_result` for ownership verification (Anti-IDOR) and state checks.
        Returns an empty page list for legacy records that predate per-page storage.
        """
        result_data = cls.get_history_result(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )

        raw_pages = result_data.get("pages")
        pages: list[dict] = []
        if isinstance(raw_pages, list):
            for entry in raw_pages:
                if isinstance(entry, dict):
                    validated = PageTranslationItem.model_validate(entry)
                    pages.append(validated.model_dump())

        return {
            "history_id": result_data.get("history_id", history_id),
            "document_id": result_data.get("document_id"),
            "target_lang": result_data.get("target_lang", "vi"),
            "total_pages": len(pages),
            "pages": pages,
        }

    @classmethod
    def get_history_page_result(
        cls,
        db: Session,
        history_id: int,
        page_number: int,
        current_user_id: int,
        is_admin: bool = False,
    ) -> dict:
        """
        Retrieve the translation result for a single original page number within a history record.
        Enforces multi-tenant ownership via `get_history_pages` and returns 404 when not found.
        """
        if page_number < 1:
            raise BadRequestException(
                message="page_number phải là số nguyên dương (>= 1).",
                error_code="INVALID_PAGE_NUMBER",
                details={"history_id": history_id, "page_number": page_number},
            )

        pages_payload = cls.get_history_pages(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )

        for page_item in pages_payload["pages"]:
            if page_item.get("page_number") == page_number:
                return page_item

        raise NotFoundException(
            message=f"Trang {page_number} không tồn tại trong bản ghi lịch sử ID {history_id}.",
            details={
                "history_id": history_id,
                "page_number": page_number,
                "error_code": "PAGE_NOT_FOUND",
            },
        )

    @classmethod
    def save_history_page_result(
        cls,
        db: Session,
        history_id: int,
        page_number: int,
        translated_text: str,
        current_user_id: int,
        is_admin: bool = False,
        *,
        original_text: Optional[str] = None,
        target_lang: Optional[str] = None,
    ) -> dict:
        """
        Update the translated content of a specific page inside a history record's result JSON.
        Preserves all other pages, synchronizes the aggregate `translated_text` for Export
        consistency, updates database `updated_at`, and restores the prior file on DB failure.
        """
        if page_number < 1:
            raise BadRequestException(
                message="page_number phải là số nguyên dương (>= 1).",
                error_code="INVALID_PAGE_NUMBER",
                details={"history_id": history_id, "page_number": page_number},
            )

        if translated_text is None or not isinstance(translated_text, str) or not translated_text.strip():
            raise BadRequestException(
                message="Nội dung bản dịch cập nhật không được để trống.",
                error_code="EMPTY_TRANSLATED_TEXT",
                details={"history_id": history_id, "page_number": page_number},
            )

        # Reuse existing history access checks (ownership, status, file integrity)
        result_data = cls.get_history_result(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )
        record = cls.get_history_by_id(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )

        raw_pages = result_data.get("pages")
        if not isinstance(raw_pages, list) or len(raw_pages) == 0:
            raise BadRequestException(
                message="Bản ghi lịch sử này chưa có dữ liệu dịch theo từng trang để cập nhật.",
                error_code="PAGE_DATA_UNAVAILABLE",
                details={"history_id": history_id, "page_number": page_number},
            )

        target_index: Optional[int] = None
        normalized_pages: list[dict] = []
        for idx, entry in enumerate(raw_pages):
            validated = PageTranslationItem.model_validate(entry).model_dump()
            normalized_pages.append(validated)
            if validated["page_number"] == page_number:
                target_index = idx

        if target_index is None:
            raise NotFoundException(
                message=f"Trang {page_number} không tồn tại trong bản ghi lịch sử ID {history_id}.",
                details={
                    "history_id": history_id,
                    "page_number": page_number,
                    "error_code": "PAGE_NOT_FOUND",
                },
            )

        now_utc = datetime.now(timezone.utc)
        target_page = dict(normalized_pages[target_index])
        target_page["translated_text"] = translated_text
        if original_text is not None:
            target_page["original_text"] = original_text
        if target_lang is not None and target_lang.strip():
            target_page["target_lang"] = target_lang.strip()
        target_page["is_blank"] = False
        target_page["status"] = "edited"
        target_page["updated_at"] = now_utc.isoformat()

        validated_target = PageTranslationItem.model_validate(target_page).model_dump()
        normalized_pages[target_index] = validated_target

        # Synchronize document-level translated_text and original_text for export & reopening
        synced_translated_text = "\n\n".join(
            str(page.get("translated_text") or "")
            for page in normalized_pages
            if str(page.get("translated_text") or "").strip()
        )
        updated_result_data = {
            **result_data,
            "pages": normalized_pages,
            "translated_text": synced_translated_text,
        }
        if original_text is not None:
            synced_original_text = "\n\n".join(
                str(page.get("original_text") or "")
                for page in normalized_pages
                if str(page.get("original_text") or "").strip()
            )
            updated_result_data["original_text"] = synced_original_text

        if isinstance(updated_result_data.get("created_at"), datetime):
            created_dt = updated_result_data["created_at"]
            if created_dt.tzinfo is None:
                created_dt = created_dt.replace(tzinfo=timezone.utc)
            updated_result_data["created_at"] = created_dt.isoformat()

        # Back up existing JSON bytes before overwriting so DB rollback restores disk state
        existing_path = cls.storage_service.get_result_path(
            user_id=record.user_id,
            result_path_or_filename=record.result_path,
        )
        backup_bytes: Optional[bytes] = None
        if existing_path is not None and existing_path.is_file():
            backup_bytes = existing_path.read_bytes()

        rel_path, written_path = cls.storage_service.save_result_file(
            user_id=record.user_id,
            history_id=record.id,
            result_data=updated_result_data,
        )

        try:
            record.result_path = rel_path
            record.updated_at = now_utc
            db.commit()
            db.refresh(record)
            return validated_target
        except SQLAlchemyError as exc:
            db.rollback()
            if backup_bytes is not None:
                try:
                    written_path.write_bytes(backup_bytes)
                    logger.info(
                        f"[HistoryService] Restored previous result file after DB rollback: {written_path}"
                    )
                except Exception as restore_err:
                    logger.error(
                        f"[HistoryService] Failed to restore result file {written_path}: {restore_err}"
                    )
            logger.error(
                f"[HistoryService] DB error updating page {page_number} for history_id={history_id}: {exc}"
            )
            raise

    @classmethod
    def save_history_pages_bulk(
        cls,
        db: Session,
        history_id: int,
        pages: list[dict],
        target_lang: str,
        current_user_id: int,
        is_admin: bool = False,
        *,
        translated_text: Optional[str] = None,
        engine_used: Optional[str] = None,
    ) -> dict:
        """
        Atomically replace all per-page translation entries and document-level target_lang
        inside a history record's result JSON (used after full-document retranslation).
        Restores the prior result JSON on DB commit failure.
        """
        clean_target_lang = (target_lang or "").strip()
        if not clean_target_lang:
            raise BadRequestException(
                message="Mã ngôn ngữ đích không được để trống.",
                error_code="INVALID_TARGET_LANG",
                details={"history_id": history_id},
            )

        if not isinstance(pages, list) or len(pages) == 0:
            raise BadRequestException(
                message="Danh sách kết quả dịch theo trang không được để trống.",
                error_code="EMPTY_PAGES_LIST",
                details={"history_id": history_id},
            )

        result_data = cls.get_history_result(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )
        record = cls.get_history_by_id(
            db=db,
            history_id=history_id,
            current_user_id=current_user_id,
            is_admin=is_admin,
        )

        now_utc = datetime.now(timezone.utc)
        now_iso = now_utc.isoformat()
        normalized_pages: list[dict] = []
        for entry in pages:
            raw_item = entry.model_dump() if hasattr(entry, "model_dump") else dict(entry)
            orig_text = str(raw_item.get("original_text") or "")
            trans_text = str(raw_item.get("translated_text") or "")
            is_blank = bool(raw_item.get("is_blank", False)) or (not orig_text.strip() and not trans_text.strip())
            raw_item["target_lang"] = clean_target_lang
            raw_item["is_blank"] = is_blank
            raw_item["status"] = "blank" if is_blank else (raw_item.get("status") or "completed")
            raw_item["updated_at"] = now_iso
            validated = PageTranslationItem.model_validate(raw_item).model_dump()
            normalized_pages.append(validated)

        synced_translated_text = "\n\n".join(
            str(page.get("translated_text") or "")
            for page in normalized_pages
            if str(page.get("translated_text") or "").strip()
        )
        if not synced_translated_text and translated_text and translated_text.strip():
            synced_translated_text = translated_text.strip()

        updated_result_data = {
            **result_data,
            "target_lang": clean_target_lang,
            "pages": normalized_pages,
            "translated_text": synced_translated_text,
        }
        if engine_used and engine_used.strip():
            updated_result_data["engine_used"] = engine_used.strip()

        if isinstance(updated_result_data.get("created_at"), datetime):
            created_dt = updated_result_data["created_at"]
            if created_dt.tzinfo is None:
                created_dt = created_dt.replace(tzinfo=timezone.utc)
            updated_result_data["created_at"] = created_dt.isoformat()

        existing_path = cls.storage_service.get_result_path(
            user_id=record.user_id,
            result_path_or_filename=record.result_path,
        )
        backup_bytes: Optional[bytes] = None
        if existing_path is not None and existing_path.is_file():
            backup_bytes = existing_path.read_bytes()

        rel_path, written_path = cls.storage_service.save_result_file(
            user_id=record.user_id,
            history_id=record.id,
            result_data=updated_result_data,
        )

        try:
            record.result_path = rel_path
            record.updated_at = now_utc
            if record.document is not None:
                record.document.target_lang = clean_target_lang
            db.commit()
            db.refresh(record)
            return {
                "history_id": record.id,
                "document_id": record.document_id,
                "target_lang": clean_target_lang,
                "total_pages": len(normalized_pages),
                "pages": normalized_pages,
            }
        except SQLAlchemyError as exc:
            db.rollback()
            if backup_bytes is not None:
                try:
                    written_path.write_bytes(backup_bytes)
                    logger.info(
                        f"[HistoryService] Restored previous result file after bulk DB rollback: {written_path}"
                    )
                except Exception as restore_err:
                    logger.error(
                        f"[HistoryService] Failed to restore result file {written_path}: {restore_err}"
                    )
            logger.error(
                f"[HistoryService] DB error bulk updating pages for history_id={history_id}: {exc}"
            )
            raise

    @classmethod
    def delete_history(
        cls,
        db: Session,
        history_id: int,
        current_user_id: int,
        is_admin: bool = False,
    ) -> bool:
        """
        Delete a single processing history record and its associated result JSON file.
        Enforces strict multi-tenant ownership check (Anti-IDOR).
        Does NOT delete the original PDF document or modify other records.
        Handles missing result file gracefully without raising.
        Ensures transactional consistency between database and filesystem.
        """
        try:
            record = (
                db.query(ProcessingHistory)
                .filter(ProcessingHistory.id == history_id)
                .first()
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error querying history_id={history_id} for deletion: {exc}")
            raise

        if record is None or (not is_admin and record.user_id != current_user_id):
            raise NotFoundException(
                message=f"Bản ghi lịch sử với ID {history_id} không tồn tại.",
                details={"history_id": history_id},
            )

        if record.status == ProcessingStatus.PENDING:
            raise BadRequestException(
                message="Không thể xóa bản ghi đang trong tiến trình xử lý.",
                error_code="CANNOT_DELETE_PENDING",
                details={"history_id": history_id, "status": record.status.value},
            )

        result_path = record.result_path
        user_id = record.user_id

        # Back up file bytes in memory if file exists, in case DB delete fails
        backup_bytes = None
        target_path = None
        if result_path:
            try:
                target_path = cls.storage_service.get_result_path(user_id, result_path)
                if target_path and target_path.is_file():
                    backup_bytes = target_path.read_bytes()
                    cls.storage_service.delete_result_file(user_id=user_id, result_path_or_filename=result_path)
            except Exception as f_err:
                logger.warning(
                    f"[HistoryService] Error during result file removal for history_id={history_id}: {f_err}"
                )

        try:
            db.delete(record)
            db.commit()
            logger.info(
                f"[HistoryService] Deleted processing history id={history_id} for user_id={user_id}"
            )
            return True
        except SQLAlchemyError as exc:
            db.rollback()
            # Restore physical file if it was deleted prior to DB commit failure
            if backup_bytes is not None and target_path is not None:
                try:
                    target_path.parent.mkdir(parents=True, exist_ok=True)
                    target_path.write_bytes(backup_bytes)
                    logger.info(
                        f"[HistoryService] Restored result file after DB rollback: {target_path}"
                    )
                except Exception as restore_err:
                    logger.error(
                        f"[HistoryService] Failed to restore result file {target_path}: {restore_err}"
                    )
            logger.error(
                f"[HistoryService] DB error committing delete for history_id={history_id}: {exc}"
            )
            raise

    @classmethod
    def cleanup_expired_histories(
        cls,
        db: Session,
        user_id: int,
        older_than_days: Optional[int] = None,
        current_user_id: Optional[int] = None,
        is_admin: bool = False,
    ) -> dict:
        """
        Cleanup expired processing history records and associated result files for a user.
        Uses retention policy (defaulting to settings.HISTORY_RETENTION_DAYS).
        Skips PENDING records currently in processing.
        Does NOT delete original PDF documents.
        """
        if current_user_id is not None and not is_admin and current_user_id != user_id:
            raise ForbiddenException(
                message="Bạn không có quyền dọn dẹp lịch sử của người dùng khác.",
                details={"target_user_id": user_id, "current_user_id": current_user_id},
            )

        days = (
            older_than_days
            if older_than_days is not None and older_than_days > 0
            else settings.HISTORY_RETENTION_DAYS
        )
        cutoff_date = datetime.now(timezone.utc) - timedelta(days=days)

        try:
            expired_records = (
                db.query(ProcessingHistory)
                .filter(
                    ProcessingHistory.user_id == user_id,
                    ProcessingHistory.created_at <= cutoff_date,
                    ProcessingHistory.status != ProcessingStatus.PENDING,
                )
                .all()
            )

            deleted_ids = []
            files_deleted_count = 0

            for record in expired_records:
                if record.result_path:
                    try:
                        if cls.storage_service.delete_result_file(
                            user_id=user_id, result_path_or_filename=record.result_path
                        ):
                            files_deleted_count += 1
                    except Exception as f_err:
                        logger.warning(
                            f"[HistoryService] Could not delete result file for expired history id={record.id}: {f_err}"
                        )
                deleted_ids.append(record.id)
                db.delete(record)

            db.commit()
            logger.info(
                f"[HistoryService] Cleaned up {len(deleted_ids)} expired histories "
                f"({files_deleted_count} result files) older than {days} days for user_id={user_id}"
            )

            return {
                "deleted_count": len(deleted_ids),
                "older_than_days": days,
                "cutoff_date": cutoff_date.isoformat(),
            }
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(
                f"[HistoryService] DB error during expired histories cleanup for user_id={user_id}: {exc}"
            )
            raise

    @staticmethod
    def get_history_by_id(
        db: Session,
        history_id: int,
        current_user_id: Optional[int] = None,
        is_admin: bool = False,
    ) -> Optional[ProcessingHistory]:
        """
        Query a single history record by ID.
        Raises NotFoundException if the record does not exist or if requested by an unauthorized user
        (enforcing Anti-IDOR by not leaking resource existence).
        """
        try:
            record = (
                db.query(ProcessingHistory)
                .options(joinedload(ProcessingHistory.document))
                .filter(ProcessingHistory.id == history_id)
                .first()
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error querying history_id={history_id}: {exc}")
            raise

        if record is None or (current_user_id is not None and not is_admin and record.user_id != current_user_id):
            raise NotFoundException(
                message=f"Bản ghi lịch sử với ID {history_id} không tồn tại.",
                details={"history_id": history_id},
            )
        return record

    @classmethod
    def get_histories_by_user(
        cls,
        db: Session,
        user_id: Optional[int] = None,
        current_user_id: Optional[int] = None,
        is_admin: bool = False,
        skip: int = 0,
        limit: int = 50,
        action_type: Optional[ActionType | str] = None,
        status: Optional[ProcessingStatus | str] = None,
        document_id: Optional[int] = None,
        exclude_pending: bool = False,
    ) -> list[ProcessingHistory]:
        """
        Query paginated processing history for a specific user.
        Enforces tenant isolation by checking `current_user_id == user_id` (unless is_admin)
        and verifying `document_id` ownership when filtered by document.
        """
        effective_user_id = user_id
        if not is_admin:
            if effective_user_id is None:
                effective_user_id = current_user_id
            elif current_user_id is not None and current_user_id != effective_user_id:
                raise ForbiddenException(
                    message="Bạn không có quyền truy cập lịch sử của người dùng khác.",
                    details={"target_user_id": effective_user_id, "current_user_id": current_user_id},
                )

        if document_id is not None and document_id <= 0:
            raise BadRequestException(
                message="document_id phải là số nguyên dương (> 0).",
                error_code="INVALID_DOCUMENT_ID",
                details={"document_id": document_id},
            )

        norm_action: Optional[ActionType] = None
        if action_type is not None:
            if isinstance(action_type, str):
                try:
                    norm_action = ActionType(action_type.strip().upper())
                except ValueError as exc:
                    allowed = ", ".join(item.value for item in ActionType)
                    raise BadRequestException(
                        message=f"action_type không hợp lệ '{action_type}'. Giá trị hợp lệ: {allowed}.",
                        error_code="INVALID_ACTION_TYPE",
                        details={"allowed": [item.value for item in ActionType], "provided": action_type},
                    ) from exc
            else:
                norm_action = action_type

        norm_status: Optional[ProcessingStatus] = None
        if status is not None:
            if isinstance(status, str):
                try:
                    norm_status = ProcessingStatus(status.strip().upper())
                except ValueError as exc:
                    allowed = ", ".join(item.value for item in ProcessingStatus)
                    raise BadRequestException(
                        message=f"status không hợp lệ '{status}'. Giá trị hợp lệ: {allowed}.",
                        error_code="INVALID_PROCESSING_STATUS",
                        details={"allowed": [item.value for item in ProcessingStatus], "provided": status},
                    ) from exc
            else:
                norm_status = status

        safe_skip = max(0, skip)
        safe_limit = max(1, min(limit, 100))

        try:
            if document_id is not None:
                cls.verify_document_ownership(
                    db,
                    document_id=document_id,
                    user_id=effective_user_id if effective_user_id is not None else (current_user_id or 0),
                    is_admin=is_admin,
                )

            query = (
                db.query(ProcessingHistory)
                .options(joinedload(ProcessingHistory.document))
            )
            if effective_user_id is not None:
                query = query.filter(ProcessingHistory.user_id == effective_user_id)

            if document_id is not None:
                query = query.filter(ProcessingHistory.document_id == document_id)

            if norm_action is not None:
                query = query.filter(ProcessingHistory.action_type == norm_action)

            if exclude_pending:
                if norm_status == ProcessingStatus.PENDING:
                    return []
                query = query.filter(ProcessingHistory.status != ProcessingStatus.PENDING)

            if norm_status is not None:
                query = query.filter(ProcessingHistory.status == norm_status)

            return (
                query.order_by(ProcessingHistory.created_at.desc(), ProcessingHistory.id.desc())
                .offset(safe_skip)
                .limit(safe_limit)
                .all()
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error querying histories for user_id={effective_user_id}: {exc}")
            raise

    @classmethod
    def get_histories_by_document(
        cls,
        db: Session,
        document_id: int,
        current_user_id: Optional[int] = None,
        is_admin: bool = False,
        skip: int = 0,
        limit: int = 50,
    ) -> list[ProcessingHistory]:
        """
        Query paginated processing history for a specific document.
        First verifies document ownership if `current_user_id` is supplied.
        """
        safe_skip = max(0, skip)
        safe_limit = max(1, min(limit, 100))

        try:
            if current_user_id is not None:
                cls.verify_document_ownership(db, document_id=document_id, user_id=current_user_id, is_admin=is_admin)
            else:
                doc = db.query(Document).filter(Document.id == document_id).first()
                if doc is None:
                    raise NotFoundException(
                        message=f"Tài liệu id={document_id} không tồn tại.",
                        details={"document_id": document_id},
                    )

            return (
                db.query(ProcessingHistory)
                .options(joinedload(ProcessingHistory.document))
                .filter(ProcessingHistory.document_id == document_id)
                .order_by(ProcessingHistory.created_at.desc(), ProcessingHistory.id.desc())
                .offset(safe_skip)
                .limit(safe_limit)
                .all()
            )
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error querying histories for document_id={document_id}: {exc}")
            raise

    @staticmethod
    def count_histories_by_user(
        db: Session,
        user_id: Optional[int] = None,
        current_user_id: Optional[int] = None,
        is_admin: bool = False,
    ) -> int:
        """Count total processing histories for a given user."""
        effective_user_id = user_id
        if not is_admin:
            if effective_user_id is None:
                effective_user_id = current_user_id
            elif current_user_id is not None and current_user_id != effective_user_id:
                raise ForbiddenException(
                    message="Bạn không có quyền truy cập lịch sử của người dùng khác.",
                    details={"target_user_id": effective_user_id, "current_user_id": current_user_id},
                )
        try:
            query = db.query(ProcessingHistory)
            if effective_user_id is not None:
                query = query.filter(ProcessingHistory.user_id == effective_user_id)
            return query.count()
        except SQLAlchemyError as exc:
            db.rollback()
            logger.error(f"[HistoryService] DB error counting histories for user_id={effective_user_id}: {exc}")
            raise

    # ── Workflow Automation & Fault Isolation ───────────────────

    @classmethod
    def safe_start_action(
        cls,
        db: Optional[Session],
        user_id: Optional[int],
        document_id: Optional[int],
        action_type: ActionType | str,
    ) -> Optional[ProcessingHistory]:
        """
        Safely create (or reuse) a PENDING history record for a workflow step.
        Returns None without raising if user is unauthenticated (guest) or if any DB error occurs.
        """
        if db is None or user_id is None or document_id is None:
            return None
        try:
            create_payload = ProcessingHistoryCreate(
                user_id=user_id,
                document_id=document_id,
                action_type=action_type,
                status=ProcessingStatus.PENDING,
            )
            return cls.create_history(db, create_payload, reuse_pending=True)
        except Exception as exc:
            try:
                db.rollback()
            except Exception:
                pass
            logger.error(
                f"[HistoryService] Failed to start history for user_id={user_id}, "
                f"document_id={document_id}, action={action_type}: {exc}"
            )
            return None

    @classmethod
    def safe_complete_action(
        cls,
        db: Optional[Session],
        history_id: Optional[int],
        execution_time_ms: Optional[int] = None,
        *,
        user_id: Optional[int] = None,
    ) -> Optional[ProcessingHistory]:
        """
        Safely mark a history record as SUCCESS without interrupting document processing
        if a database error occurs.
        """
        if db is None or history_id is None:
            return None
        try:
            safe_ms = max(0, int(execution_time_ms)) if execution_time_ms is not None else 0
            return cls.mark_success(db, history_id, execution_time_ms=safe_ms, current_user_id=user_id)
        except Exception as exc:
            try:
                db.rollback()
            except Exception:
                pass
            logger.error(
                f"[HistoryService] Failed to mark history_id={history_id} as SUCCESS: {exc}"
            )
            return None

    @classmethod
    def safe_fail_action(
        cls,
        db: Optional[Session],
        history_id: Optional[int],
        error_message: str,
        execution_time_ms: Optional[int] = None,
        *,
        user_id: Optional[int] = None,
    ) -> Optional[ProcessingHistory]:
        """
        Safely mark a history record as FAILED without masking or altering the
        caller's original processing error.
        """
        if db is None or history_id is None:
            return None
        try:
            safe_ms = max(0, int(execution_time_ms)) if execution_time_ms is not None else 0
            return cls.mark_failed(
                db,
                history_id,
                error_message=error_message,
                execution_time_ms=safe_ms,
                current_user_id=user_id,
            )
        except Exception as exc:
            try:
                db.rollback()
            except Exception:
                pass
            logger.error(
                f"[HistoryService] Failed to mark history_id={history_id} as FAILED: {exc}"
            )
            return None

    @classmethod
    def execute_tracked_action(
        cls,
        db: Optional[Session],
        user_id: Optional[int],
        document_id: Optional[int],
        action_type: ActionType | str,
        operation: Callable[[], T],
    ) -> T:
        """
        Execute a document processing step (`EXTRACT`, `TRANSLATE`, or `SUMMARIZE`)
        while automatically managing its ProcessingHistory lifecycle:
        - Records `PENDING` before execution (if authenticated and `document_id` is valid).
        - Measures `execution_time_ms` using monotonic performance counter.
        - Updates status to `SUCCESS` on normal completion.
        - Updates status to `FAILED` with sanitized `error_message` if `operation` raises,
          then re-raises the original exception untouched.
        - Any internal history logging error is isolated and never alters `operation` output.
        """
        history_record = cls.safe_start_action(
            db=db,
            user_id=user_id,
            document_id=document_id,
            action_type=action_type,
        )
        history_id = history_record.id if history_record is not None else None
        start_perf = time.perf_counter()

        try:
            result = operation()
        except Exception as exc:
            elapsed_ms = max(0, int((time.perf_counter() - start_perf) * 1000))
            err_detail = getattr(exc, "detail", None) or str(exc) or exc.__class__.__name__
            cls.safe_fail_action(
                db=db,
                history_id=history_id,
                error_message=str(err_detail),
                execution_time_ms=elapsed_ms,
                user_id=user_id,
            )
            raise

        elapsed_ms = max(0, int((time.perf_counter() - start_perf) * 1000))
        cls.safe_complete_action(
            db=db,
            history_id=history_id,
            execution_time_ms=elapsed_ms,
            user_id=user_id,
        )
        return result


history_service = HistoryService()

