from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, PlainSerializer, field_validator, model_validator

def _serialize_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


UTCDatetime = Annotated[datetime, PlainSerializer(_serialize_utc, return_type=str)]

QuestionType = Literal[
    "short_text",
    "long_text",
    "multiple_choice",
    "dropdown",
    "email",
    "number",
    "yes_no",
    "rating",
]

FormStatus = Literal["draft", "published"]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    name: str
    created_at: UTCDatetime


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class QuestionSettings(BaseModel):
    min: float | None = None
    max: float | None = None

    @model_validator(mode="after")
    def check_bounds(self):
        if self.min is not None and self.max is not None and self.min > self.max:
            raise ValueError("Minimum value cannot be greater than maximum value.")
        return self


class QuestionBase(BaseModel):
    type: QuestionType
    title: str = Field(..., min_length=1, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    required: bool = False
    options: list[str] = Field(default_factory=list)
    settings: QuestionSettings = Field(default_factory=QuestionSettings)

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Question title cannot be empty.")
        return v

    @field_validator("options")
    @classmethod
    def clean_options(cls, v: list[str]) -> list[str]:
        return [opt for opt in v if isinstance(opt, str)]


class QuestionCreate(QuestionBase):
    order_index: int | None = None


class QuestionUpdate(BaseModel):
    type: QuestionType | None = None
    title: str | None = Field(default=None, min_length=1, max_length=500)
    description: str | None = Field(default=None, max_length=2000)
    required: bool | None = None
    options: list[str] | None = None
    settings: QuestionSettings | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        if not v.strip():
            raise ValueError("Question title cannot be empty.")
        return v

    @field_validator("options")
    @classmethod
    def clean_options(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        return [opt for opt in v if isinstance(opt, str)]


class QuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    form_id: str
    order_index: int
    type: QuestionType
    title: str
    description: str | None = None
    required: bool
    options: list[str] = Field(default_factory=list)
    settings: QuestionSettings = Field(default_factory=QuestionSettings)
    created_at: UTCDatetime
    updated_at: UTCDatetime


class QuestionReorderRequest(BaseModel):
    question_ids: list[str] = Field(..., min_length=1)


class FormCreate(BaseModel):
    title: str = Field(default="Untitled Form", min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        cleaned = v.strip()
        return cleaned or "Untitled Form"


class FormUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    description: str | None = Field(default=None, max_length=2000)
    status: FormStatus | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Form title cannot be empty.")
        return cleaned


class FormSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str | None = None
    is_template: bool = False
    title: str
    description: str | None = None
    status: FormStatus
    question_count: int
    response_count: int
    created_at: UTCDatetime
    updated_at: UTCDatetime


class FormDetailOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str | None = None
    is_template: bool = False
    title: str
    description: str | None = None
    status: FormStatus
    questions: list[QuestionOut] = Field(default_factory=list)
    response_count: int = 0
    created_at: UTCDatetime
    updated_at: UTCDatetime


class AnswerInput(BaseModel):
    question_id: str
    value: str | int | float | bool | None = None


class ResponseCreate(BaseModel):
    answers: list[AnswerInput] = Field(default_factory=list)


class AnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    question_id: str
    question_title: str | None = None
    question_type: QuestionType | None = None
    value: str


class ResponseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    form_id: str
    submitted_at: UTCDatetime
    answers: list[AnswerOut] = Field(default_factory=list)


class OptionStat(BaseModel):
    option: str
    count: int
    percentage: float


class QuestionAnalyticsOut(BaseModel):
    question_id: str
    title: str
    type: QuestionType
    total_answers: int
    option_stats: list[OptionStat] = Field(default_factory=list)
    average: float | None = None
    min_value: float | None = None
    max_value: float | None = None
    recent_answers: list[str] = Field(default_factory=list)


class FormAnalyticsOut(BaseModel):
    form_id: str
    form_title: str
    total_responses: int
    questions: list[QuestionAnalyticsOut] = Field(default_factory=list)
