"""
Authentication API Router
-------------------------
Endpoints for user registration, login, logout, and token refresh.
"""

from typing import Optional, cast

from fastapi import APIRouter, Depends, File, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user, get_db
from app.core.exceptions import (
    BadRequestException,
    PayloadTooLargeException,
    UnsupportedMediaTypeException,
)
from app.core.logger import logger
from app.core.network import extract_client_ip, parse_device_summary
from app.core.rate_limiter import RateLimiter
from app.core.security import create_access_token
from app.models.access_log import UserAccessLog
from app.models.user import User
from app.schemas.common import ApiResponse, ErrorResponse
from app.schemas.user import (
    AvatarUploadResponse,
    PasswordChangeRequest,
    TokenResponse,
    UserCreate,
    UserLogin,
    UserResponse,
    UserUpdate,
)
from app.services.auth_service import AuthService
from app.services.storage_service import StorageService
from app.services.subscription_service import SubscriptionService

router = APIRouter()
storage_service = StorageService()


def _record_access_log(db: Session, user_id: int, request: Optional[Request], action: str) -> None:
    """Best-effort audit record of user login or registration IP and device."""
    try:
        ip = extract_client_ip(request)
        raw_ua = (request.headers.get("user-agent") if request is not None else None) or ""
        ua_trimmed = raw_ua[:255] if raw_ua else None
        device = parse_device_summary(raw_ua)
        with db.begin_nested():
            entry = UserAccessLog(
                user_id=user_id,
                ip_address=ip,
                user_agent=ua_trimmed,
                device_summary=device,
                action=action,
            )
            db.add(entry)
        db.commit()
    except Exception as exc:
        logger.warning(f"[Auth] Failed to record access log for user {user_id}: {exc}")


@router.post(
    "/register",
    response_model=ApiResponse[UserResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
    description="Registers a new user with default 'free' role. Validates email and password, hashes password with bcrypt, and checks for duplicate email.",
    dependencies=[Depends(RateLimiter(max_requests=3, window_seconds=60, scope="auth_register"))],
)
def register(
    user_in: UserCreate,
    request: Request = cast(Request, None),
    db: Session = Depends(get_db),
) -> ApiResponse[UserResponse]:
    """
    Register a new user account.
    Returns 201 Created and user information without exposing password or hash.
    """
    user = AuthService.register_user(db=db, user_in=user_in)
    user_id = user.id
    user_response = UserResponse.model_validate(user)
    _record_access_log(db=db, user_id=user_id, request=request, action="register")
    return ApiResponse(
        success=True,
        message="Đăng ký tài khoản thành công.",
        data=user_response,
    )


@router.post(
    "/login",
    response_model=ApiResponse[TokenResponse],
    status_code=status.HTTP_200_OK,
    summary="Authenticate user credentials",
    description="Authenticates an active user using email and password. Returns 200 OK with bearer access token and safe user information.",
    dependencies=[Depends(RateLimiter(max_requests=5, window_seconds=60, scope="auth_login"))],
)
def login(
    credentials: UserLogin,
    request: Request = cast(Request, None),
    db: Session = Depends(get_db),
) -> ApiResponse[TokenResponse]:
    """
    Authenticate user credentials.
    Returns 200 OK with bearer access token and safe user object on success.
    Raises 401 INVALID_CREDENTIALS for invalid email/password, or 403 ACCOUNT_INACTIVE for inactive accounts.
    """
    user = AuthService.authenticate_user(db=db, user_in=credentials)
    SubscriptionService.sync_user_role_from_subscription(db=db, user=user)
    user_id = user.id
    user_response = UserResponse.model_validate(user)
    _record_access_log(db=db, user_id=user_id, request=request, action="login")
    access_token = create_access_token(subject=user_id)
    return ApiResponse(
        success=True,
        message="Đăng nhập thành công.",
        data=TokenResponse(
            access_token=access_token,
            token_type="bearer",
            user=user_response,
        ),
    )


@router.get(
    "/me",
    response_model=ApiResponse[UserResponse],
    status_code=status.HTTP_200_OK,
    summary="Get current user profile",
    description="Returns profile of the currently authenticated user based on Bearer token.",
)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[UserResponse]:
    """
    Get current user information.
    Requires a valid Bearer access token.
    Returns 200 OK and UserResponse without password or password hash.
    """
    SubscriptionService.sync_user_role_from_subscription(db=db, user=current_user)
    return ApiResponse(
        success=True,
        message="Lấy thông tin tài khoản thành công.",
        data=UserResponse.model_validate(current_user),
    )


@router.patch(
    "/me",
    response_model=ApiResponse[UserResponse],
    status_code=status.HTTP_200_OK,
    summary="Update current user profile",
    description="Updates editable profile fields (full_name) for the currently authenticated user.",
)
def update_me(
    user_update: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[UserResponse]:
    """
    Update profile details for the currently logged-in user.
    Currently supports updating `full_name`.
    Prevents altering system fields (`id`, `email`, `role`, `is_active`).
    """
    updated_user = AuthService.update_user_profile(
        db=db,
        user=current_user,
        user_update=user_update,
    )
    return ApiResponse(
        success=True,
        message="Cập nhật thông tin tài khoản thành công.",
        data=UserResponse.model_validate(updated_user),
    )


@router.post(
    "/change-password",
    response_model=ApiResponse[None],
    status_code=status.HTTP_200_OK,
    summary="Change user password",
    description="Changes password for currently authenticated user after verifying current password.",
    dependencies=[Depends(RateLimiter(max_requests=5, window_seconds=60, scope="auth_change_password"))],
)
def change_password(
    data: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """
    Change password for the current logged-in user.
    Requires valid Bearer token, correct current password, and strong new password.
    Never returns or logs plaintext passwords or hash values.
    """
    AuthService.change_password(
        db=db,
        user=current_user,
        data=data,
    )
    return ApiResponse(
        success=True,
        message="Đổi mật khẩu thành công.",
        data=None,
    )


@router.post(
    "/logout",
    response_model=ApiResponse[None],
    status_code=status.HTTP_200_OK,
    summary="Log out user",
    description=(
        "Confirms client logout request. In stateless JWT architecture, "
        "tokens are not blacklisted server-side; the client MUST discard the token. "
        "Token is not revoked immediately on server."
    ),
)
def logout(
    current_user: User = Depends(get_current_user),
) -> ApiResponse[None]:
    """
    Log out the current user session.
    Requires a valid Bearer token.
    Returns 200 OK. Frontend must clear the stored token from client storage.
    """
    return ApiResponse(
        success=True,
        message="Đăng xuất thành công.",
        data=None,
    )


# ── User Profile Avatar Operations ────────────────────────────────────────────

@router.post(
    "/me/avatar",
    response_model=ApiResponse[AvatarUploadResponse],
    status_code=status.HTTP_200_OK,
    summary="Upload user avatar image",
    description=(
        "Uploads and updates the avatar image for the authenticated user via multipart/form-data. "
        "Validates actual binary magic bytes (JPEG, PNG, WebP) and restricts maximum file size to 2 MB. "
        "Safely handles old avatar cleanup upon successful database update."
    ),
    responses={
        status.HTTP_200_OK: {
            "model": ApiResponse[AvatarUploadResponse],
            "description": "Avatar uploaded and profile updated successfully.",
        },
        status.HTTP_400_BAD_REQUEST: {
            "model": ErrorResponse,
            "description": "Invalid input payload: empty file, missing upload file, or unreadable stream.",
        },
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Missing, invalid, or expired JWT Bearer token.",
        },
        status.HTTP_413_CONTENT_TOO_LARGE: {
            "model": ErrorResponse,
            "description": "Uploaded image file size exceeds the 2 MB limit.",
        },
        status.HTTP_415_UNSUPPORTED_MEDIA_TYPE: {
            "model": ErrorResponse,
            "description": "Unsupported media format. Only valid JPEG, PNG, and WebP images are allowed.",
        },
        status.HTTP_500_INTERNAL_SERVER_ERROR: {
            "model": ErrorResponse,
            "description": "Database or filesystem persistence failure.",
        },
    },
    dependencies=[Depends(RateLimiter(max_requests=10, window_seconds=60, scope="auth_avatar"))],
)
def upload_avatar(
    file: UploadFile = File(..., description="Image file (JPEG, PNG, WebP up to 2 MB)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[AvatarUploadResponse]:
    """
    Tải lên và cập nhật ảnh đại diện của người dùng hiện tại.
    - Yêu cầu xác thực JWT Bearer token.
    - Nhận tệp qua multipart/form-data.
    - Kiểm tra tệp rỗng, dung lượng vượt quá 2 MB (HTTP 413).
    - Kiểm tra Magic Bytes thực tế, chỉ chấp nhận JPEG, PNG, WebP (HTTP 415).
    - Cập nhật avatar_url trong cơ sở dữ liệu và dọn dẹp ảnh cũ an toàn.
    """
    if not file or not file.filename:
        raise BadRequestException(
            message="Vui lòng chọn một tệp hình ảnh hợp lệ để tải lên.",
            error_code="FILE_MISSING",
        )

    try:
        # Đưa con trỏ tệp về vị trí đầu trước khi đọc nhằm đảm bảo tính toàn vẹn dữ liệu
        raw_file = file.file
        if hasattr(raw_file, "seek"):
            raw_file.seek(0)
        content = raw_file.read()
    except Exception as read_err:
        raise BadRequestException(
            message=f"Không thể đọc nội dung tệp tải lên: {read_err}",
            error_code="FILE_READ_ERROR",
        )

    if not content or len(content) == 0:
        raise BadRequestException(
            message="Tệp ảnh tải lên không được để rỗng.",
            error_code="EMPTY_FILE",
        )

    max_size = getattr(settings, "MAX_AVATAR_SIZE_BYTES", 2 * 1024 * 1024)
    if len(content) > max_size:
        raise PayloadTooLargeException(
            message="Kích thước tệp ảnh vượt quá giới hạn tối đa cho phép (2 MB).",
            details={"max_size": max_size, "actual_size": len(content)},
        )

    detected_format = StorageService.detect_image_format(content)
    if not detected_format:
        raise UnsupportedMediaTypeException(
            message="Định dạng tệp không được hỗ trợ. Chỉ chấp nhận các định dạng JPEG, PNG và WebP.",
            details={"allowed_formats": ["jpeg", "png", "webp"]},
        )

    avatar_url, _user = AuthService.update_user_avatar(
        db=db,
        user=current_user,
        content=content,
        storage_service=storage_service,
    )

    return ApiResponse(
        success=True,
        message="Cập nhật ảnh đại diện thành công.",
        data=AvatarUploadResponse(avatar_url=avatar_url),
    )


@router.delete(
    "/me/avatar",
    response_model=ApiResponse[None],
    status_code=status.HTTP_200_OK,
    summary="Delete user avatar",
    description=(
        "Deletes the authenticated user's current avatar file from storage "
        "and resets the database avatar_url to null."
    ),
    responses={
        status.HTTP_200_OK: {
            "model": ApiResponse[None],
            "description": "Avatar deleted and profile updated successfully.",
        },
        status.HTTP_400_BAD_REQUEST: {
            "model": ErrorResponse,
            "description": "User account does not currently have an avatar configured to delete.",
        },
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Missing, invalid, or expired JWT Bearer token.",
        },
        status.HTTP_500_INTERNAL_SERVER_ERROR: {
            "model": ErrorResponse,
            "description": "Database persistence failure during avatar deletion.",
        },
    },
)
def delete_avatar(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApiResponse[None]:
    """
    Xóa ảnh đại diện của người dùng hiện tại.
    - Yêu cầu xác thực JWT Bearer token.
    - Xóa tệp vật lý tương ứng khỏi hệ thống lưu trữ đĩa.
    - Đặt lại avatar_url = None trong cơ sở dữ liệu.
    - Trả về HTTP 400 nếu tài khoản chưa thiết lập ảnh đại diện để xóa.
    """
    AuthService.delete_user_avatar(
        db=db,
        user=current_user,
        storage_service=storage_service,
    )

    return ApiResponse(
        success=True,
        message="Xóa ảnh đại diện thành công.",
        data=None,
    )
