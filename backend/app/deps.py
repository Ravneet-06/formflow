from datetime import datetime, timezone
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AuthSession, Form, User


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def get_optional_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
) -> User | None:
    """Resolve authenticated user from Bearer session token, or None if unauthenticated."""
    token = _extract_bearer_token(authorization)
    if not token:
        return None

    session_row = db.get(AuthSession, token)
    if not session_row:
        return None

    if _as_utc(session_row.expires_at) <= datetime.now(timezone.utc):
        db.delete(session_row)
        db.commit()
        return None

    return db.get(User, session_row.user_id)


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
) -> User:
    """Require a valid Bearer session token."""
    user = get_optional_current_user(authorization=authorization, db=db)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )
    return user


def assert_form_owner(form: Form | None, user: User, allow_template: bool = False) -> Form:
    """Ensure the form exists, is not an immutable template (unless allowed), and belongs to the user."""
    if not form:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Form not found.")
    if form.is_template and not allow_template:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Templates are read-only. Click 'Use Template' to create your own editable copy.",
        )
    if not form.is_template and form.owner_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this form.",
        )
    return form
