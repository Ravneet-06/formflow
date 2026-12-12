import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.database import create_db_engine, get_db
from app.main import create_app
from app.migrations import DEFAULT_DEMO_PASSWORD, DEFAULT_USER_ID, run_safe_migrations
from app.seed import seed_database


@pytest.fixture()
def client(tmp_path):
    db_file = tmp_path / "test_typeform.db"
    test_engine = create_db_engine(f"sqlite:///{db_file}")
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_engine, class_=Session
    )
    db = TestingSessionLocal()
    try:
        run_safe_migrations(test_engine, db)
    finally:
        db.close()

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        login_res = test_client.post(
            "/api/auth/login",
            json={"email": "creator@formflow.app", "password": DEFAULT_DEMO_PASSWORD},
        )
        assert login_res.status_code == 200
        test_client.headers.update({"Authorization": f"Bearer {login_res.json()['token']}"})
        yield test_client, TestingSessionLocal


def test_health_check(client):
    test_client, _ = client
    res = test_client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_form_crud_duplicate_and_publish(client):
    test_client, _ = client

    # Create
    create_res = test_client.post(
        "/api/forms", json={"title": "Customer Survey", "description": "Quick check-in"}
    )
    assert create_res.status_code == 201
    form = create_res.json()
    assert form["title"] == "Customer Survey"
    assert form["status"] == "draft"
    assert len(form["questions"]) == 1
    form_id = form["id"]

    # List
    list_res = test_client.get("/api/forms")
    assert list_res.status_code == 200
    assert any(f["id"] == form_id for f in list_res.json())

    # Rename & publish
    patch_res = test_client.patch(
        f"/api/forms/{form_id}", json={"title": "Customer Survey v2", "status": "published"}
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Customer Survey v2"
    assert patch_res.json()["status"] == "published"

    # Unpublish
    unpub_res = test_client.patch(f"/api/forms/{form_id}", json={"status": "draft"})
    assert unpub_res.status_code == 200
    assert unpub_res.json()["status"] == "draft"

    # Duplicate
    dup_res = test_client.post(f"/api/forms/{form_id}/duplicate")
    assert dup_res.status_code == 201
    dup = dup_res.json()
    assert dup["id"] != form_id
    assert dup["title"] == "Customer Survey v2 (Copy)"
    assert dup["status"] == "draft"
    assert len(dup["questions"]) == 1

    # Delete
    del_res = test_client.delete(f"/api/forms/{dup['id']}")
    assert del_res.status_code == 204
    assert test_client.get(f"/api/forms/{dup['id']}").status_code == 404


def test_cannot_publish_empty_form(client):
    test_client, _ = client
    form = test_client.post("/api/forms", json={"title": "Empty Test"}).json()
    q_id = form["questions"][0]["id"]
    test_client.delete(f"/api/forms/{form['id']}/questions/{q_id}")

    res = test_client.patch(f"/api/forms/{form['id']}", json={"status": "published"})
    assert res.status_code == 400


def test_question_crud_and_reorder(client):
    test_client, _ = client
    form = test_client.post("/api/forms", json={"title": "All Types"}).json()
    form_id = form["id"]
    q1_id = form["questions"][0]["id"]

    # Add multiple questions
    q2 = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={
            "type": "multiple_choice",
            "title": "Favorite color?",
            "required": True,
            "options": ["Red", "Blue", "Green"],
        },
    ).json()
    q3 = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "rating", "title": "Rate us", "required": False},
    ).json()

    # Edit q2
    edited = test_client.patch(
        f"/api/forms/{form_id}/questions/{q2['id']}",
        json={"title": "Pick a color", "options": ["Red", "Blue"]},
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Pick a color"
    assert edited.json()["options"] == ["Red", "Blue"]

    # Reorder: q3, q1, q2
    reorder_res = test_client.put(
        f"/api/forms/{form_id}/questions/reorder",
        json={"question_ids": [q3["id"], q1_id, q2["id"]]},
    )
    assert reorder_res.status_code == 200
    reordered_ids = [q["id"] for q in reorder_res.json()]
    assert reordered_ids == [q3["id"], q1_id, q2["id"]]

    # Verify persistence on refetch
    refetched = test_client.get(f"/api/forms/{form_id}").json()
    assert [q["id"] for q in refetched["questions"]] == [q3["id"], q1_id, q2["id"]]

    # Invalid reorder payload rejected
    bad_reorder = test_client.put(
        f"/api/forms/{form_id}/questions/reorder",
        json={"question_ids": [q3["id"]]},
    )
    assert bad_reorder.status_code == 400

    # Delete q1 and check re-indexing
    del_q = test_client.delete(f"/api/forms/{form_id}/questions/{q1_id}")
    assert del_q.status_code == 204
    after_del = test_client.get(f"/api/forms/{form_id}").json()["questions"]
    assert [q["order_index"] for q in after_del] == [0, 1]


def test_response_validation_submission_analytics_and_cascade(client):
    test_client, _ = client
    form = test_client.post("/api/forms", json={"title": "Validation Form"}).json()
    form_id = form["id"]
    q_name = form["questions"][0]["id"]  # required short_text

    q_email = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "email", "title": "Email", "required": True},
    ).json()["id"]
    q_num = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "number", "title": "Age", "required": True},
    ).json()["id"]
    q_choice = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={
            "type": "dropdown",
            "title": "Plan",
            "required": True,
            "options": ["Free", "Pro"],
        },
    ).json()["id"]
    q_rating = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "rating", "title": "Score", "required": True},
    ).json()["id"]
    q_yn = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "yes_no", "title": "Subscribe?", "required": False},
    ).json()["id"]

    # Reject submission when draft
    draft_submit = test_client.post(f"/api/forms/{form_id}/responses", json={"answers": []})
    assert draft_submit.status_code == 400

    # Publish form
    test_client.patch(f"/api/forms/{form_id}", json={"status": "published"})

    # Reject invalid answers
    invalid_submit = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": ""},
                {"question_id": q_email, "value": "not-an-email"},
                {"question_id": q_num, "value": "abc"},
                {"question_id": q_choice, "value": "Enterprise"},
                {"question_id": q_rating, "value": "9"},
            ]
        },
    )
    assert invalid_submit.status_code == 422
    err_q_ids = {e["question_id"] for e in invalid_submit.json()["detail"]["errors"]}
    assert err_q_ids == {q_name, q_email, q_num, q_choice, q_rating}

    # Valid submissions
    sub1 = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": "Alice"},
                {"question_id": q_email, "value": "alice@example.com"},
                {"question_id": q_num, "value": "30"},
                {"question_id": q_choice, "value": "Pro"},
                {"question_id": q_rating, "value": "5"},
                {"question_id": q_yn, "value": "yes"},
            ]
        },
    )
    assert sub1.status_code == 201
    resp_id = sub1.json()["id"]

    sub2 = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": "Bob"},
                {"question_id": q_email, "value": "bob@example.com"},
                {"question_id": q_num, "value": "20"},
                {"question_id": q_choice, "value": "Free"},
                {"question_id": q_rating, "value": "3"},
                {"question_id": q_yn, "value": "no"},
            ]
        },
    )
    assert sub2.status_code == 201

    # List & individual response
    list_resp = test_client.get(f"/api/forms/{form_id}/responses")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 2

    single_resp = test_client.get(f"/api/forms/{form_id}/responses/{resp_id}")
    assert single_resp.status_code == 200
    assert single_resp.json()["id"] == resp_id

    # Analytics
    analytics = test_client.get(f"/api/forms/{form_id}/analytics")
    assert analytics.status_code == 200
    data = analytics.json()
    assert data["total_responses"] == 2
    q_stats = {q["question_id"]: q for q in data["questions"]}
    assert q_stats[q_rating]["average"] == 4.0
    assert q_stats[q_num]["average"] == 25.0
    assert q_stats[q_num]["min_value"] == 20.0
    assert q_stats[q_num]["max_value"] == 30.0
    pro_stat = next(o for o in q_stats[q_choice]["option_stats"] if o["option"] == "Pro")
    assert pro_stat["count"] == 1
    assert pro_stat["percentage"] == 50.0

    # Cascade delete
    del_form = test_client.delete(f"/api/forms/{form_id}")
    assert del_form.status_code == 204
    assert test_client.get(f"/api/forms/{form_id}/responses").status_code == 404


def test_seed_is_idempotent(client):
    _, SessionLocal = client
    db = SessionLocal()
    try:
        seed_database(db)
        seed_database(db)
    finally:
        db.close()

    test_client, _ = client
    templates = test_client.get("/api/templates").json()
    assert len(templates) == 2
    assert all(t["is_template"] is True for t in templates)
    assert sum(t["response_count"] for t in templates) == 7

    # User forms list should be empty until user creates or uses a template
    my_forms = test_client.get("/api/forms").json()
    assert len(my_forms) == 0


def test_number_min_max_validation_and_utc_timestamps(client):
    test_client, _ = client
    form = test_client.post("/api/forms", json={"title": "Bounds Test"}).json()
    assert form["created_at"].endswith("Z")
    form_id = form["id"]
    q_name = form["questions"][0]["id"]

    q_exp = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={
            "type": "number",
            "title": "Years of experience",
            "required": True,
            "settings": {"min": 0, "max": 50},
        },
    ).json()["id"]
    q_temp = test_client.post(
        f"/api/forms/{form_id}/questions",
        json={"type": "number", "title": "Temperature (C)", "required": False},
    ).json()["id"]

    test_client.patch(f"/api/forms/{form_id}", json={"status": "published"})

    # -1 rejected for q_exp (min=0)
    bad_low = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": "Sam"},
                {"question_id": q_exp, "value": "-1"},
            ]
        },
    )
    assert bad_low.status_code == 422

    # 51 rejected for q_exp (max=50)
    bad_high = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": "Sam"},
                {"question_id": q_exp, "value": "51"},
            ]
        },
    )
    assert bad_high.status_code == 422

    # 0 accepted for q_exp, and -10 accepted for generic q_temp
    ok = test_client.post(
        f"/api/forms/{form_id}/responses",
        json={
            "answers": [
                {"question_id": q_name, "value": "Sam"},
                {"question_id": q_exp, "value": "0"},
                {"question_id": q_temp, "value": "-10"},
            ]
        },
    )
    assert ok.status_code == 201
    assert ok.json()["submitted_at"].endswith("Z")


def test_workspace_isolation_and_templates(client):
    test_client, SessionLocal = client
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()

    templates = test_client.get("/api/templates").json()
    tmpl_id = templates[0]["id"]

    # Cannot edit or delete template directly
    assert (
        test_client.patch(f"/api/forms/{tmpl_id}", json={"title": "Hacked"}).status_code == 403
    )
    assert test_client.delete(f"/api/forms/{tmpl_id}").status_code == 403

    # User 1 uses template -> creates independent copy in User 1's workspace
    copied = test_client.post(
        f"/api/templates/{tmpl_id}/use",
        headers={"X-User-Id": DEFAULT_USER_ID},
    )
    assert copied.status_code == 201
    u1_form_id = copied.json()["id"]
    assert copied.json()["owner_id"] == DEFAULT_USER_ID
    assert copied.json()["is_template"] is False

    # User 2 logs in -> does not see User 1's form and cannot edit/delete/view analytics of it
    u2_login = test_client.post(
        "/api/auth/login",
        json={"email": "alex@formflow.app", "password": DEFAULT_DEMO_PASSWORD},
    ).json()
    u2_headers = {"Authorization": f"Bearer {u2_login['token']}"}
    assert len(test_client.get("/api/forms", headers=u2_headers).json()) == 0
    assert test_client.get(f"/api/forms/{u1_form_id}", headers=u2_headers).status_code == 403
    assert (
        test_client.patch(
            f"/api/forms/{u1_form_id}", json={"title": "Steal"}, headers=u2_headers
        ).status_code
        == 403
    )
    assert test_client.delete(f"/api/forms/{u1_form_id}", headers=u2_headers).status_code == 403
    assert (
        test_client.get(f"/api/forms/{u1_form_id}/responses", headers=u2_headers).status_code
        == 403
    )
    assert (
        test_client.get(f"/api/forms/{u1_form_id}/analytics", headers=u2_headers).status_code
        == 403
    )
