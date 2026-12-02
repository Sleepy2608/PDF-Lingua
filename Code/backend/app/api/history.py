"""
Processing History API Endpoints
---------------------------------------------------------------------
Exposes endpoints for querying document processing history:
- GET /api/history               : List processing histories for the current user (paginated & filterable).
- GET /api/history/{history_id}  : Retrieve details of a specific processing history record.

Security & Access Control:
- Strict authentication required via `get_current_user`.
- Multi-tenant ownership isolation (Anti-IDOR): Users can only view their own processing histories
  and can only filter by documents they own.
- Boundary validation on pagination (`skip >= 0`, `1 <= limit <= 100`) and identifiers (`> 0`).
- Error messages are sanitized; internal stack traces, SQL errors, and system details are never exposed.
"""

from typing import Annotated, Optional

from fastapi import APIRouter, Depends, Path, Query
from fastapi import status as http_status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, get_db
from app.core.exceptions import AppException, BadRequestException, NotFoundException
from app.core.logger import logger
from app.models.user import User, UserRole
from app.schemas.common import ApiResponse
from app.schemas.processing_history import (
    HistoryCleanupResponse,
    HistoryDeleteResponse,
    PageTranslationBulkUpdateRequest,
    PageTranslationItem,
    PageTranslationListResponse,
    PageTranslationUpdateRequest,
    ProcessingHistoryResponse,
    ProcessingResultResponse,
)
from app.services.history_service import history_service

router = APIRouter(prefix="/api/history", tags=["Processing History"])


@router.get("", response_model=ApiResponse[list[ProcessingHistoryResponse]])
async def list_user_histories(
    skip: Annotated[int, Query(ge=0, description="Số lượng bản ghi bỏ qua (>= 0).")] = 0,
    limit: Annotated[int, Query(ge=1, le=100, description="Số lượng bản ghi tối đa trên một trang (1 - 100).")] = 50,
    action_type: Annotated[
        Optional[str],
        Query(description="Lọc theo loại thao tác: EXTRACT | TRANSLATE | SUMMARIZE."),
    ] = None,
    status: Annotated[
        Optional[str],
        Query(description="Lọc theo trạng thái thực thi: SUCCESS | FAILED."),
    ] = None,
    document_id: Annotated[
        Optional[int],
        Query(gt=0, description="Lọc theo ID tài liệu (> 0)."),
    ] = None,
    user_id: Annotated[
        Optional[int],
        Query(gt=0, description="Lọc theo User ID (chỉ dành cho ADMIN, người dùng thường bị bỏ qua)."),
    ] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lấy danh sách lịch sử xử lý tài liệu của người dùng đang đăng nhập.
    Hỗ trợ phân trang (`skip`, `limit`) và lọc theo `action_type`, `status`, `document_id`.
    ADMIN có thể xem tất cả hoặc lọc theo `user_id`. Người dùng thường chỉ xem lịch sử của chính mình (Anti-IDOR).
    """
    if skip < 0:
        raise BadRequestException(
            message="Tham số skip phải lớn hơn hoặc bằng 0.",
            error_code="INVALID_PAGINATION",
            details={"skip": skip},
        )
    if limit < 1 or limit > 100:
        raise BadRequestException(
            message="Tham số limit phải nằm trong khoảng từ 1 đến 100.",
            error_code="INVALID_PAGINATION",
            details={"limit": limit},
        )
    if document_id is not None and document_id <= 0:
        raise BadRequestException(
            message="document_id phải là số nguyên dương (> 0).",
            error_code="INVALID_DOCUMENT_ID",
            details={"document_id": document_id},
        )

    is_admin = (current_user.role == UserRole.ADMIN)
    target_user_id = user_id if is_admin else current_user.id

    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) listing histories "
        f"(target_user_id={target_user_id}, skip={skip}, limit={limit}, action_type={action_type}, status={status}, document_id={document_id})."
    )

    try:
        records = history_service.get_histories_by_user(
            db=db,
            user_id=target_user_id,
            current_user_id=current_user.id,
            is_admin=is_admin,
            skip=skip,
            limit=limit,
            action_type=action_type,
            status=status,
            document_id=document_id,
            exclude_pending=True,
        )
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error listing histories for user_id={target_user_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi truy vấn lịch sử xử lý. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    data = [ProcessingHistoryResponse.model_validate(record) for record in records]
    return ApiResponse(
        data=data,
        message=f"Lấy danh sách {len(data)} bản ghi lịch sử xử lý thành công.",
    )


@router.get("/{history_id}", response_model=ApiResponse[ProcessingHistoryResponse])
async def get_history_detail(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lấy thông tin chi tiết một bản ghi lịch sử xử lý tài liệu theo ID.
    Đảm bảo chỉ chủ sở hữu bản ghi hoặc ADMIN mới được phép truy cập (Anti-IDOR).
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )

    is_admin = (current_user.role == UserRole.ADMIN)
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) requesting history_id={history_id}."
    )

    try:
        record = history_service.get_history_by_id(
            db=db,
            history_id=history_id,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error fetching history_id={history_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi truy vấn chi tiết lịch sử xử lý. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    if record is None:
        raise NotFoundException(
            message=f"Bản ghi lịch sử với ID {history_id} không tồn tại.",
            details={"history_id": history_id},
        )

    return ApiResponse(
        data=ProcessingHistoryResponse.model_validate(record),
        message="Lấy thông tin chi tiết lịch sử xử lý thành công.",
    )


@router.get("/{history_id}/result", response_model=ApiResponse[ProcessingResultResponse])
async def get_history_result(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Truy xuất kết quả xử lý đã lưu của một bản ghi lịch sử theo ID.
    Chỉ cho phép chủ sở hữu hoặc ADMIN truy xuất (Anti-IDOR).
    Trả về chi tiết văn bản gốc, văn bản đã dịch, cấu hình OCR và thông tin tài liệu.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )

    is_admin = (current_user.role == UserRole.ADMIN)
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) requesting result for history_id={history_id}."
    )

    result_data = history_service.get_history_result(
        db=db,
        history_id=history_id,
        current_user_id=current_user.id,
        is_admin=is_admin,
    )

    return ApiResponse(
        data=ProcessingResultResponse.model_validate(result_data),
        message="Truy xuất kết quả xử lý tài liệu thành công.",
    )


@router.get("/{history_id}/pages", response_model=ApiResponse[PageTranslationListResponse])
async def get_history_pages(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lấy danh sách kết quả dịch theo từng trang của một bản ghi lịch sử.
    Chỉ chủ sở hữu hoặc ADMIN mới có quyền truy xuất (Anti-IDOR).
    Các bản ghi cũ chưa lưu mảng `pages` sẽ trả về danh sách rỗng.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )

    is_admin = current_user.role == UserRole.ADMIN
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) "
        f"requesting page list for history_id={history_id}."
    )

    try:
        pages_data = history_service.get_history_pages(
            db=db,
            history_id=history_id,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error fetching pages for history_id={history_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi truy vấn danh sách trang đã dịch. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=PageTranslationListResponse.model_validate(pages_data),
        message=f"Lấy danh sách {pages_data['total_pages']} trang kết quả dịch thành công.",
    )


@router.put("/{history_id}/pages", response_model=ApiResponse[PageTranslationListResponse])
async def update_history_pages_bulk(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    payload: PageTranslationBulkUpdateRequest = ...,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Cập nhật đồng bộ toàn bộ danh sách kết quả dịch theo từng trang và ngôn ngữ đích
    sau khi dịch lại toàn bộ tài liệu.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )

    is_admin = current_user.role == UserRole.ADMIN
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) "
        f"bulk updating {len(payload.pages)} pages for history_id={history_id} (target_lang={payload.target_lang!r})."
    )

    try:
        updated_pages_data = history_service.save_history_pages_bulk(
            db=db,
            history_id=history_id,
            pages=[p.model_dump() for p in payload.pages],
            target_lang=payload.target_lang,
            translated_text=payload.translated_text,
            engine_used=payload.engine_used,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error bulk updating pages for history_id={history_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi đồng bộ danh sách trang đã dịch. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=PageTranslationListResponse.model_validate(updated_pages_data),
        message=f"Cập nhật đồng bộ {updated_pages_data['total_pages']} trang kết quả dịch thành công.",
    )


@router.get("/{history_id}/pages/{page_number}", response_model=ApiResponse[PageTranslationItem])
async def get_history_page_detail(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    page_number: Annotated[int, Path(gt=0, description="Số thứ tự trang gốc trong tài liệu (>= 1).")],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Truy xuất kết quả dịch của một trang cụ thể theo số trang gốc.
    Trả về 404 nếu lịch sử hoặc trang không tồn tại hoặc thuộc về người dùng khác.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )
    if page_number <= 0:
        raise BadRequestException(
            message="page_number phải là số nguyên dương (>= 1).",
            error_code="INVALID_PAGE_NUMBER",
            details={"page_number": page_number},
        )

    is_admin = current_user.role == UserRole.ADMIN
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) "
        f"requesting page={page_number} for history_id={history_id}."
    )

    try:
        page_data = history_service.get_history_page_result(
            db=db,
            history_id=history_id,
            page_number=page_number,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except SQLAlchemyError as exc:
        logger.error(
            f"[HistoryAPI] Database error fetching page={page_number} for history_id={history_id}: {exc}"
        )
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi truy vấn kết quả dịch theo trang. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=PageTranslationItem.model_validate(page_data),
        message=f"Truy xuất kết quả dịch trang {page_number} thành công.",
    )


@router.put("/{history_id}/pages/{page_number}", response_model=ApiResponse[PageTranslationItem])
async def update_history_page_result(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    page_number: Annotated[int, Path(gt=0, description="Số thứ tự trang gốc cần cập nhật (>= 1).")],
    payload: PageTranslationUpdateRequest = ...,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Cập nhật nội dung dịch của một trang cụ thể trong kết quả lịch sử và đồng bộ
    lại văn bản dịch tổng thể của tài liệu.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )
    if page_number <= 0:
        raise BadRequestException(
            message="page_number phải là số nguyên dương (>= 1).",
            error_code="INVALID_PAGE_NUMBER",
            details={"page_number": page_number},
        )

    is_admin = current_user.role == UserRole.ADMIN
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) "
        f"updating page={page_number} for history_id={history_id}."
    )

    try:
        updated_page = history_service.save_history_page_result(
            db=db,
            history_id=history_id,
            page_number=page_number,
            translated_text=payload.translated_text,
            original_text=payload.original_text,
            target_lang=payload.target_lang,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except SQLAlchemyError as exc:
        logger.error(
            f"[HistoryAPI] Database error updating page={page_number} for history_id={history_id}: {exc}"
        )
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi lưu kết quả dịch theo trang. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=PageTranslationItem.model_validate(updated_page),
        message=f"Cập nhật kết quả dịch trang {page_number} thành công.",
    )


@router.delete("/{history_id}", response_model=ApiResponse[HistoryDeleteResponse])
async def delete_history_record(
    history_id: Annotated[int, Path(gt=0, description="ID định danh bản ghi lịch sử (> 0).")],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Xóa một bản ghi lịch sử xử lý và file kết quả liên quan nếu có.
    Chỉ cho phép chủ sở hữu hoặc ADMIN xóa bản ghi (Anti-IDOR).
    Không làm ảnh hưởng hoặc xóa tài liệu gốc.
    """
    if history_id <= 0:
        raise BadRequestException(
            message="history_id phải là số nguyên dương (> 0).",
            error_code="INVALID_HISTORY_ID",
            details={"history_id": history_id},
        )

    is_admin = (current_user.role == UserRole.ADMIN)
    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) deleting history_id={history_id}."
    )

    try:
        history_service.delete_history(
            db=db,
            history_id=history_id,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except (NotFoundException, BadRequestException):
        raise
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error deleting history_id={history_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi xóa bản ghi lịch sử. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=HistoryDeleteResponse(id=history_id, deleted=True),
        message="Xóa bản ghi lịch sử xử lý thành công.",
    )


@router.post("/cleanup", response_model=ApiResponse[HistoryCleanupResponse])
async def cleanup_expired_histories(
    older_than_days: Annotated[
        Optional[int],
        Query(ge=1, le=365, description="Số ngày lưu trữ để dọn dẹp (mặc định lấy theo cấu hình hệ thống, >= 1)."),
    ] = None,
    user_id: Annotated[
        Optional[int],
        Query(gt=0, description="User ID cần dọn dẹp (chỉ dành cho ADMIN, người dùng thường bị bỏ qua)."),
    ] = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Dọn dẹp các bản ghi lịch sử xử lý và file kết quả đã hết hạn theo chính sách lưu trữ.
    Người dùng thông thường chỉ dọn dẹp lịch sử thuộc sở hữu của mình.
    ADMIN có thể dọn dẹp cho một user cụ thể thông qua `user_id`.
    Bỏ qua các bản ghi đang ở trạng thái PENDING.
    """
    is_admin = (current_user.role == UserRole.ADMIN)
    target_user_id = user_id if (is_admin and user_id is not None) else current_user.id

    logger.info(
        f"[HistoryAPI] User {current_user.email} (id={current_user.id}, role={current_user.role}) requested cleanup "
        f"for target_user_id={target_user_id} with older_than_days={older_than_days}."
    )

    try:
        cleanup_result = history_service.cleanup_expired_histories(
            db=db,
            user_id=target_user_id,
            older_than_days=older_than_days,
            current_user_id=current_user.id,
            is_admin=is_admin,
        )
    except (NotFoundException, BadRequestException):
        raise
    except SQLAlchemyError as exc:
        logger.error(f"[HistoryAPI] Database error during cleanup for user_id={target_user_id}: {exc}")
        raise AppException(
            message="Lỗi cơ sở dữ liệu khi dọn dẹp lịch sử xử lý. Vui lòng thử lại sau.",
            status_code=http_status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_code="DATABASE_ERROR",
            details=None,
        ) from exc

    return ApiResponse(
        data=HistoryCleanupResponse(**cleanup_result),
        message=f"Đã dọn dẹp {cleanup_result['deleted_count']} bản ghi lịch sử xử lý cũ hơn {cleanup_result['older_than_days']} ngày.",
    )



