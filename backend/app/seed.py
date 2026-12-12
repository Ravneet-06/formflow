from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Answer, Form, Question, Response


def seed_database(db: Session) -> None:
    """Idempotently seed sample template forms and responses if no templates exist."""
    existing_templates = (
        db.scalar(select(func.count(Form.id)).where(Form.is_template == True)) or 0  # noqa: E712
    )
    if existing_templates > 0:
        return

    now = datetime.now(timezone.utc)

    # 1. Customer Product Feedback Template
    feedback_form = Form(
        owner_id=None,
        is_template=True,
        title="Customer Product Feedback",
        description="Help us build a better product. This takes less than 2 minutes.",
        status="published",
        created_at=now - timedelta(days=5),
        updated_at=now - timedelta(days=1),
    )

    fb_q1 = Question(
        order_index=0,
        type="short_text",
        title="What's your name?",
        description="First name or full name is fine.",
        required=True,
    )
    fb_q2 = Question(
        order_index=1,
        type="email",
        title="Where can we reach you?",
        description="We'll only use this to follow up on your feedback.",
        required=True,
    )
    fb_q3 = Question(
        order_index=2,
        type="rating",
        title="How would you rate your overall experience?",
        description="1 = Needs work, 5 = Love it!",
        required=True,
    )
    fb_q4 = Question(
        order_index=3,
        type="multiple_choice",
        title="Which feature do you use the most?",
        description="Pick the one you rely on daily.",
        required=True,
    )
    fb_q4.options = ["Form Builder", "Analytics & Reports", "Public Sharing", "Templates"]

    fb_q5 = Question(
        order_index=4,
        type="yes_no",
        title="Would you recommend us to a colleague?",
        required=True,
    )
    fb_q6 = Question(
        order_index=5,
        type="long_text",
        title="Any suggestions to make the experience even better?",
        description="Share any ideas, pain points, or feature requests.",
        required=False,
    )

    feedback_form.questions.extend([fb_q1, fb_q2, fb_q3, fb_q4, fb_q5, fb_q6])
    db.add(feedback_form)
    db.flush()

    fb_samples = [
        (
            now - timedelta(days=3, hours=4),
            {
                fb_q1.id: "Aarav Patel",
                fb_q2.id: "aarav@acme.io",
                fb_q3.id: "5",
                fb_q4.id: "Form Builder",
                fb_q5.id: "Yes",
                fb_q6.id: "Love the keyboard shortcuts and clean layout. Dark mode would be a nice bonus!",
            },
        ),
        (
            now - timedelta(days=2, hours=9),
            {
                fb_q1.id: "Maya Lin",
                fb_q2.id: "maya.lin@studio.co",
                fb_q3.id: "4",
                fb_q4.id: "Analytics & Reports",
                fb_q5.id: "Yes",
                fb_q6.id: "CSV export for responses would save me time every week.",
            },
        ),
        (
            now - timedelta(days=1, hours=6),
            {
                fb_q1.id: "Liam O'Connor",
                fb_q2.id: "liam@northstar.dev",
                fb_q3.id: "5",
                fb_q4.id: "Form Builder",
                fb_q5.id: "Yes",
                fb_q6.id: "Drag-and-drop reordering feels super smooth.",
            },
        ),
        (
            now - timedelta(hours=14),
            {
                fb_q1.id: "Sofia Rodriguez",
                fb_q2.id: "sofia@brightlabs.com",
                fb_q3.id: "3",
                fb_q4.id: "Public Sharing",
                fb_q5.id: "No",
                fb_q6.id: "Would love custom redirect URLs after submission.",
            },
        ),
    ]

    for submitted_at, answers_dict in fb_samples:
        resp = Response(form_id=feedback_form.id, submitted_at=submitted_at)
        for q_id, val in answers_dict.items():
            resp.answers.append(Answer(question_id=q_id, value=val))
        db.add(resp)

    # 2. Tech Conference Registration Template
    conf_form = Form(
        owner_id=None,
        is_template=True,
        title="Tech Conference 2026 Registration",
        description="Reserve your seat for our annual engineering summit.",
        status="published",
        created_at=now - timedelta(days=4),
        updated_at=now - timedelta(hours=8),
    )

    cf_q1 = Question(
        order_index=0,
        type="short_text",
        title="Full Name",
        description="This will appear on your conference badge.",
        required=True,
    )
    cf_q2 = Question(
        order_index=1,
        type="email",
        title="Work Email",
        description="We'll send your QR ticket to this address.",
        required=True,
    )
    cf_q3 = Question(
        order_index=2,
        type="dropdown",
        title="Which track are you most excited about?",
        description="Helps us size the workshop rooms appropriately.",
        required=True,
    )
    cf_q3.options = [
        "AI & Machine Learning",
        "Full-Stack Web",
        "Cloud & DevOps",
        "Product Design",
    ]
    cf_q4 = Question(
        order_index=3,
        type="number",
        title="Years of professional experience",
        description="Enter 0 if you are a student or recent graduate.",
        required=True,
    )
    cf_q4.settings = {"min": 0}
    cf_q5 = Question(
        order_index=4,
        type="multiple_choice",
        title="Select your T-shirt size",
        required=True,
    )
    cf_q5.options = ["Small", "Medium", "Large", "XL"]
    cf_q6 = Question(
        order_index=5,
        type="yes_no",
        title="Will you join the evening networking dinner?",
        required=False,
    )

    conf_form.questions.extend([cf_q1, cf_q2, cf_q3, cf_q4, cf_q5, cf_q6])
    db.add(conf_form)
    db.flush()

    cf_samples = [
        (
            now - timedelta(days=2, hours=2),
            {
                cf_q1.id: "Elena Rostova",
                cf_q2.id: "elena@cloudscale.io",
                cf_q3.id: "Cloud & DevOps",
                cf_q4.id: "6",
                cf_q5.id: "Medium",
                cf_q6.id: "Yes",
            },
        ),
        (
            now - timedelta(days=1, hours=11),
            {
                cf_q1.id: "Marcus Vance",
                cf_q2.id: "marcus@nextjs.org",
                cf_q3.id: "Full-Stack Web",
                cf_q4.id: "4",
                cf_q5.id: "Large",
                cf_q6.id: "Yes",
            },
        ),
        (
            now - timedelta(hours=5),
            {
                cf_q1.id: "Priya Nair",
                cf_q2.id: "priya@deepmind.example",
                cf_q3.id: "AI & Machine Learning",
                cf_q4.id: "8",
                cf_q5.id: "Small",
                cf_q6.id: "No",
            },
        ),
    ]

    for submitted_at, answers_dict in cf_samples:
        resp = Response(form_id=conf_form.id, submitted_at=submitted_at)
        for q_id, val in answers_dict.items():
            resp.answers.append(Answer(question_id=q_id, value=val))
        db.add(resp)

    db.commit()
