import math
import re
from collections import Counter

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import assert_form_owner, get_current_user
from app.models import Answer, Form, Question, Response, User
from app.schemas import (
    AnswerOut,
    FormAnalyticsOut,
    OptionStat,
    QuestionAnalyticsOut,
    ResponseCreate,
    ResponseOut,
)

router = APIRouter(prefix="/api/forms/{form_id}", tags=["responses"])

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _normalize_value(value: str | int | float | bool | None) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Yes" if value else "No"
    return str(value).strip()


def _validate_answer(question: Question, raw_value: str) -> tuple[str, str | None]:
    """Validate and normalize an answer against the question's rules.

    Returns (normalized_value, error_message).
    """
    if not raw_value:
        if question.required:
            return "", "This field is required."
        return "", None

    q_type = question.type
    if q_type == "email":
        if not EMAIL_REGEX.match(raw_value):
            return raw_value, "Please enter a valid email address."
        return raw_value, None

    if q_type == "number":
        try:
            num = float(raw_value)
            if not math.isfinite(num):
                return raw_value, "Please enter a valid finite number."
        except ValueError:
            return raw_value, "Please enter a valid number."
        settings = question.settings
        min_val = settings.get("min")
        max_val = settings.get("max")
        if min_val is not None and num < float(min_val):
            return raw_value, f"Value must be at least {min_val:g}."
        if max_val is not None and num > float(max_val):
            return raw_value, f"Value must be at most {max_val:g}."
        return raw_value, None

    if q_type in {"multiple_choice", "dropdown"}:
        if raw_value not in question.options:
            return raw_value, "Please select a valid option from the list."
        return raw_value, None

    if q_type == "yes_no":
        lowered = raw_value.lower()
        if lowered in {"yes", "true", "1", "y"}:
            return "Yes", None
        if lowered in {"no", "false", "0", "n"}:
            return "No", None
        return raw_value, "Please choose Yes or No."

    if q_type == "rating":
        try:
            rating = int(raw_value)
        except ValueError:
            return raw_value, "Rating must be a whole number between 1 and 5."
        if rating < 1 or rating > 5:
            return raw_value, "Rating must be between 1 and 5."
        return str(rating), None

    return raw_value, None


def _serialize_response(resp: Response, question_map: dict[str, Question]) -> ResponseOut:
    answer_items: list[AnswerOut] = []
    for ans in resp.answers:
        q = question_map.get(ans.question_id)
        answer_items.append(
            AnswerOut(
                id=ans.id,
                question_id=ans.question_id,
                question_title=q.title if q else None,
                question_type=q.type if q else None,  # type: ignore[arg-type]
                value=ans.value,
            )
        )
    # Order answers to match form question order
    order_lookup = {q_id: q.order_index for q_id, q in question_map.items()}
    answer_items.sort(key=lambda a: order_lookup.get(a.question_id, 9999))

    return ResponseOut(
        id=resp.id,
        form_id=resp.form_id,
        submitted_at=resp.submitted_at,
        answers=answer_items,
    )


@router.post("/responses", response_model=ResponseOut, status_code=status.HTTP_201_CREATED)
def submit_response(form_id: str, payload: ResponseCreate, db: Session = Depends(get_db)):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    if not form:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Form not found.")
    if form.is_template or form.status != "published":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This form is not currently accepting responses.",
        )

    submitted_map = {item.question_id: _normalize_value(item.value) for item in payload.answers}
    question_map = {q.id: q for q in form.questions}

    errors: list[dict[str, str]] = []
    validated_answers: list[tuple[str, str]] = []

    for question in sorted(form.questions, key=lambda q: q.order_index):
        raw_val = submitted_map.get(question.id, "")
        normalized_val, err = _validate_answer(question, raw_val)
        if err:
            errors.append({"question_id": question.id, "message": err})
        elif normalized_val:
            validated_answers.append((question.id, normalized_val))

    if errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"message": "Please fix the highlighted errors.", "errors": errors},
        )

    response_record = Response(form_id=form.id)
    for q_id, val in validated_answers:
        response_record.answers.append(Answer(question_id=q_id, value=val))

    db.add(response_record)
    db.commit()
    db.refresh(response_record)

    return _serialize_response(response_record, question_map)


@router.get("/responses", response_model=list[ResponseOut])
def list_responses(
    form_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    form = assert_form_owner(form, current_user)

    responses = db.scalars(
        select(Response)
        .options(selectinload(Response.answers))
        .where(Response.form_id == form_id)
        .order_by(Response.submitted_at.desc())
    ).all()

    question_map = {q.id: q for q in form.questions}
    return [_serialize_response(resp, question_map) for resp in responses]


@router.get("/responses/{response_id}", response_model=ResponseOut)
def get_response(
    form_id: str,
    response_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    form = assert_form_owner(form, current_user)

    resp = db.scalar(
        select(Response)
        .options(selectinload(Response.answers))
        .where(Response.id == response_id, Response.form_id == form_id)
    )
    if not resp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Response not found.")

    question_map = {q.id: q for q in form.questions}
    return _serialize_response(resp, question_map)


@router.get("/analytics", response_model=FormAnalyticsOut)
def get_form_analytics(
    form_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    form = assert_form_owner(form, current_user)

    responses = db.scalars(
        select(Response)
        .options(selectinload(Response.answers))
        .where(Response.form_id == form_id)
        .order_by(Response.submitted_at.desc())
    ).all()

    answers_by_question: dict[str, list[str]] = {q.id: [] for q in form.questions}
    for resp in responses:
        for ans in resp.answers:
            if ans.question_id in answers_by_question and ans.value.strip():
                answers_by_question[ans.question_id].append(ans.value.strip())

    question_stats: list[QuestionAnalyticsOut] = []
    for q in sorted(form.questions, key=lambda item: item.order_index):
        vals = answers_by_question.get(q.id, [])
        total = len(vals)

        option_stats: list[OptionStat] = []
        average: float | None = None
        min_value: float | None = None
        max_value: float | None = None
        recent_answers: list[str] = []

        if q.type in {"multiple_choice", "dropdown"}:
            counts = Counter(vals)
            for opt in q.options:
                cnt = counts.get(opt, 0)
                pct = round((cnt / total) * 100, 1) if total > 0 else 0.0
                option_stats.append(OptionStat(option=opt, count=cnt, percentage=pct))
        elif q.type == "yes_no":
            counts = Counter(vals)
            for opt in ["Yes", "No"]:
                cnt = counts.get(opt, 0)
                pct = round((cnt / total) * 100, 1) if total > 0 else 0.0
                option_stats.append(OptionStat(option=opt, count=cnt, percentage=pct))
        elif q.type == "rating":
            counts = Counter(vals)
            for star in ["1", "2", "3", "4", "5"]:
                cnt = counts.get(star, 0)
                pct = round((cnt / total) * 100, 1) if total > 0 else 0.0
                option_stats.append(OptionStat(option=f"{star} ★", count=cnt, percentage=pct))
            numeric_vals = [float(v) for v in vals if v.isdigit()]
            if numeric_vals:
                average = round(sum(numeric_vals) / len(numeric_vals), 2)
                min_value = min(numeric_vals)
                max_value = max(numeric_vals)
        elif q.type == "number":
            numeric_vals = []
            for v in vals:
                try:
                    numeric_vals.append(float(v))
                except ValueError:
                    continue
            if numeric_vals:
                average = round(sum(numeric_vals) / len(numeric_vals), 2)
                min_value = min(numeric_vals)
                max_value = max(numeric_vals)
            recent_answers = vals[:15]
        else:
            recent_answers = vals[:25]

        question_stats.append(
            QuestionAnalyticsOut(
                question_id=q.id,
                title=q.title,
                type=q.type,  # type: ignore[arg-type]
                total_answers=total,
                option_stats=option_stats,
                average=average,
                min_value=min_value,
                max_value=max_value,
                recent_answers=recent_answers,
            )
        )

    return FormAnalyticsOut(
        form_id=form.id,
        form_title=form.title,
        total_responses=len(responses),
        questions=question_stats,
    )
