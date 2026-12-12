from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import assert_form_owner, get_current_user, get_optional_current_user
from app.models import Form, Question, Response, User, utcnow
from app.schemas import FormCreate, FormDetailOut, FormSummaryOut, FormUpdate

router = APIRouter(prefix="/api/forms", tags=["forms"])


def _build_form_detail(form: Form, response_count: int) -> FormDetailOut:
    return FormDetailOut(
        id=form.id,
        owner_id=form.owner_id,
        is_template=form.is_template,
        title=form.title,
        description=form.description,
        status=form.status,  # type: ignore[arg-type]
        questions=form.questions,  # type: ignore[arg-type]
        response_count=response_count,
        created_at=form.created_at,
        updated_at=form.updated_at,
    )


@router.get("", response_model=list[FormSummaryOut])
def list_forms(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    forms = db.scalars(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.owner_id == current_user.id, Form.is_template == False)  # noqa: E712
        .order_by(Form.updated_at.desc())
    ).all()

    response_counts = dict(
        db.execute(
            select(Response.form_id, func.count(Response.id)).group_by(Response.form_id)
        ).all()
    )

    return [
        FormSummaryOut(
            id=form.id,
            owner_id=form.owner_id,
            is_template=form.is_template,
            title=form.title,
            description=form.description,
            status=form.status,  # type: ignore[arg-type]
            question_count=len(form.questions),
            response_count=response_counts.get(form.id, 0),
            created_at=form.created_at,
            updated_at=form.updated_at,
        )
        for form in forms
    ]


@router.post("", response_model=FormDetailOut, status_code=status.HTTP_201_CREATED)
def create_form(
    payload: FormCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = Form(
        owner_id=current_user.id,
        is_template=False,
        title=payload.title,
        description=payload.description,
        status="draft",
    )
    starter_question = Question(
        order_index=0,
        type="short_text",
        title="What is your name?",
        description="We'd love to know who we're talking to.",
        required=True,
    )
    form.questions.append(starter_question)

    db.add(form)
    db.commit()
    db.refresh(form)
    return _build_form_detail(form, response_count=0)


@router.get("/{form_id}", response_model=FormDetailOut)
def get_form(
    form_id: str,
    current_user: User | None = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    if not form:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Form not found.")

    if not form.is_template and form.status != "published":
        if not current_user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Authentication required to view this draft form.",
            )
        if form.owner_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to view this draft form.",
            )

    response_count = (
        db.scalar(select(func.count(Response.id)).where(Response.form_id == form.id)) or 0
    )
    return _build_form_detail(form, response_count=response_count)


@router.patch("/{form_id}", response_model=FormDetailOut)
def update_form(
    form_id: str,
    payload: FormUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    form = assert_form_owner(form, current_user)

    if payload.status == "published" and len(form.questions) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add at least one question before publishing this form.",
        )

    if payload.title is not None:
        form.title = payload.title
    if "description" in payload.model_fields_set:
        form.description = payload.description
    if payload.status is not None:
        form.status = payload.status
    form.updated_at = utcnow()

    db.commit()
    db.refresh(form)

    response_count = (
        db.scalar(select(func.count(Response.id)).where(Response.form_id == form.id)) or 0
    )
    return _build_form_detail(form, response_count=response_count)


@router.delete("/{form_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_form(
    form_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    form = assert_form_owner(db.get(Form, form_id), current_user)

    db.delete(form)
    db.commit()
    return None


@router.post("/{form_id}/duplicate", response_model=FormDetailOut, status_code=status.HTTP_201_CREATED)
def duplicate_form(
    form_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    source_form = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == form_id)
    )
    source_form = assert_form_owner(source_form, current_user)

    new_form = Form(
        owner_id=current_user.id,
        is_template=False,
        title=f"{source_form.title} (Copy)",
        description=source_form.description,
        status="draft",
    )
    for idx, q in enumerate(sorted(source_form.questions, key=lambda item: item.order_index)):
        new_form.questions.append(
            Question(
                order_index=idx,
                type=q.type,
                title=q.title,
                description=q.description,
                required=q.required,
                options_json=q.options_json,
                settings_json=q.settings_json,
            )
        )

    db.add(new_form)
    db.commit()
    db.refresh(new_form)
    return _build_form_detail(new_form, response_count=0)
