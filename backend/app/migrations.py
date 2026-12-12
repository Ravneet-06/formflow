from sqlalchemy import Engine, inspect, select, text
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Form, Question, User
from app.security import hash_password

DEFAULT_USER_ID = "demo-user-1"
SECONDARY_USER_ID = "demo-user-2"
DEFAULT_DEMO_PASSWORD = "password123"

TEMPLATE_TITLES = {
    "Customer Product Feedback",
    "Tech Conference 2026 Registration",
}


def _get_table_columns(engine: Engine, table_name: str) -> set[str]:
    inspector = inspect(engine)
    return {col["name"] for col in inspector.get_columns(table_name)}


def run_safe_migrations(engine: Engine, db: Session) -> None:
    """Apply backward-compatible schema migrations and preserve all existing records."""
    Base.metadata.create_all(bind=engine)

    bool_default = "0" if engine.dialect.name == "sqlite" else "false"
    form_cols = _get_table_columns(engine, "forms")
    with engine.begin() as conn:
        if "owner_id" not in form_cols:
            conn.execute(
                text(
                    "ALTER TABLE forms ADD COLUMN owner_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE"
                )
            )
        if "is_template" not in form_cols:
            conn.execute(
                text(
                    f"ALTER TABLE forms ADD COLUMN is_template BOOLEAN NOT NULL DEFAULT {bool_default}"
                )
            )

        question_cols = _get_table_columns(engine, "questions")
        if "settings_json" not in question_cols:
            conn.execute(text("ALTER TABLE questions ADD COLUMN settings_json TEXT"))

        user_cols = _get_table_columns(engine, "users")
        if "password_hash" not in user_cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR(255)"))

    demo_users = [
        (DEFAULT_USER_ID, "Demo Creator", "creator@formflow.app"),
        (SECONDARY_USER_ID, "Alex Rivera", "alex@formflow.app"),
    ]
    for uid, name, email in demo_users:
        existing_user = db.get(User, uid)
        if not existing_user:
            db.add(
                User(
                    id=uid,
                    name=name,
                    email=email,
                    password_hash=hash_password(DEFAULT_DEMO_PASSWORD),
                )
            )
        elif not existing_user.password_hash:
            existing_user.password_hash = hash_password(DEFAULT_DEMO_PASSWORD)
    db.flush()

    forms = db.scalars(select(Form)).all()
    for form in forms:
        if form.title in TEMPLATE_TITLES and form.owner_id is None:
            form.is_template = True
        elif not form.is_template and form.owner_id is None:
            form.owner_id = DEFAULT_USER_ID

    exp_questions = db.scalars(
        select(Question).where(
            Question.type == "number",
            Question.title == "Years of professional experience",
        )
    ).all()
    for q in exp_questions:
        if not q.settings_json:
            q.settings = {"min": 0}

    db.commit()
