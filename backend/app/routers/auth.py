from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import _extract_bearer_token, get_current_user
from app.models import AuthSession, User
from app.schemas import AuthResponse, LoginRequest, RegisterRequest, UserOut
from app.security import generate_session_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

SESSION_TTL_DAYS = 7


def _create_session_for_user(user: User, db: Session) -> AuthResponse:
    token = generate_session_token()
    now = datetime.now(timezone.utc)
    session_row = AuthSession(
        token=token,
        user_id=user.id,
        created_at=now,
        expires_at=now + timedelta(days=SESSION_TTL_DAYS),
    )
    db.add(session_row)
    db.commit()
    return AuthResponse(token=token, user=UserOut.model_validate(user))


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists.",
        )

    user = User(
        name=payload.name,
        email=payload.email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    return _create_session_for_user(user, db)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    return _create_session_for_user(user, db)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    authorization: str | None = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    token = _extract_bearer_token(authorization)
    if token:
        session_row = db.get(AuthSession, token)
        if session_row:
            db.delete(session_row)
            db.commit()
    return None


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
