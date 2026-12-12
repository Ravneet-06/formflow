from collections.abc import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(url: str) -> str:
    """Normalize surrounding quotes and legacy postgres:// URLs for SQLAlchemy 2.0."""
    cleaned = url.strip().strip('"').strip("'").strip()
    if cleaned.startswith("postgres://"):
        return "postgresql://" + cleaned[len("postgres://") :]
    return cleaned


def create_db_engine(database_url: str | None = None):
    url = normalize_database_url(database_url or get_settings().database_url)
    is_sqlite = url.startswith("sqlite")

    connect_args: dict[str, object] = {}
    engine_kwargs: dict[str, object] = {"future": True}

    if is_sqlite:
        connect_args["check_same_thread"] = False
    else:
        # Neon / managed PostgreSQL: keep connections healthy across serverless scale-to-zero
        engine_kwargs["pool_pre_ping"] = True
        engine_kwargs["pool_recycle"] = 300
        if (
            "sslmode=" not in url
            and "localhost" not in url
            and "127.0.0.1" not in url
        ):
            connect_args["sslmode"] = "require"

    db_engine = create_engine(url, connect_args=connect_args, **engine_kwargs)

    if is_sqlite:
        @event.listens_for(db_engine, "connect")
        def set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return db_engine


engine = create_db_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, class_=Session)


def get_db() -> Generator[Session, None, None]:
    """Yield a database session and ensure it is closed after the request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
