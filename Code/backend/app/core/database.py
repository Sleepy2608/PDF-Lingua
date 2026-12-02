from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings
from app.core.logger import logger

# Configure connection arguments based on database dialect
connect_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    connect_args["check_same_thread"] = False

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    echo=False,
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

class Base(DeclarativeBase):
    pass


def check_db_connection() -> bool:
    """Verify that the database engine can establish a working connection."""
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            return True
    except Exception as e:
        logger.warning(f"[DB] Could not connect to database: {e}")
        return False


def _migrate_db_schema(bind_engine=None) -> None:
    """
    Kiểm tra và tự động bổ sung các cột mới vào bảng nếu chưa tồn tại.
    Đồng thời chuẩn hóa dữ liệu cũ (ví dụ: chuyển đổi role 'FREE' -> 'free')
    để đảm bảo tương thích ngược tuyệt đối trên cả SQLite và PostgreSQL.
    """
    from sqlalchemy import inspect

    target = bind_engine or engine
    inspector = inspect(target)
    if inspector is None:
        return
    existing_tables = inspector.get_table_names()

    if "users" in existing_tables:
        columns = [col["name"] for col in inspector.get_columns("users")]
        if "avatar_url" not in columns:
            logger.info("[DB Migration] Bổ sung cột avatar_url vào bảng users...")
            with target.begin() as conn:
                conn.execute(text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) DEFAULT NULL"))
            logger.info("[DB Migration] Đã bổ sung cột avatar_url thành công.")

        # Chuẩn hóa dữ liệu role cũ viết hoa ('FREE', 'PRO', 'ADMIN') về chữ thường ('free', 'pro', 'admin')
        try:
            is_postgres = getattr(target.dialect, "name", "") == "postgresql"
            if is_postgres:
                with target.connect() as conn:
                    autocommit_conn = conn.execution_options(isolation_level="AUTOCOMMIT")
                    for val in ("free", "pro", "ultra", "admin", "FREE", "PRO", "ULTRA", "ADMIN"):
                        try:
                            autocommit_conn.execute(text(f"ALTER TYPE user_role ADD VALUE IF NOT EXISTS '{val}'"))
                        except Exception:
                            pass
            with target.begin() as conn:
                conn.execute(text("UPDATE users SET role = 'free' WHERE LOWER(CAST(role AS TEXT)) = 'free' AND CAST(role AS TEXT) != 'free'"))
                conn.execute(text("UPDATE users SET role = 'pro' WHERE LOWER(CAST(role AS TEXT)) = 'pro' AND CAST(role AS TEXT) != 'pro'"))
                conn.execute(text("UPDATE users SET role = 'ultra' WHERE LOWER(CAST(role AS TEXT)) = 'ultra' AND CAST(role AS TEXT) != 'ultra'"))
                conn.execute(text("UPDATE users SET role = 'admin' WHERE LOWER(CAST(role AS TEXT)) = 'admin' AND CAST(role AS TEXT) != 'admin'"))
            logger.info("[DB Migration] Đã đồng bộ chuẩn hóa role người dùng sang chữ thường.")
        except Exception as e:
            logger.warning(f"[DB Migration] Bỏ qua chuẩn hóa role tự động: {e}")

    if "payment_transactions" in existing_tables:
        tx_columns = [col["name"] for col in inspector.get_columns("payment_transactions")]
        tx_additions = [
            ("promo_code_id", "INTEGER DEFAULT NULL"),
            ("promo_code_snapshot", "VARCHAR(50) DEFAULT NULL"),
            ("original_amount_vnd", "INTEGER DEFAULT NULL"),
            ("discount_amount_vnd", "INTEGER NOT NULL DEFAULT 0"),
        ]
        missing_tx_cols = [(col, ddl) for col, ddl in tx_additions if col not in tx_columns]
        if missing_tx_cols:
            logger.info(
                "[DB Migration] Bổ sung các cột mã giảm giá vào bảng payment_transactions: "
                + ", ".join(col for col, _ in missing_tx_cols)
            )
            with target.begin() as conn:
                for col, ddl in missing_tx_cols:
                    conn.execute(text(f"ALTER TABLE payment_transactions ADD COLUMN {col} {ddl}"))
            logger.info("[DB Migration] Đã bổ sung các cột mã giảm giá vào payment_transactions thành công.")


def init_db() -> None:
    """
    Create all database tables defined in ORM models.

    This function is called once during application startup (lifespan hook
    in main.py). It is idempotent: existing tables are never dropped or
    altered; only missing tables are created.

    Import order matters: all model modules must be imported BEFORE this
    call so SQLAlchemy's metadata registry knows about them.
    """
    import app.models  # noqa: F401: registers User (and future models) with Base.metadata
    Base.metadata.create_all(bind=engine)
    _migrate_db_schema(engine)
    db = SessionLocal()
    try:
        app.models.seed_pricing_plans(db)
        app.models.seed_default_admin(db)
    finally:
        db.close()
    logger.info("[DB] Tables verified / created successfully.")
