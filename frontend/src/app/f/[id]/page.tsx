"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  CornerDownLeft,
  Loader2,
  Lock,
} from "lucide-react";
import { ApiError, api } from "@/lib/api";
import type { FormDetail, Question } from "@/types/form";
import { QuestionInput } from "@/components/QuestionInput";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface StoredDraft {
  sessionId: string;
  currentIndex: number;
  answers: Record<string, string>;
  savedAt: number;
}

function getDraftKey(formId: string): string {
  return `formflow_draft_${formId}`;
}

function generateSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function validateQuestionClient(question: Question, rawValue: string): string | null {
  const val = rawValue.trim();
  if (!val) {
    return question.required ? "This field is required." : null;
  }
  if (question.type === "email" && !EMAIL_REGEX.test(val)) {
    return "Please enter a valid email address.";
  }
  if (question.type === "number") {
    const num = Number(val);
    if (Number.isNaN(num) || !Number.isFinite(num)) {
      return "Please enter a valid number.";
    }
    const minVal = question.settings?.min;
    const maxVal = question.settings?.max;
    if (minVal !== null && minVal !== undefined && num < minVal) {
      return `Value must be at least ${minVal}.`;
    }
    if (maxVal !== null && maxVal !== undefined && num > maxVal) {
      return `Value must be at most ${maxVal}.`;
    }
  }
  if (
    (question.type === "multiple_choice" || question.type === "dropdown") &&
    !question.options.includes(val)
  ) {
    return "Please select a valid option.";
  }
  return null;
}

export default function PublicFormPage() {
  const params = useParams<{ id: string }>();
  const formId = params.id;

  const [form, setForm] = useState<FormDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sessionId, setSessionId] = useState<string>("");
  const [draftRestored, setDraftRestored] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const fetchForm = async () => {
      try {
        const data = await api.getForm(formId);
        setForm(data);

        // Restore unfinished respondent draft if present and valid
        let restoredSession = generateSessionId();
        try {
          const raw = window.localStorage.getItem(getDraftKey(formId));
          if (raw) {
            const parsed = JSON.parse(raw) as Partial<StoredDraft>;
            const isFresh =
              typeof parsed.savedAt === "number" &&
              Date.now() - parsed.savedAt < DRAFT_TTL_MS;
            if (isFresh && parsed.answers && typeof parsed.answers === "object") {
              const validIds = new Set(data.questions.map((q) => q.id));
              const cleanedAnswers: Record<string, string> = {};
              for (const [k, v] of Object.entries(parsed.answers)) {
                if (validIds.has(k) && typeof v === "string") {
                  cleanedAnswers[k] = v;
                }
              }
              setAnswers(cleanedAnswers);
              if (
                typeof parsed.currentIndex === "number" &&
                data.questions.length > 0
              ) {
                const clamped = Math.max(
                  0,
                  Math.min(data.questions.length - 1, Math.floor(parsed.currentIndex))
                );
                setCurrentIndex(clamped);
              }
              if (typeof parsed.sessionId === "string" && parsed.sessionId) {
                restoredSession = parsed.sessionId;
              }
            } else {
              window.localStorage.removeItem(getDraftKey(formId));
            }
          }
        } catch {
          window.localStorage.removeItem(getDraftKey(formId));
        }
        setSessionId(restoredSession);
        setDraftRestored(true);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Form not found");
      } finally {
        setLoading(false);
      }
    };
    fetchForm();
  }, [formId]);

  // Persist unfinished respondent answers & current question index to localStorage
  useEffect(() => {
    if (!draftRestored || !form || form.is_template || form.status !== "published" || submitted) {
      return;
    }
    try {
      const payload: StoredDraft = {
        sessionId: sessionId || generateSessionId(),
        currentIndex,
        answers,
        savedAt: Date.now(),
      };
      window.localStorage.setItem(getDraftKey(formId), JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [draftRestored, form, formId, sessionId, currentIndex, answers, submitted]);

  const questions = form?.questions ?? [];
  const currentQuestion = questions[currentIndex] ?? null;
  const isLast = currentIndex === questions.length - 1;

  const submitForm = useCallback(async () => {
    if (!form || submitting || submitted) return;
    setSubmitting(true);
    setFieldError(null);
    try {
      const payload = form.questions.map((q) => ({
        question_id: q.id,
        value: answers[q.id] ?? "",
      }));
      await api.submitResponse(form.id, payload);
      try {
        window.localStorage.removeItem(getDraftKey(form.id));
      } catch {
        // Ignore storage error
      }
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.length > 0) {
        const firstErr = err.fieldErrors[0];
        const targetIdx = form.questions.findIndex((q) => q.id === firstErr.question_id);
        if (targetIdx >= 0) {
          setDirection("backward");
          setCurrentIndex(targetIdx);
        }
        setFieldError(firstErr.message);
      } else {
        setFieldError(err instanceof Error ? err.message : "Submission failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }, [form, answers, submitting, submitted]);

  const handleNext = useCallback(() => {
    if (!currentQuestion || submitting) return;
    const val = answers[currentQuestion.id] ?? "";
    const err = validateQuestionClient(currentQuestion, val);
    if (err) {
      setFieldError(err);
      return;
    }
    setFieldError(null);

    if (isLast) {
      void submitForm();
    } else {
      setDirection("forward");
      setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
    }
  }, [currentQuestion, submitting, answers, isLast, questions.length, submitForm]);

  const handlePrev = useCallback(() => {
    if (currentIndex === 0 || submitting) return;
    setFieldError(null);
    setDirection("backward");
    setCurrentIndex((i) => Math.max(0, i - 1));
  }, [currentIndex, submitting]);

  // Keyboard navigation
  useEffect(() => {
    if (!form || form.status !== "published" || submitted || !currentQuestion) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isTextArea = tag === "textarea";
      const isInput = tag === "input";
      const isSelect = tag === "select";
      const isButtonOrLink = tag === "button" || tag === "a";

      if (e.key === "Enter") {
        // Let focused buttons/links (e.g. Previous) handle Enter natively
        if (isButtonOrLink) return;
        if (isTextArea && e.shiftKey) return; // allow newline
        // Prevent Enter from accidentally submitting while editing an input/textarea on the final question
        if (isLast && (isInput || isTextArea) && !(e.ctrlKey || e.metaKey)) {
          return;
        }
        if (isTextArea && !e.shiftKey) {
          e.preventDefault();
          handleNext();
          return;
        }
        if (!isSelect) {
          e.preventDefault();
          handleNext();
          return;
        }
      }

      if (!isTextArea && !isInput && !isSelect) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          handleNext();
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          handlePrev();
          return;
        }
      }

      // Quick shortcuts for Yes/No, Rating, and Multiple Choice
      if (!isTextArea && !isInput && !isSelect && !e.metaKey && !e.ctrlKey) {
        if (currentQuestion.type === "yes_no") {
          const k = e.key.toLowerCase();
          if (k === "y") {
            setAnswers((prev) => ({ ...prev, [currentQuestion.id]: "Yes" }));
            setFieldError(null);
          } else if (k === "n") {
            setAnswers((prev) => ({ ...prev, [currentQuestion.id]: "No" }));
            setFieldError(null);
          }
        } else if (currentQuestion.type === "rating") {
          if (["1", "2", "3", "4", "5"].includes(e.key)) {
            setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.key }));
            setFieldError(null);
          }
        } else if (currentQuestion.type === "multiple_choice") {
          const idx = e.key.toUpperCase().charCodeAt(0) - 65;
          if (idx >= 0 && idx < currentQuestion.options.length) {
            setAnswers((prev) => ({
              ...prev,
              [currentQuestion.id]: currentQuestion.options[idx],
            }));
            setFieldError(null);
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [form, submitted, currentQuestion, isLast, handleNext, handlePrev]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-zinc-500" />
      </div>
    );
  }

  if (loadError || !form) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-white border border-zinc-200 p-10 text-center shadow-sm">
          <h1 className="text-xl font-bold text-zinc-900">Form unavailable</h1>
          <p className="mt-2 text-sm text-zinc-500">
            {loadError || "This form could not be found."}
          </p>
        </div>
      </div>
    );
  }

  if (form.is_template || form.status !== "published") {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-white border border-zinc-200 p-10 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-600 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-zinc-900">{form.title}</h1>
          <p className="mt-2 text-sm text-zinc-500">
            {form.is_template
              ? "This is a read-only template. Copy it to your workspace to collect responses."
              : "This form is currently in draft mode and not accepting responses yet."}
          </p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex flex-col items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-3xl bg-white border border-zinc-200/80 shadow-sm p-10 sm:p-12 text-center animate-scale-in">
          <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900">
            Thank you!
          </h1>
          <p className="mt-3 text-base text-zinc-500">
            Your response to <strong className="text-zinc-800">{form.title}</strong> has been recorded.
          </p>
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              setCurrentIndex(0);
              setFieldError(null);
              setSubmitted(false);
            }}
            className="mt-8 inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            Submit another response
          </button>
        </div>
      </div>
    );
  }

  const progressPct =
    questions.length > 0 ? Math.round(((currentIndex + 1) / questions.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-[#f7f6f3] flex flex-col justify-between">
      {/* Top Progress Bar */}
      <div className="fixed top-0 left-0 right-0 z-30">
        <div className="h-1.5 w-full bg-zinc-200/70">
          <div
            className="h-full bg-[#191919] transition-all duration-300 ease-out"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between text-xs font-medium text-zinc-500">
          <span className="truncate max-w-[60%] font-semibold text-zinc-700">
            {form.title}
          </span>
          <span>
            {currentIndex + 1} of {questions.length}
          </span>
        </div>
      </div>

      {/* Main Centered Question Stage */}
      <main className="flex-1 flex items-center justify-center px-6 py-24">
        {currentQuestion && (
          <div
            key={currentQuestion.id}
            className={`w-full max-w-2xl ${
              direction === "forward" ? "animate-slide-up" : "animate-slide-down"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-bold text-indigo-600 mb-3">
              <span>{currentIndex + 1}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold text-zinc-900 leading-tight">
              {currentQuestion.title}
              {currentQuestion.required && (
                <span className="text-rose-500 ml-1" title="Required">
                  *
                </span>
              )}
            </h1>

            {currentQuestion.description && (
              <p className="mt-3 text-base sm:text-lg text-zinc-500">
                {currentQuestion.description}
              </p>
            )}

            <div className="mt-8">
              <QuestionInput
                question={currentQuestion}
                value={answers[currentQuestion.id] ?? ""}
                autoFocus
                onChange={(val) => {
                  setAnswers((prev) => ({ ...prev, [currentQuestion.id]: val }));
                  if (fieldError) setFieldError(null);
                }}
                onAdvance={() => {
                  if (!isLast) {
                    setFieldError(null);
                    setDirection("forward");
                    setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
                  }
                }}
              />
            </div>

            {fieldError && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-sm font-medium text-red-700 animate-fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{fieldError}</span>
              </div>
            )}

            {/* Action Bar */}
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {currentIndex > 0 && (
                <button
                  type="button"
                  onClick={handlePrev}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4 -rotate-90" />
                  <span>Previous</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#191919] px-6 py-3 text-base font-semibold text-white shadow-sm hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Submitting...
                  </>
                ) : isLast ? (
                  <>
                    <span>Submit</span>
                    <Check className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>OK</span>
                    <Check className="w-4 h-4" />
                  </>
                )}
              </button>

              {!isLast ? (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-zinc-400">
                  press <strong className="text-zinc-600">Enter</strong>
                  <CornerDownLeft className="w-3.5 h-3.5" />
                </span>
              ) : (
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-zinc-400">
                  or <strong className="text-zinc-600">Ctrl + Enter</strong> to submit
                </span>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Floating Navigation Controls */}
      <footer className="fixed bottom-5 right-5 z-30 flex items-center gap-1 bg-white border border-zinc-200/90 rounded-xl p-1 shadow-md">
        <button
          type="button"
          onClick={handlePrev}
          disabled={currentIndex === 0 || submitting}
          className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 transition-colors cursor-pointer"
          aria-label="Previous question"
          title="Previous question (Arrow Up)"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-zinc-200" />
        <button
          type="button"
          onClick={handleNext}
          disabled={submitting}
          className="p-2 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 transition-colors cursor-pointer"
          aria-label="Next question"
          title="Next question (Arrow Down)"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}
