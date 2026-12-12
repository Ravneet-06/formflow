import type {
  FormAnalytics,
  FormDetail,
  FormStatus,
  FormSummary,
  Question,
  QuestionSettings,
  QuestionType,
  ResponseRecord,
  WorkspaceUser,
} from "@/types/form";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const AUTH_TOKEN_KEY = "formflow_auth_token";

export interface AuthResponse {
  token: string;
  user: WorkspaceUser;
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  } catch {
    // Ignore storage errors
  }
}

export function clearAuthToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface FieldErrorItem {
  question_id: string;
  message: string;
}

export class ApiError extends Error {
  status: number;
  fieldErrors: FieldErrorItem[];

  constructor(message: string, status: number, fieldErrors: FieldErrorItem[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    cache: "no-store",
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let fieldErrors: FieldErrorItem[] = [];

    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail: unknown }).detail;
      if (typeof detail === "string") {
        message = detail;
      } else if (detail && typeof detail === "object") {
        const obj = detail as { message?: string; errors?: FieldErrorItem[] };
        if (obj.message) message = obj.message;
        if (Array.isArray(obj.errors)) fieldErrors = obj.errors;
      }
    }
    throw new ApiError(message, res.status, fieldErrors);
  }

  return data as T;
}

export const api = {
  // Authentication
  register: (payload: { name: string; email: string; password: string }) =>
    request<AuthResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  me: () => request<WorkspaceUser>("/api/auth/me"),

  // Templates
  listTemplates: () => request<FormSummary[]>("/api/templates"),

  useTemplate: (templateId: string) =>
    request<FormDetail>(`/api/templates/${templateId}/use`, {
      method: "POST",
    }),

  // Forms
  listForms: () => request<FormSummary[]>("/api/forms"),

  createForm: (payload: { title: string; description?: string | null }) =>
    request<FormDetail>("/api/forms", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getForm: (formId: string) => request<FormDetail>(`/api/forms/${formId}`),

  updateForm: (
    formId: string,
    payload: { title?: string; description?: string | null; status?: FormStatus }
  ) =>
    request<FormDetail>(`/api/forms/${formId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteForm: (formId: string) =>
    request<void>(`/api/forms/${formId}`, { method: "DELETE" }),

  duplicateForm: (formId: string) =>
    request<FormDetail>(`/api/forms/${formId}/duplicate`, { method: "POST" }),

  // Questions
  addQuestion: (
    formId: string,
    payload: {
      type: QuestionType;
      title: string;
      description?: string | null;
      required?: boolean;
      options?: string[];
      settings?: QuestionSettings;
    }
  ) =>
    request<Question>(`/api/forms/${formId}/questions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateQuestion: (
    formId: string,
    questionId: string,
    payload: {
      type?: QuestionType;
      title?: string;
      description?: string | null;
      required?: boolean;
      options?: string[];
      settings?: QuestionSettings;
    }
  ) =>
    request<Question>(`/api/forms/${formId}/questions/${questionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteQuestion: (formId: string, questionId: string) =>
    request<void>(`/api/forms/${formId}/questions/${questionId}`, {
      method: "DELETE",
    }),

  reorderQuestions: (formId: string, questionIds: string[]) =>
    request<Question[]>(`/api/forms/${formId}/questions/reorder`, {
      method: "PUT",
      body: JSON.stringify({ question_ids: questionIds }),
    }),

  // Responses & Analytics
  submitResponse: (
    formId: string,
    answers: Array<{ question_id: string; value: string | number | boolean | null }>
  ) =>
    request<ResponseRecord>(`/api/forms/${formId}/responses`, {
      method: "POST",
      body: JSON.stringify({ answers }),
    }),

  listResponses: (formId: string) =>
    request<ResponseRecord[]>(`/api/forms/${formId}/responses`),

  getResponse: (formId: string, responseId: string) =>
    request<ResponseRecord>(`/api/forms/${formId}/responses/${responseId}`),

  getAnalytics: (formId: string) =>
    request<FormAnalytics>(`/api/forms/${formId}/analytics`),
};
