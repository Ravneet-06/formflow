from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import assert_form_owner, get_current_user
from app.models import Form, Question, User, utcnow
from app.schemas import QuestionCreate, QuestionOut, QuestionReorderRequest, QuestionUpdate

router = APIRouter(prefix="/api/forms/{form_id}/questions", tags=["questions"])

CHOICE_TYPES = {"multiple_choice", "dropdown"}


def _get_owned_form(form_id: str, user: User, db: Session) -> Form:
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    return assert_form_owner(form, user)


@router.post("", response_model=QuestionOut, status_code=status.HTTP_201_CREATED)
def add_question(
    form_id: str,
    payload: QuestionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = _get_owned_form(form_id, current_user, db)

    options = payload.options
    if payload.type in CHOICE_TYPES and not options:
        options = ["Option 1", "Option 2"]

    next_index = len(form.questions)
    question = Question(
        form_id=form.id,
        order_index=next_index,
        type=payload.type,
        title=payload.title,
        description=payload.description,
        required=payload.required,
    )
    question.options = options if payload.type in CHOICE_TYPES else []
    question.settings = (
        payload.settings.model_dump(exclude_none=True)
        if payload.type == "number"
        else None
    )

    form.updated_at = utcnow()
    db.add(question)
    db.commit()
    db.refresh(question)
    return question


@router.put("/reorder", response_model=list[QuestionOut])
def reorder_questions(
    form_id: str,
    payload: QuestionReorderRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = _get_owned_form(form_id, current_user, db)

    existing_by_id = {q.id: q for q in form.questions}
    if len(payload.question_ids) != len(existing_by_id) or set(payload.question_ids) != set(
        existing_by_id.keys()
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reorder list must contain the exact set of question IDs for this form.",
        )

    for index, q_id in enumerate(payload.question_ids):
        existing_by_id[q_id].order_index = index
        existing_by_id[q_id].updated_at = utcnow()

    form.updated_at = utcnow()
    db.commit()

    ordered = sorted(existing_by_id.values(), key=lambda q: q.order_index)
    return ordered


@router.patch("/{question_id}", response_model=QuestionOut)
def update_question(
    form_id: str,
    question_id: str,
    payload: QuestionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = _get_owned_form(form_id, current_user, db)
    question = next((q for q in form.questions if q.id == question_id), None)
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    if payload.type is not None:
        question.type = payload.type
    if payload.title is not None:
        question.title = payload.title
    if "description" in payload.model_fields_set:
        question.description = payload.description
    if payload.required is not None:
        question.required = payload.required

    if payload.options is not None:
        question.options = payload.options if question.type in CHOICE_TYPES else []
    elif question.type in CHOICE_TYPES and not question.options:
        question.options = ["Option 1", "Option 2"]
    elif question.type not in CHOICE_TYPES:
        question.options = []

    if question.type != "number":
        question.settings = None
    elif payload.settings is not None:
        question.settings = payload.settings.model_dump(exclude_none=True)

    question.updated_at = utcnow()
    form.updated_at = utcnow()

    db.commit()
    db.refresh(question)
    return question


@router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    form_id: str,
    question_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = _get_owned_form(form_id, current_user, db)
    question = next((q for q in form.questions if q.id == question_id), None)
    if not question:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found.")

    db.delete(question)
    db.flush()

    remaining = sorted(
        [q for q in form.questions if q.id != question_id],
        key=lambda item: item.order_index,
    )
    for idx, q in enumerate(remaining):
        q.order_index = idx

    form.updated_at = utcnow()
    db.commit()
    return None
