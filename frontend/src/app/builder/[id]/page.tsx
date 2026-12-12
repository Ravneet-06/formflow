"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  Cloud,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { ApiError, api, clearAuthToken, getAuthToken } from "@/lib/api";
import {
  FormDetail,
  QUESTION_TYPES,
  Question,
  QuestionSettings,
  QuestionType,
  getQuestionTypeMeta,
} from "@/types/form";
import { Modal } from "@/components/Modal";
import { QuestionInput } from "@/components/QuestionInput";
import { QuestionTypeIcon } from "@/components/QuestionTypeIcon";
import { SortableQuestionItem } from "@/components/SortableQuestionItem";
import { useToast } from "@/components/Toast";

export default function FormBuilderPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const formId = params.id;
  const { showToast } = useToast();

  const [form, setForm] = useState<FormDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);

  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [previewAnswers, setPreviewAnswers] = useState<Record<string, string>>({});
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [optionRows, setOptionRows] = useState<Array<{ uid: string; text: string }>>([]);
  const [boundsError, setBoundsError] = useState<string | null>(null);

  const questionTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const questionVersionRef = useRef<Record<string, number>>({});
  const pendingSavesRef = useRef(0);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const loadForm = useCallback(async () => {
    if (!getAuthToken()) {
      router.replace("/login");
      return;
    }
    try {
      setError(null);
      const data = await api.getForm(formId);
      setForm(data);
      if (data.questions.length > 0) {
        setSelectedQuestionId((prev) =>
          prev && data.questions.some((q) => q.id === prev) ? prev : data.questions[0].id
        );
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthToken();
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load form");
    } finally {
      setLoading(false);
    }
  }, [formId, router]);

  useEffect(() => {
    loadForm();
  }, [loadForm]);

  const selectedQuestion = useMemo(() => {
    if (!form || !selectedQuestionId) return null;
    return form.questions.find((q) => q.id === selectedQuestionId) ?? null;
  }, [form, selectedQuestionId]);

  // Sync stable optionRows ONLY when switching selected question or changing its type
  const selectedType = selectedQuestion?.type;
  useEffect(() => {
    if (!selectedQuestion) {
      setOptionRows([]);
      setBoundsError(null);
      return;
    }
    setBoundsError(null);
    if (selectedQuestion.type === "multiple_choice" || selectedQuestion.type === "dropdown") {
      setOptionRows(
        selectedQuestion.options.map((text, idx) => ({
          uid: `${selectedQuestion.id}-opt-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          text,
        }))
      );
    } else {
      setOptionRows([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedQuestion?.id, selectedType]);

  const selectedIndex = useMemo(() => {
    if (!form || !selectedQuestionId) return 0;
    const idx = form.questions.findIndex((q) => q.id === selectedQuestionId);
    return idx >= 0 ? idx : 0;
  }, [form, selectedQuestionId]);

  const persistFormMeta = useCallback(
    async (updates: { title?: string; description?: string | null }) => {
      if (!form) return;
      setSaveState("saving");
      try {
        const updated = await api.updateForm(form.id, updates);
        setForm((prev) =>
          prev
            ? {
                ...prev,
                title: updated.title,
                description: updated.description,
                updated_at: updated.updated_at,
              }
            : prev
        );
        setSaveState("saved");
      } catch (err) {
        setSaveState("error");
        showToast(err instanceof Error ? err.message : "Failed to save form details", "error");
      }
    },
    [form, showToast]
  );

  const scheduleQuestionSave = useCallback(
    (
      questionId: string,
      payload: {
        type?: QuestionType;
        title?: string;
        description?: string | null;
        required?: boolean;
        options?: string[];
        settings?: QuestionSettings;
      },
      immediate = false
    ) => {
      if (!form) return;
      const existingTimer = questionTimersRef.current[questionId];
      if (existingTimer) clearTimeout(existingTimer);

      const nextVersion = (questionVersionRef.current[questionId] ?? 0) + 1;
      questionVersionRef.current[questionId] = nextVersion;
      setSaveState("saving");

      const run = async () => {
        pendingSavesRef.current += 1;
        try {
          const updated = await api.updateQuestion(form.id, questionId, payload);
          // Only apply server response if no newer local edits have occurred
          if (questionVersionRef.current[questionId] === nextVersion) {
            setForm((prev) =>
              prev
                ? {
                    ...prev,
                    questions: prev.questions.map((q) =>
                      q.id === updated.id ? updated : q
                    ),
                  }
                : prev
            );
          }
          if (pendingSavesRef.current <= 1) {
            setSaveState("saved");
          }
        } catch (err) {
          setSaveState("error");
          showToast(err instanceof Error ? err.message : "Failed to save question", "error");
        } finally {
          pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
        }
      };

      if (immediate) {
        void run();
      } else {
        questionTimersRef.current[questionId] = setTimeout(run, 500);
      }
    },
    [form, showToast]
  );

  const updateLocalQuestion = (
    questionId: string,
    patch: Partial<Question>,
    immediateSave = false
  ) => {
    setForm((prev) =>
      prev
        ? {
            ...prev,
            questions: prev.questions.map((q) =>
              q.id === questionId ? { ...q, ...patch } : q
            ),
          }
        : prev
    );

    const payload: {
      type?: QuestionType;
      title?: string;
      description?: string | null;
      required?: boolean;
      options?: string[];
      settings?: QuestionSettings;
    } = {};
    if (patch.type !== undefined) payload.type = patch.type;
    if (patch.title !== undefined && patch.title.trim()) payload.title = patch.title;
    if ("description" in patch) payload.description = patch.description ?? null;
    if (patch.required !== undefined) payload.required = patch.required;
    if (patch.options !== undefined) {
      const nonEmpty = patch.options.filter((o) => o.trim().length > 0);
      if (nonEmpty.length > 0) {
        payload.options = nonEmpty;
      }
    }
    if (patch.settings !== undefined) payload.settings = patch.settings;

    if (Object.keys(payload).length > 0) {
      scheduleQuestionSave(questionId, payload, immediateSave);
    }
  };

  const handleAddQuestion = async (type: QuestionType) => {
    if (!form) return;
    setAddMenuOpen(false);
    const meta = getQuestionTypeMeta(type);
    setSaveState("saving");
    try {
      const created = await api.addQuestion(form.id, {
        type,
        title: meta.defaultTitle,
        description: null,
        required: false,
        options: meta.hasOptions ? ["Option 1", "Option 2"] : [],
      });
      setForm((prev) =>
        prev ? { ...prev, questions: [...prev.questions, created] } : prev
      );
      setSelectedQuestionId(created.id);
      setSaveState("saved");
      showToast(`Added ${meta.label} question`);
    } catch (err) {
      setSaveState("error");
      showToast(err instanceof Error ? err.message : "Failed to add question", "error");
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!form) return;
    setDeleteConfirmId(null);
    setSaveState("saving");
    try {
      await api.deleteQuestion(form.id, questionId);
      const remaining = form.questions
        .filter((q) => q.id !== questionId)
        .map((q, idx) => ({ ...q, order_index: idx }));
      setForm((prev) => (prev ? { ...prev, questions: remaining } : prev));
      if (selectedQuestionId === questionId) {
        setSelectedQuestionId(remaining[0]?.id ?? null);
      }
      setSaveState("saved");
      showToast("Question deleted");
    } catch (err) {
      setSaveState("error");
      showToast(err instanceof Error ? err.message : "Failed to delete question", "error");
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!form) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = form.questions.findIndex((q) => q.id === active.id);
    const newIndex = form.questions.findIndex((q) => q.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const reordered = arrayMove(form.questions, oldIndex, newIndex).map((q, idx) => ({
      ...q,
      order_index: idx,
    }));

    setForm((prev) => (prev ? { ...prev, questions: reordered } : prev));
    setSaveState("saving");

    try {
      const persisted = await api.reorderQuestions(
        form.id,
        reordered.map((q) => q.id)
      );
      setForm((prev) => (prev ? { ...prev, questions: persisted } : prev));
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      showToast(err instanceof Error ? err.message : "Failed to save order", "error");
      loadForm();
    }
  };

  const handleTogglePublish = async () => {
    if (!form) return;
    const nextStatus = form.status === "published" ? "draft" : "published";
    setSaveState("saving");
    try {
      const updated = await api.updateForm(form.id, { status: nextStatus });
      setForm((prev) => (prev ? { ...prev, status: updated.status } : prev));
      setSaveState("saved");
      showToast(
        nextStatus === "published"
          ? "Form published! Anyone with the link can now respond."
          : "Form moved back to Draft."
      );
    } catch (err) {
      setSaveState("error");
      showToast(err instanceof Error ? err.message : "Could not update status", "error");
    }
  };

  const handleCopyLink = async () => {
    if (!form) return;
    if (form.status !== "published") {
      showToast("Publish this form first to share its public link", "info");
      return;
    }
    const url = `${window.location.origin}/f/${form.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Public link copied to clipboard");
    } catch {
      showToast(url, "info");
    }
  };

  const handleTypeChange = (newType: QuestionType) => {
    if (!selectedQuestion) return;
    const meta = getQuestionTypeMeta(newType);
    const nextOptions = meta.hasOptions
      ? selectedQuestion.options.length > 0
        ? selectedQuestion.options
        : ["Option 1", "Option 2"]
      : [];

    const isDefaultTitle = QUESTION_TYPES.some(
      (qt) => qt.defaultTitle === selectedQuestion.title.trim()
    );
    const nextTitle = isDefaultTitle ? meta.defaultTitle : selectedQuestion.title;
    const nextSettings: QuestionSettings =
      newType === "number" ? selectedQuestion.settings ?? {} : {};

    updateLocalQuestion(
      selectedQuestion.id,
      {
        type: newType,
        title: nextTitle,
        options: nextOptions,
        settings: nextSettings,
      },
      true
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-zinc-500 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading form builder...
        </div>
      </div>
    );
  }

  if (error || !form) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-white border border-zinc-200 p-8 text-center">
          <h1 className="text-lg font-bold text-zinc-900">Form not found</h1>
          <p className="mt-2 text-sm text-zinc-500">{error || "This form does not exist."}</p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#191919] px-4 py-2 text-sm font-semibold text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f6f3]">
      {/* Top Builder Header */}
      <header className="sticky top-0 z-30 h-16 bg-white border-b border-zinc-200/80 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="rounded-xl p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
            title="Back to Dashboard"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="h-5 w-px bg-zinc-200 hidden sm:block" />

          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            onBlur={() => {
              const cleaned = form.title.trim() || "Untitled Form";
              if (cleaned !== form.title) setForm({ ...form, title: cleaned });
              persistFormMeta({ title: cleaned });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            className="font-semibold text-sm sm:text-base text-zinc-900 bg-transparent border border-transparent hover:border-zinc-200 focus:border-indigo-500 focus:bg-white rounded-lg px-2.5 py-1.5 min-w-0 w-44 sm:w-64 focus:outline-none transition-all"
            aria-label="Form title"
          />

          <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-400">
            {saveState === "saving" ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                Saving...
              </>
            ) : saveState === "error" ? (
              <span className="text-red-500">Save failed</span>
            ) : (
              <>
                <Cloud className="w-3.5 h-3.5 text-emerald-500" />
                Saved
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPreviewIndex(0);
              setPreviewAnswers({});
              setPreviewOpen(true);
            }}
            disabled={form.questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            <span className="hidden sm:inline">Preview</span>
          </button>

          <Link
            href={`/forms/${form.id}/responses`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors"
          >
            <BarChart3 className="w-4 h-4" />
            <span className="hidden sm:inline">Responses</span>
            <span className="rounded-full bg-zinc-100 px-1.5 py-0.5 text-[11px] font-semibold text-zinc-700">
              {form.response_count}
            </span>
          </Link>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
            title="Copy public form link"
          >
            <Link2 className="w-4 h-4" />
            <span className="hidden lg:inline">Share</span>
          </button>

          {form.status === "published" && (
            <Link
              href={`/f/${form.id}`}
              target="_blank"
              className="hidden sm:inline-flex items-center justify-center rounded-xl border border-zinc-200 bg-white p-2 text-zinc-700 hover:bg-zinc-50 transition-colors"
              title="Open public form"
              aria-label="Open public form"
            >
              <ExternalLink className="w-4 h-4" />
            </Link>
          )}

          <button
            type="button"
            onClick={handleTogglePublish}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              form.status === "published"
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "bg-[#191919] text-white hover:bg-zinc-800"
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>{form.status === "published" ? "Published" : "Publish"}</span>
          </button>
        </div>
      </header>

      {/* 3-Pane Builder Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-4rem)]">
        {/* LEFT PANEL: Question List & Add Question */}
        <aside className="lg:col-span-3 bg-white border-b lg:border-b-0 lg:border-r border-zinc-200/80 p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Questions ({form.questions.length})
            </h2>
            <div className="relative">
              <button
                type="button"
                onClick={() => setAddMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#191919] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>

              {addMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-zinc-200 shadow-2xl p-2 z-40 animate-scale-in">
                  <div className="flex items-center justify-between px-2.5 py-1.5 mb-1">
                    <span className="text-xs font-bold text-zinc-500 uppercase tracking-wider">
                      Question Type
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddMenuOpen(false)}
                      className="text-zinc-400 hover:text-zinc-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-0.5">
                    {QUESTION_TYPES.map((qt) => (
                      <button
                        key={qt.type}
                        type="button"
                        onClick={() => handleAddQuestion(qt.type)}
                        className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-zinc-100 transition-colors cursor-pointer"
                      >
                        <div className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-700 flex items-center justify-center shrink-0">
                          <QuestionTypeIcon type={qt.type} className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900">{qt.label}</p>
                          <p className="text-[11px] text-zinc-400 truncate">
                            {qt.description}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
            {form.questions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 p-6 text-center text-xs text-zinc-400">
                No questions yet. Click <strong>+ Add</strong> to create your first question.
              </div>
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={form.questions.map((q) => q.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {form.questions.map((q, idx) => (
                    <SortableQuestionItem
                      key={q.id}
                      question={q}
                      index={idx}
                      isSelected={q.id === selectedQuestionId}
                      onSelect={() => setSelectedQuestionId(q.id)}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            )}
          </div>

          {/* Form Description Field */}
          <div className="mt-4 pt-4 border-t border-zinc-100">
            <label className="block text-xs font-semibold text-zinc-500 mb-1.5">
              Form intro / subtitle
            </label>
            <textarea
              rows={2}
              value={form.description ?? ""}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              onBlur={() =>
                persistFormMeta({ description: form.description?.trim() || null })
              }
              placeholder="Optional description shown to respondents..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-xs text-zinc-800 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
            />
          </div>
        </aside>

        {/* CENTER STAGE: Live Interactive Question Editor & Preview */}
        <main className="lg:col-span-6 p-6 sm:p-10 flex items-center justify-center bg-[#f7f6f3]">
          {!selectedQuestion ? (
            <div className="text-center max-w-sm">
              <p className="text-zinc-500 text-sm mb-4">
                Add a question from the left panel to start designing your form.
              </p>
              <button
                type="button"
                onClick={() => handleAddQuestion("short_text")}
                className="inline-flex items-center gap-2 rounded-xl bg-[#191919] px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add first question
              </button>
            </div>
          ) : (
            <div className="w-full max-w-2xl rounded-3xl bg-white border border-zinc-200/80 shadow-sm p-8 sm:p-12">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 mb-4">
                <span>Question {selectedIndex + 1}</span>
                <ArrowRight className="w-3.5 h-3.5" />
                <span className="text-zinc-400 font-medium capitalize">
                  {getQuestionTypeMeta(selectedQuestion.type).label}
                </span>
              </div>

              {/* Editable Question Title */}
              <div className="flex items-start gap-1">
                <input
                  type="text"
                  value={selectedQuestion.title}
                  onChange={(e) =>
                    updateLocalQuestion(selectedQuestion.id, { title: e.target.value })
                  }
                  placeholder="Type your question here..."
                  className="w-full text-2xl sm:text-3xl font-bold text-zinc-900 bg-transparent border-b border-transparent hover:border-zinc-200 focus:border-indigo-500 pb-1 focus:outline-none transition-colors"
                />
                {selectedQuestion.required && (
                  <span className="text-rose-500 text-2xl font-bold leading-none">*</span>
                )}
              </div>

              {/* Editable Help Text / Description */}
              <input
                type="text"
                value={selectedQuestion.description ?? ""}
                onChange={(e) =>
                  updateLocalQuestion(selectedQuestion.id, {
                    description: e.target.value,
                  })
                }
                placeholder="Description or help text (optional)"
                className="mt-2 w-full text-sm sm:text-base text-zinc-500 bg-transparent border-b border-transparent hover:border-zinc-200 focus:border-indigo-500 pb-1 focus:outline-none transition-colors"
              />

              {/* Live Preview of the Input */}
              <div className="mt-8">
                <QuestionInput
                  question={selectedQuestion}
                  value={previewAnswers[selectedQuestion.id] ?? ""}
                  onChange={(val) =>
                    setPreviewAnswers((prev) => ({
                      ...prev,
                      [selectedQuestion.id]: val,
                    }))
                  }
                />
              </div>

              <div className="mt-8 pt-5 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-400">
                <span>Live interactive preview</span>
                <span>Drag questions on the left to reorder</span>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT PANEL: Question Settings */}
        <aside className="lg:col-span-3 bg-white border-t lg:border-t-0 lg:border-l border-zinc-200/80 p-5 flex flex-col justify-between">
          {selectedQuestion ? (
            <div className="space-y-6">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">
                  Question Settings
                </h3>

                {/* Question Type */}
                <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Type
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {QUESTION_TYPES.map((qt) => {
                    const active = selectedQuestion.type === qt.type;
                    return (
                      <button
                        key={qt.type}
                        type="button"
                        onClick={() => handleTypeChange(qt.type)}
                        className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium border transition-all cursor-pointer ${
                          active
                            ? "bg-[#191919] text-white border-[#191919]"
                            : "bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50"
                        }`}
                      >
                        <QuestionTypeIcon type={qt.type} className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{qt.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Required Toggle */}
              <div className="flex items-center justify-between py-3 border-y border-zinc-100">
                <div>
                  <p className="text-sm font-semibold text-zinc-900">Required</p>
                  <p className="text-xs text-zinc-400">
                    Respondents must answer this
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedQuestion.required}
                  onClick={() =>
                    updateLocalQuestion(
                      selectedQuestion.id,
                      { required: !selectedQuestion.required },
                      true
                    )
                  }
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    selectedQuestion.required ? "bg-[#191919]" : "bg-zinc-200"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      selectedQuestion.required ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {/* Number Min/Max Bounds */}
              {selectedQuestion.type === "number" && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-2">
                    Numeric Bounds <span className="text-zinc-400 font-normal">(optional)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="block text-[11px] text-zinc-500 mb-1">Minimum</span>
                      <input
                        type="number"
                        step="any"
                        placeholder="No min"
                        value={selectedQuestion.settings?.min ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const minVal = raw === "" ? null : Number(raw);
                          const maxVal = selectedQuestion.settings?.max ?? null;
                          if (minVal !== null && maxVal !== null && minVal > maxVal) {
                            setBoundsError("Min cannot exceed Max");
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    questions: prev.questions.map((q) =>
                                      q.id === selectedQuestion.id
                                        ? { ...q, settings: { min: minVal, max: maxVal } }
                                        : q
                                    ),
                                  }
                                : prev
                            );
                            return;
                          }
                          setBoundsError(null);
                          updateLocalQuestion(selectedQuestion.id, {
                            settings: { min: minVal, max: maxVal },
                          });
                        }}
                        className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-900 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <span className="block text-[11px] text-zinc-500 mb-1">Maximum</span>
                      <input
                        type="number"
                        step="any"
                        placeholder="No max"
                        value={selectedQuestion.settings?.max ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const maxVal = raw === "" ? null : Number(raw);
                          const minVal = selectedQuestion.settings?.min ?? null;
                          if (minVal !== null && maxVal !== null && minVal > maxVal) {
                            setBoundsError("Max must be >= Min");
                            setForm((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    questions: prev.questions.map((q) =>
                                      q.id === selectedQuestion.id
                                        ? { ...q, settings: { min: minVal, max: maxVal } }
                                        : q
                                    ),
                                  }
                                : prev
                            );
                            return;
                          }
                          setBoundsError(null);
                          updateLocalQuestion(selectedQuestion.id, {
                            settings: { min: minVal, max: maxVal },
                          });
                        }}
                        className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-sm text-zinc-900 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                  {boundsError && (
                    <p className="mt-1.5 text-xs text-red-600">{boundsError}</p>
                  )}
                </div>
              )}

              {/* Choice Options Editor */}
              {(selectedQuestion.type === "multiple_choice" ||
                selectedQuestion.type === "dropdown") && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-zinc-700">
                      Choices
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const newRow = {
                          uid: `${selectedQuestion.id}-opt-${Date.now()}-${Math.random()
                            .toString(36)
                            .slice(2, 6)}`,
                          text: `Option ${optionRows.length + 1}`,
                        };
                        const nextRows = [...optionRows, newRow];
                        setOptionRows(nextRows);
                        updateLocalQuestion(
                          selectedQuestion.id,
                          { options: nextRows.map((r) => r.text) },
                          true
                        );
                      }}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                    >
                      + Add choice
                    </button>
                  </div>

                  <div className="space-y-2">
                    {optionRows.map((row) => (
                      <div key={row.uid} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={row.text}
                          placeholder="Enter choice..."
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextRows = optionRows.map((r) =>
                              r.uid === row.uid ? { ...r, text: val } : r
                            );
                            setOptionRows(nextRows);
                            updateLocalQuestion(selectedQuestion.id, {
                              options: nextRows.map((r) => r.text),
                            });
                          }}
                          onBlur={() => {
                            const trimmedRows = optionRows.map((r) =>
                              r.uid === row.uid ? { ...r, text: r.text.trim() } : r
                            );
                            setOptionRows(trimmedRows);
                            const nonEmpty = trimmedRows
                              .map((r) => r.text)
                              .filter((t) => t.length > 0);
                            if (nonEmpty.length > 0) {
                              updateLocalQuestion(
                                selectedQuestion.id,
                                { options: nonEmpty },
                                true
                              );
                            }
                          }}
                          className="flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-900 focus:outline-none focus:border-indigo-500"
                        />
                        {optionRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextRows = optionRows.filter((r) => r.uid !== row.uid);
                              setOptionRows(nextRows);
                              updateLocalQuestion(
                                selectedQuestion.id,
                                { options: nextRows.map((r) => r.text) },
                                true
                              );
                            }}
                            className="rounded-lg p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            aria-label="Remove choice"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-zinc-400">Select a question to edit its settings.</div>
          )}

          {selectedQuestion && (
            <div className="pt-6 mt-6 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(selectedQuestion.id)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50/60 px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-100/70 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete question
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Delete Question Confirmation Modal */}
      <Modal
        open={Boolean(deleteConfirmId)}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete question?"
        description="This will remove the question and any answers associated with it."
      >
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDeleteConfirmId(null)}
            className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => deleteConfirmId && handleDeleteQuestion(deleteConfirmId)}
            className="rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
          >
            Delete
          </button>
        </div>
      </Modal>

      {/* Full Interactive Live Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Preview: ${form.title}`}
        description="Interactive preview (submissions are not saved in preview mode)"
        maxWidthClass="max-w-2xl"
      >
        {form.questions.length > 0 && (
          <div className="space-y-6">
            {/* Progress */}
            <div className="h-1.5 w-full rounded-full bg-zinc-100 overflow-hidden">
              <div
                className="h-full bg-[#191919] transition-all duration-300"
                style={{
                  width: `${Math.round(((previewIndex + 1) / form.questions.length) * 100)}%`,
                }}
              />
            </div>

            {(() => {
              const q = form.questions[previewIndex];
              if (!q) return null;
              return (
                <div className="py-2">
                  <p className="text-xs font-semibold text-indigo-600 mb-2">
                    Question {previewIndex + 1} of {form.questions.length}
                  </p>
                  <h3 className="text-xl font-bold text-zinc-900">
                    {q.title}
                    {q.required && <span className="text-rose-500 ml-1">*</span>}
                  </h3>
                  {q.description && (
                    <p className="mt-1 text-sm text-zinc-500">{q.description}</p>
                  )}
                  <div className="mt-6">
                    <QuestionInput
                      question={q}
                      value={previewAnswers[q.id] ?? ""}
                      onChange={(val) =>
                        setPreviewAnswers((prev) => ({ ...prev, [q.id]: val }))
                      }
                      onAdvance={() => {
                        if (previewIndex < form.questions.length - 1) {
                          setPreviewIndex((i) => i + 1);
                        }
                      }}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-between pt-4 border-t border-zinc-100">
              <button
                type="button"
                disabled={previewIndex === 0}
                onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              {previewIndex < form.questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setPreviewIndex((i) => i + 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#191919] px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 cursor-pointer"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewOpen(false);
                    showToast("Preview completed!", "info");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Finish preview
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
