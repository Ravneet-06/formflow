from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.deps import get_current_user
from app.models import Form, Question, Response, User
from app.routers.forms import _build_form_detail
from app.schemas import FormDetailOut, FormSummaryOut

router = APIRouter(prefix="/api/templates", tags=["templates"])


@router.get("", response_model=list[FormSummaryOut])
def list_templates(db: Session = Depends(get_db)):
    templates = db.scalars(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.is_template == True)  # noqa: E712
        .order_by(Form.created_at.asc())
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
        for form in templates
    ]


@router.post("/{template_id}/use", response_model=FormDetailOut, status_code=status.HTTP_201_CREATED)
def use_template(
    template_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    template = db.scalar(
        select(Form)
        .options(selectinload(Form.questions))
        .where(Form.id == template_id, Form.is_template == True)  # noqa: E712
    )
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found.")

    new_form = Form(
        owner_id=current_user.id,
        is_template=False,
        title=template.title,
        description=template.description,
        status="draft",
    )
    for idx, q in enumerate(sorted(template.questions, key=lambda item: item.order_index)):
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
