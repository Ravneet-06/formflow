export type QuestionType =
  | "short_text"
  | "long_text"
  | "multiple_choice"
  | "dropdown"
  | "email"
  | "number"
  | "yes_no"
  | "rating";

export type FormStatus = "draft" | "published";

export interface WorkspaceUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export interface QuestionSettings {
  min?: number | null;
  max?: number | null;
}

export interface Question {
  id: string;
  form_id: string;
  order_index: number;
  type: QuestionType;
  title: string;
  description: string | null;
  required: boolean;
  options: string[];
  settings?: QuestionSettings;
  created_at: string;
  updated_at: string;
}

export interface FormSummary {
  id: string;
  owner_id?: string | null;
  is_template?: boolean;
  title: string;
  description: string | null;
  status: FormStatus;
  question_count: number;
  response_count: number;
  created_at: string;
  updated_at: string;
}

export interface FormDetail {
  id: string;
  owner_id?: string | null;
  is_template?: boolean;
  title: string;
  description: string | null;
  status: FormStatus;
  questions: Question[];
  response_count: number;
  created_at: string;
  updated_at: string;
}

export interface AnswerItem {
  id: string;
  question_id: string;
  question_title: string | null;
  question_type: QuestionType | null;
  value: string;
}

export interface ResponseRecord {
  id: string;
  form_id: string;
  submitted_at: string;
  answers: AnswerItem[];
}

export interface OptionStat {
  option: string;
  count: number;
  percentage: number;
}

export interface QuestionAnalytics {
  question_id: string;
  title: string;
  type: QuestionType;
  total_answers: number;
  option_stats: OptionStat[];
  average: number | null;
  min_value: number | null;
  max_value: number | null;
  recent_answers: string[];
}

export interface FormAnalytics {
  form_id: string;
  form_title: string;
  total_responses: number;
  questions: QuestionAnalytics[];
}

export interface QuestionTypeMeta {
  type: QuestionType;
  label: string;
  shortLabel: string;
  description: string;
  defaultTitle: string;
  hasOptions: boolean;
}

export const QUESTION_TYPES: QuestionTypeMeta[] = [
  {
    type: "short_text",
    label: "Short text",
    shortLabel: "Short text",
    description: "Names, titles, or brief single-line answers",
    defaultTitle: "Your short answer question",
    hasOptions: false,
  },
  {
    type: "long_text",
    label: "Long text",
    shortLabel: "Long text",
    description: "Detailed feedback, stories, or paragraphs",
    defaultTitle: "Share your thoughts in detail",
    hasOptions: false,
  },
  {
    type: "multiple_choice",
    label: "Multiple choice",
    shortLabel: "Multiple choice",
    description: "Let respondents pick one option from cards",
    defaultTitle: "Choose one of the following",
    hasOptions: true,
  },
  {
    type: "dropdown",
    label: "Dropdown",
    shortLabel: "Dropdown",
    description: "Compact list for selecting one option",
    defaultTitle: "Select an option",
    hasOptions: true,
  },
  {
    type: "email",
    label: "Email",
    shortLabel: "Email",
    description: "Collect and validate email addresses",
    defaultTitle: "What is your email address?",
    hasOptions: false,
  },
  {
    type: "number",
    label: "Number",
    shortLabel: "Number",
    description: "Numeric values like age, quantity, or budget",
    defaultTitle: "Enter a number",
    hasOptions: false,
  },
  {
    type: "yes_no",
    label: "Yes / No",
    shortLabel: "Yes / No",
    description: "Quick binary choice with Y/N shortcuts",
    defaultTitle: "Would you like to proceed?",
    hasOptions: false,
  },
  {
    type: "rating",
    label: "Rating",
    shortLabel: "Rating",
    description: "5-star satisfaction or quality rating",
    defaultTitle: "How would you rate your experience?",
    hasOptions: false,
  },
];

export function getQuestionTypeMeta(type: QuestionType): QuestionTypeMeta {
  return QUESTION_TYPES.find((item) => item.type === type) ?? QUESTION_TYPES[0];
}
