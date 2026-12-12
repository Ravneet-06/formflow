import sqlite3
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.database import create_db_engine, get_db, normalize_database_url
from app.main import create_app
from app.migrations import DEFAULT_DEMO_PASSWORD, DEFAULT_USER_ID, run_safe_migrations
from app.seed import seed_database


@pytest.fixture()
def env(tmp_path):
    db_file = tmp_path / "comp_test.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine, class_=Session
    )
    db = TestingSessionLocal()
    try:
        run_safe_migrations(test_engine, db)
        seed_database(db)
    finally:
        db.close()

    def override_get_db():
        s = TestingSessionLocal()
        try:
            yield s
        finally:
            s.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as client:
        login_res = client.post(
            "/api/auth/login",
            json={"email": "creator@formflow.app", "password": DEFAULT_DEMO_PASSWORD},
        )
        assert login_res.status_code == 200
        client.headers.update({"Authorization": f"Bearer {login_res.json()['token']}"})
        yield client, test_engine, TestingSessionLocal, db_file


def test_registration_login_logout_and_unauthenticated_protection(env):
    client, _, _, db_file = env

    # Unauthenticated requests to private endpoints return 401
    unauth = TestClient(client.app)
    assert unauth.get("/api/forms").status_code == 401
    assert unauth.get("/api/auth/me").status_code == 401
    assert unauth.post("/api/forms", json={"title": "Hack"}).status_code == 401

    # X-User-Id alone is ignored (returns 401)
    assert unauth.get("/api/forms", headers={"X-User-Id": DEFAULT_USER_ID}).status_code == 401

    # Register a new user
    reg = unauth.post(
        "/api/auth/register",
        json={"name": "New User", "email": "newuser@example.com", "password": "secret123"},
    )
    assert reg.status_code == 201
    token = reg.json()["token"]
    assert reg.json()["user"]["email"] == "newuser@example.com"

    # Password is stored hashed, never plaintext
    conn = sqlite3.connect(db_file)
    pw_hash = conn.execute(
        "SELECT password_hash FROM users WHERE email='newuser@example.com'"
    ).fetchone()[0]
    conn.close()
    assert pw_hash and pw_hash.startswith("pbkdf2_sha256$") and "secret123" not in pw_hash

    # Duplicate email rejected with 409
    dup = unauth.post(
        "/api/auth/register",
        json={"name": "Dup", "email": "NEWUSER@example.com", "password": "secret123"},
    )
    assert dup.status_code == 409

    # New user starts with empty My Forms and can access templates
    auth_headers = {"Authorization": f"Bearer {token}"}
    assert len(unauth.get("/api/forms", headers=auth_headers).json()) == 0
    assert len(unauth.get("/api/templates", headers=auth_headers).json()) == 2

    # Wrong password rejected
    bad_login = unauth.post(
        "/api/auth/login",
        json={"email": "newuser@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Logout invalidates the session token
    assert unauth.post("/api/auth/logout", headers=auth_headers).status_code == 204
    assert unauth.get("/api/auth/me", headers=auth_headers).status_code == 401
    assert unauth.get("/api/forms", headers=auth_headers).status_code == 401


def test_safe_migrations_idempotent_on_legacy_db(tmp_path):
    """Simulate migrating a pre-migration database and running migrations twice."""
    db_file = tmp_path / "legacy.db"
    conn = sqlite3.connect(db_file)
    conn.executescript(
        """
        CREATE TABLE forms (
            id VARCHAR(36) PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            description TEXT,
            status VARCHAR(20) NOT NULL,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE TABLE questions (
            id VARCHAR(36) PRIMARY KEY,
            form_id VARCHAR(36) NOT NULL,
            order_index INTEGER NOT NULL,
            type VARCHAR(50) NOT NULL,
            title VARCHAR(500) NOT NULL,
            description TEXT,
            required BOOLEAN NOT NULL,
            options_json TEXT,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        );
        CREATE TABLE responses (
            id VARCHAR(36) PRIMARY KEY,
            form_id VARCHAR(36) NOT NULL,
            submitted_at DATETIME NOT NULL
        );
        CREATE TABLE answers (
            id VARCHAR(36) PRIMARY KEY,
            response_id VARCHAR(36) NOT NULL,
            question_id VARCHAR(36) NOT NULL,
            value TEXT NOT NULL
        );
        INSERT INTO forms VALUES ('f1', 'User Legacy Form', 'Desc', 'draft', '2026-12-12 08:00:00', '2026-12-12 08:00:00');
        INSERT INTO forms VALUES ('t1', 'Customer Product Feedback', 'Tmpl', 'published', '2026-12-10 08:00:00', '2026-12-10 08:00:00');
        """
    )
    conn.commit()
    conn.close()

    eng = create_db_engine(f"sqlite:///{db_file}")
    Local = sessionmaker(autocommit=False, autoflush=False, bind=eng, class_=Session)
    for _ in range(2):  # run twice
        db = Local()
        try:
            run_safe_migrations(eng, db)
            seed_database(db)
        finally:
            db.close()

    conn = sqlite3.connect(db_file)
    f1 = conn.execute("SELECT owner_id, is_template FROM forms WHERE id='f1'").fetchone()
    t1 = conn.execute("SELECT owner_id, is_template FROM forms WHERE id='t1'").fetchone()
    conn.close()
    assert f1 == (DEFAULT_USER_ID, 0)
    assert t1 == (None, 1)


def test_all_8_question_types_options_spaces_and_negative_bounds(env):
    client, *_ = env
    form = client.post("/api/forms", json={"title": "Full 8 Types", "description": "Test"}).json()
    fid = form["id"]
    q_short = form["questions"][0]["id"]

    # Add remaining 7 types including negative number bounds
    q_long = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "long_text", "title": "Bio", "description": "Help text", "required": False},
    ).json()["id"]
    q_mc = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "multiple_choice", "title": "Role", "required": True, "options": ["Software Engineer", "Product Manager"]},
    ).json()["id"]
    q_dd = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "dropdown", "title": "Region", "required": True, "options": ["North America", "Asia Pacific"]},
    ).json()["id"]
    q_email = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "email", "title": "Email", "required": True},
    ).json()["id"]
    q_num_neg = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "number", "title": "Celsius", "required": True, "settings": {"min": -20, "max": 50}},
    ).json()["id"]
    q_num_free = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "number", "title": "Free Number", "required": False},
    ).json()["id"]
    q_yn = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "yes_no", "title": "Agree?", "required": True},
    ).json()["id"]
    q_rating = client.post(
        f"/api/forms/{fid}/questions",
        json={"type": "rating", "title": "Score", "required": True},
    ).json()["id"]

    # Preserve spaces in option updates (no mid-typing strip)
    upd_opt = client.patch(
        f"/api/forms/{fid}/questions/{q_mc}",
        json={"options": ["Software ", "Product Manager"]},
    )
    assert upd_opt.status_code == 200
    assert upd_opt.json()["options"] == ["Software ", "Product Manager"]

    # Restore clean option
    client.patch(
        f"/api/forms/{fid}/questions/{q_mc}",
        json={"options": ["Software Engineer", "Product Manager"]},
    )

    # Reject invalid bounds (min > max)
    bad_bounds = client.patch(
        f"/api/forms/{fid}/questions/{q_num_neg}",
        json={"settings": {"min": 100, "max": 10}},
    )
    assert bad_bounds.status_code == 422

    # Publish & submit valid response with negative number -15 and skipped optional q_long / q_num_free
    assert client.patch(f"/api/forms/{fid}", json={"status": "published"}).status_code == 200
    sub = client.post(
        f"/api/forms/{fid}/responses",
        json={
            "answers": [
                {"question_id": q_short, "value": "Aarav"},
                {"question_id": q_mc, "value": "Software Engineer"},
                {"question_id": q_dd, "value": "Asia Pacific"},
                {"question_id": q_email, "value": "aarav@example.com"},
                {"question_id": q_num_neg, "value": "-15"},
                {"question_id": q_yn, "value": "yes"},
                {"question_id": q_rating, "value": "5"},
            ]
        },
    )
    assert sub.status_code == 201, sub.text

    # Reject -25 (below min -20)
    too_low = client.post(
        f"/api/forms/{fid}/responses",
        json={
            "answers": [
                {"question_id": q_short, "value": "Aarav"},
                {"question_id": q_mc, "value": "Software Engineer"},
                {"question_id": q_dd, "value": "Asia Pacific"},
                {"question_id": q_email, "value": "aarav@example.com"},
                {"question_id": q_num_neg, "value": "-25"},
                {"question_id": q_yn, "value": "yes"},
                {"question_id": q_rating, "value": "5"},
            ]
        },
    )
    assert too_low.status_code == 422

    # Check analytics
    ana = client.get(f"/api/forms/{fid}/analytics").json()
    assert ana["total_responses"] == 1
    stats_by_id = {q["question_id"]: q for q in ana["questions"]}
    assert stats_by_id[q_num_neg]["min_value"] == -15.0
    assert stats_by_id[q_num_free]["total_answers"] == 0
    assert stats_by_id[q_long]["total_answers"] == 0


def test_template_independence_and_privacy(env):
    client, *_ = env
    tmpls = client.get("/api/templates").json()
    t0 = tmpls[0]

    # Templates cannot accept direct submissions
    assert client.post(f"/api/forms/{t0['id']}/responses", json={"answers": []}).status_code == 400

    # Copy template as user 1
    copied = client.post(f"/api/templates/{t0['id']}/use").json()
    assert copied["title"] == t0["title"]
    assert copied["status"] == "draft"

    # Edit & delete copied form -> original template remains untouched
    client.patch(f"/api/forms/{copied['id']}", json={"title": "My Custom Copy"})
    client.delete(f"/api/forms/{copied['id']}")

    tmpls_after = client.get("/api/templates").json()
    assert tmpls_after[0]["title"] == t0["title"]
    assert tmpls_after[0]["question_count"] == t0["question_count"]

    # Missing resources return 404
    assert client.get("/api/forms/does-not-exist").status_code == 404
    assert client.get("/api/forms/does-not-exist/responses").status_code == 404
    assert client.post("/api/templates/does-not-exist/use").status_code == 404


def test_postgresql_url_normalization_and_engine_config():
    assert (
        normalize_database_url('"postgres://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=require"')
        == "postgresql://user:pass@ep-demo.aws.neon.tech/neondb?sslmode=require"
    )
    assert normalize_database_url("sqlite:///./typeform.db") == "sqlite:///./typeform.db"

    pg_engine = create_db_engine("postgres://user:pass@ep-demo.aws.neon.tech/neondb")
    assert pg_engine.dialect.name == "postgresql"
    assert pg_engine.pool._pre_ping is True
    pg_engine.dispose()
