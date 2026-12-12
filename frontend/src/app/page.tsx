"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  FolderKanban,
  LayoutTemplate,
  Link2,
  Loader2,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserCircle2,
} from "lucide-react";
import { ApiError, api, clearAuthToken, getAuthToken } from "@/lib/api";
import { formatRelativeDate } from "@/lib/date";
import type { FormDetail, FormSummary, WorkspaceUser } from "@/types/form";
import { Modal } from "@/components/Modal";
import { QuestionTypeIcon } from "@/components/QuestionTypeIcon";
import { useToast } from "@/components/Toast";

export default function DashboardPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [forms, setForms] = useState<FormSummary[]>([]);
  const [templates, setTemplates] = useState<FormSummary[]>([]);
  const [currentUser, setCurrentUser] = useState<WorkspaceUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeSection, setActiveSection] = useState<"my-forms" | "templates">("my-forms");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Template preview & use
  const [previewTemplate, setPreviewTemplate] = useState<FormDetail | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [usingTemplateId, setUsingTemplateId] = useState<string | null>(null);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);

  // Rename modal
  const [renameTarget, setRenameTarget] = useState<FormSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [renaming, setRenaming] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<FormSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadWorkspace = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    try {
      setError(null);
      const [meData, formsData, templatesData] = await Promise.all([
        api.me(),
        api.listForms(),
        api.listTemplates(),
      ]);
      setCurrentUser(meData);
      setForms(formsData);
      setTemplates(templatesData);
      setAuthChecking(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthToken();
        router.replace("/login");
        return;
      }
      setAuthChecking(false);
      setError(err instanceof Error ? err.message : "Failed to load forms");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore network errors on logout
    } finally {
      clearAuthToken();
      showToast("Logged out", "info");
      router.replace("/login");
    }
  };

  const handlePreviewTemplate = async (templateId: string) => {
    setLoadingPreview(true);
    try {
      const detail = await api.getForm(templateId);
      setPreviewTemplate(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load template", "error");
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleUseTemplate = async (templateId: string) => {
    setUsingTemplateId(templateId);
    try {
      const created = await api.useTemplate(templateId);
      setPreviewTemplate(null);
      showToast(`Created "${created.title}" in My Forms`);
      router.push(`/builder/${created.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not copy template", "error");
    } finally {
      setUsingTemplateId(null);
    }
  };

  useEffect(() => {
    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, []);

  const filteredForms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return forms.filter((f) => {
      if (statusFilter !== "all" && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        (f.description && f.description.toLowerCase().includes(q))
      );
    });
  }, [forms, search, statusFilter]);

  const totalResponses = useMemo(
    () => forms.reduce((acc, f) => acc + f.response_count, 0),
    [forms]
  );

  const handleCreateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || "Untitled Form";
    setCreating(true);
    try {
      const created = await api.createForm({
        title,
        description: newDescription.trim() || null,
      });
      setCreateOpen(false);
      setNewTitle("");
      setNewDescription("");
      showToast("Form created");
      router.push(`/builder/${created.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not create form", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const cleaned = renameTitle.trim();
    if (!cleaned) return;
    setRenaming(true);
    try {
      const updated = await api.updateForm(renameTarget.id, { title: cleaned });
      setForms((prev) =>
        prev.map((f) =>
          f.id === updated.id ? { ...f, title: updated.title, updated_at: updated.updated_at } : f
        )
      );
      setRenameTarget(null);
      showToast("Form renamed");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to rename form", "error");
    } finally {
      setRenaming(false);
    }
  };

  const handleDuplicate = async (form: FormSummary) => {
    setOpenMenuId(null);
    try {
      const duplicated = await api.duplicateForm(form.id);
      setForms((prev) => [
        {
          id: duplicated.id,
          title: duplicated.title,
          description: duplicated.description,
          status: duplicated.status,
          question_count: duplicated.questions.length,
          response_count: 0,
          created_at: duplicated.created_at,
          updated_at: duplicated.updated_at,
        },
        ...prev,
      ]);
      showToast(`Duplicated "${form.title}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to duplicate form", "error");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteForm(deleteTarget.id);
      setForms((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      showToast(`Deleted "${deleteTarget.title}"`);
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete form", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyShareLink = async (form: FormSummary) => {
    if (form.status !== "published") {
      showToast("Publish this form first to share its public link", "info");
      return;
    }
    const url = `${window.location.origin}/f/${form.id}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Public form link copied to clipboard");
    } catch {
      showToast(url, "info");
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#191919] text-white flex items-center justify-center font-bold text-lg shadow-sm">
          F
        </div>
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Checking session...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f6f3]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-zinc-200/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/" className="flex items-center gap-2 group shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#191919] text-white flex items-center justify-center font-bold text-sm shadow-sm group-hover:bg-indigo-600 transition-colors">
              F
            </div>
            <span className="font-bold text-base sm:text-lg tracking-tight text-zinc-900">
              FormFlow
            </span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            {currentUser && (
              <div className="flex items-center gap-1.5 sm:gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2 sm:px-3 py-1.5 min-w-0">
                <UserCircle2 className="w-4 h-4 text-zinc-500 shrink-0" />
                <div className="leading-tight min-w-0">
                  <p className="text-xs font-semibold text-zinc-900 truncate max-w-[76px] sm:max-w-[160px]">
                    {currentUser.name}
                  </p>
                  <p className="hidden md:block text-[11px] text-zinc-500 truncate max-w-[180px]">
                    {currentUser.email}
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#191919] px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-zinc-800 active:scale-[0.99] transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="sm:hidden">New</span>
              <span className="hidden sm:inline">Create form</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-2.5 sm:px-3 py-2 sm:py-2.5 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Primary Tabs: My Forms vs Templates */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="inline-flex rounded-xl bg-white border border-zinc-200/90 p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveSection("my-forms")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all cursor-pointer ${
                activeSection === "my-forms"
                  ? "bg-[#191919] text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <FolderKanban className="w-4 h-4" />
              <span>My Forms</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  activeSection === "my-forms"
                    ? "bg-white/20 text-white"
                    : "bg-zinc-100 text-zinc-600"
                }`}
              >
                {forms.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection("templates")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all cursor-pointer ${
                activeSection === "templates"
                  ? "bg-[#191919] text-white"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <LayoutTemplate className="w-4 h-4" />
              <span>Templates</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${
                  activeSection === "templates"
                    ? "bg-white/20 text-white"
                    : "bg-zinc-100 text-zinc-600"
                }`}
              >
                {templates.length}
              </span>
            </button>
          </div>
        </div>

        {/* Hero / Summary Strip */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
              {activeSection === "my-forms" ? "My Forms" : "Form Templates"}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {activeSection === "my-forms"
                ? `${forms.length} ${forms.length === 1 ? "form" : "forms"} · ${totalResponses} total ${
                    totalResponses === 1 ? "response" : "responses"
                  }`
                : "Start faster with pre-built templates. Using a template creates an editable copy in your workspace."}
            </p>
          </div>

          {/* Search & Status Filter (My Forms) */}
          {activeSection === "my-forms" && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search forms..."
                  className="w-full sm:w-64 rounded-xl bg-white border border-zinc-200/90 pl-10 pr-4 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                />
              </div>

              <div className="inline-flex rounded-xl bg-white border border-zinc-200/90 p-1">
                {(["all", "published", "draft"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer ${
                      statusFilter === tab
                        ? "bg-[#191919] text-white shadow-xs"
                        : "text-zinc-600 hover:text-zinc-900"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Content States */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-2xl bg-white border border-zinc-200/70 p-6 animate-pulse flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="h-5 w-20 bg-zinc-200 rounded-full" />
                  <div className="h-6 w-3/4 bg-zinc-200 rounded-lg" />
                  <div className="h-4 w-full bg-zinc-100 rounded-lg" />
                </div>
                <div className="h-9 w-full bg-zinc-100 rounded-xl" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-white border border-red-200 p-8 text-center max-w-lg mx-auto my-12">
            <p className="text-red-700 font-semibold mb-2">Unable to connect to backend</p>
            <p className="text-sm text-zinc-500 mb-5">{error}</p>
            <button
              type="button"
              onClick={loadWorkspace}
              className="rounded-xl bg-[#191919] px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : activeSection === "templates" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {templates.map((tmpl) => (
              <div
                key={tmpl.id}
                className="flex flex-col justify-between rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-xs hover:shadow-md hover:border-zinc-300 transition-all"
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 px-2.5 py-1 text-xs font-semibold mb-3">
                    <LayoutTemplate className="w-3.5 h-3.5" />
                    Template
                  </span>
                  <h2 className="text-lg font-bold text-zinc-900 line-clamp-1">
                    {tmpl.title}
                  </h2>
                  <p className="mt-1 text-sm text-zinc-500 line-clamp-2 min-h-[2.5rem]">
                    {tmpl.description || "Ready-to-use conversational form template."}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-100">
                  <div className="flex items-center justify-between text-xs text-zinc-500 mb-3.5">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-zinc-400" />
                      {tmpl.question_count} {tmpl.question_count === 1 ? "question" : "questions"}
                    </span>
                    <span className="text-zinc-400">Read-only template</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePreviewTemplate(tmpl.id)}
                      disabled={loadingPreview}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-200/80 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseTemplate(tmpl.id)}
                      disabled={usingTemplateId === tmpl.id}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#191919] px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {usingTemplateId === tmpl.id ? "Copying..." : "Use Template"}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredForms.length === 0 ? (
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-12 text-center max-w-lg mx-auto my-10 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900">
              {search || statusFilter !== "all" ? "No matching forms" : "Create your first form"}
            </h2>
            <p className="mt-1.5 text-sm text-zinc-500">
              {search || statusFilter !== "all"
                ? "Try clearing your search query or switching status filters."
                : "Design conversational forms in minutes and collect responses effortlessly."}
            </p>
            {!search && statusFilter === "all" && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#191919] px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create form
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredForms.map((form) => (
              <div
                key={form.id}
                className="group relative flex flex-col justify-between rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-xs hover:shadow-md hover:border-zinc-300 transition-all"
              >
                <div>
                  {/* Status + Overflow Menu */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                        form.status === "published"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200/80"
                          : "bg-zinc-100 text-zinc-600 border border-zinc-200/80"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          form.status === "published" ? "bg-emerald-500" : "bg-zinc-400"
                        }`}
                      />
                      {form.status === "published" ? "Published" : "Draft"}
                    </span>

                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId(openMenuId === form.id ? null : form.id)
                        }
                        className="rounded-lg p-1.5 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
                        aria-label={`More actions for ${form.title}`}
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>

                      {openMenuId === form.id && (
                        <div className="absolute right-0 mt-1 w-48 rounded-xl bg-white border border-zinc-200 shadow-xl py-1.5 z-20 animate-scale-in">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setRenameTarget(form);
                              setRenameTitle(form.title);
                            }}
                            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                          >
                            <Pencil className="w-4 h-4 text-zinc-400" />
                            Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(form)}
                            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors cursor-pointer"
                          >
                            <Copy className="w-4 h-4 text-zinc-400" />
                            Duplicate
                          </button>
                          {form.status === "published" && (
                            <Link
                              href={`/f/${form.id}`}
                              target="_blank"
                              onClick={() => setOpenMenuId(null)}
                              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors"
                            >
                              <ExternalLink className="w-4 h-4 text-zinc-400" />
                              Open public form
                            </Link>
                          )}
                          <div className="my-1 border-t border-zinc-100" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeleteTarget(form);
                            }}
                            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Title & Description */}
                  <Link href={`/builder/${form.id}`} className="block group/title">
                    <h2 className="text-lg font-bold text-zinc-900 group-hover/title:text-indigo-600 transition-colors line-clamp-1">
                      {form.title}
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500 line-clamp-2 min-h-[2.5rem]">
                      {form.description || "No description added yet."}
                    </p>
                  </Link>
                </div>

                {/* Metadata & Footer Actions */}
                <div className="mt-5 pt-4 border-t border-zinc-100">
                  <div className="flex items-center justify-between text-xs text-zinc-500 mb-3.5">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5 text-zinc-400" />
                      {form.question_count} {form.question_count === 1 ? "question" : "questions"}
                    </span>
                    <span className="font-medium text-zinc-700">
                      {form.response_count}{" "}
                      {form.response_count === 1 ? "response" : "responses"}
                    </span>
                    <span>{formatRelativeDate(form.updated_at)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <Link
                      href={`/builder/${form.id}`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </Link>
                    <Link
                      href={`/forms/${form.id}/responses`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-200/80 transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Responses
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(form)}
                      title={
                        form.status === "published"
                          ? "Copy public share link"
                          : "Publish form to share"
                      }
                      className={`rounded-xl p-2 border transition-colors cursor-pointer ${
                        form.status === "published"
                          ? "border-zinc-200 text-zinc-700 hover:bg-zinc-100"
                          : "border-zinc-100 text-zinc-300 hover:bg-zinc-50"
                      }`}
                      aria-label="Copy share link"
                    >
                      <Link2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create Form Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a new form"
        description="Give your form a name to get started. You can change this anytime."
      >
        <form onSubmit={handleCreateForm} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1.5">
              Form title
            </label>
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Customer Onboarding Survey"
              className="w-full rounded-xl border border-zinc-200 px-3.5 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1.5">
              Description <span className="text-zinc-400 font-normal">(optional)</span>
            </label>
            <textarea
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="Briefly explain what this form is for..."
              className="w-full rounded-xl border border-zinc-200 px-3.5 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-[#191919] px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {creating ? "Creating..." : "Create & build"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Form Modal */}
      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="Rename form"
      >
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-zinc-700 mb-1.5">
              Form title
            </label>
            <input
              type="text"
              autoFocus
              required
              value={renameTitle}
              onChange={(e) => setRenameTitle(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 px-3.5 py-2.5 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setRenameTarget(null)}
              className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={renaming || !renameTitle.trim()}
              className="rounded-xl bg-[#191919] px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {renaming ? "Saving..." : "Save name"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete form?"
        description={`"${deleteTarget?.title}" and all of its questions and responses will be permanently removed.`}
      >
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDeleteConfirm}
            disabled={deleting}
            className="rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {deleting ? "Deleting..." : "Delete permanently"}
          </button>
        </div>
      </Modal>

      {/* Template Preview Modal */}
      <Modal
        open={Boolean(previewTemplate)}
        onClose={() => setPreviewTemplate(null)}
        title={previewTemplate?.title || "Template Preview"}
        description={previewTemplate?.description || "Review the questions in this template before copying it."}
        maxWidthClass="max-w-xl"
      >
        {previewTemplate && (
          <div className="space-y-4">
            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {previewTemplate.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-3.5 flex items-start gap-3"
                >
                  <span className="w-6 h-6 rounded-md bg-white border border-zinc-200 text-xs font-bold text-zinc-700 flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-zinc-900">
                      {q.title}
                      {q.required && <span className="text-rose-500 ml-1">*</span>}
                    </p>
                    {q.description && (
                      <p className="mt-0.5 text-xs text-zinc-500">{q.description}</p>
                    )}
                    <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 capitalize">
                      <QuestionTypeIcon type={q.type} className="w-3 h-3" />
                      <span>{q.type.replace("_", " ")}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setPreviewTemplate(null)}
                className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handleUseTemplate(previewTemplate.id)}
                disabled={usingTemplateId === previewTemplate.id}
                className="inline-flex items-center gap-2 rounded-xl bg-[#191919] px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                {usingTemplateId === previewTemplate.id ? "Copying..." : "Use Template"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
