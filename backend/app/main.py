from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import SessionLocal, engine
from app.migrations import run_safe_migrations
from app.routers import auth, forms, questions, responses, templates, users
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db = SessionLocal()
    try:
        run_safe_migrations(engine, db)
        if get_settings().auto_seed:
            seed_database(db)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()

    application = FastAPI(
        title="Typeform Clone API",
        version="1.0.0",
        description="REST API for creating conversational forms, collecting responses, and viewing analytics.",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", tags=["health"])
    def health_check():
        return {"status": "ok"}

    application.include_router(auth.router)
    application.include_router(users.router)
    application.include_router(templates.router)
    application.include_router(forms.router)
    application.include_router(questions.router)
    application.include_router(responses.router)

    return application


app = create_app()
