"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  ExternalLink,
  Inbox,
  Loader2,
  Pencil,
  Star,
  Table2,
} from "lucide-react";
import { ApiError, api, clearAuthToken, getAuthToken } from "@/lib/api";
import { formatLocalDateTime } from "@/lib/date";
import type { FormAnalytics, FormDetail, ResponseRecord } from "@/types/form";
import { Modal } from "@/components/Modal";
import { QuestionTypeIcon } from "@/components/QuestionTypeIcon";

export default function ResponsesPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const formId = params.id;

  const [form, setForm] = useState<FormDetail | null>(null);
  const [analytics, setAnalytics] = useState<FormAnalytics | null>(null);
  const [responses, setResponses] = useState<ResponseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"summary" | "submissions">("summary");
  const [selectedResponse, setSelectedResponse] = useState<ResponseRecord | null>(null);

  const loadData = useCallback(async () => {
    if (!getAuthToken()) {
      router.replace("/login");
      return;
    }
    try {
      setError(null);
      const [formData, analyticsData, responsesData] = await Promise.all([
        api.getForm(formId),
        api.getAnalytics(formId),
        api.listResponses(formId),
      ]);
      setForm(formData);
      setAnalytics(analyticsData);
      setResponses(responsesData);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthToken();
        router.replace("/login");
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load responses");
    } finally {
      setLoading(false);
    }
  }, [formId, router]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-zinc-500 text-sm font-medium">
          <Loader2 className="w-5 h-5 animate-spin" />
          Loading responses & analytics...
        </div>
      </div>
    );
  }

  if (error || !form || !analytics) {
    return (
      <div className="min-h-screen bg-[#f7f6f3] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl bg-white border border-zinc-200 p-8 text-center">
          <h1 className="text-lg font-bold text-zinc-900">Unable to load responses</h1>
          <p className="mt-2 text-sm text-zinc-500">{error}</p>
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
    <div className="min-h-screen bg-[#f7f6f3] flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="rounded-xl p-2 text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors"
              title="Back to Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-zinc-900 truncate">
                {form.title}
              </h1>
              <p className="text-xs text-zinc-400">Responses & Insights</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/builder/${form.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit form
            </Link>
            {form.status === "published" && (
              <Link
                href={`/f/${form.id}`}
                target="_blank"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#191919] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-zinc-800 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open form
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Total Responses
            </p>
            <p className="mt-2 text-3xl font-bold text-zinc-900">
              {analytics.total_responses}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Questions
            </p>
            <p className="mt-2 text-3xl font-bold text-zinc-900">
              {form.questions.length}
            </p>
          </div>
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-5 shadow-xs">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Form Status
            </p>
            <div className="mt-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  form.status === "published"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-zinc-100 text-zinc-600 border border-zinc-200"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    form.status === "published" ? "bg-emerald-500" : "bg-zinc-400"
                  }`}
                />
                {form.status === "published" ? "Published" : "Draft"}
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="inline-flex rounded-xl bg-white border border-zinc-200/80 p-1 mb-6">
          <button
            type="button"
            onClick={() => setActiveTab("summary")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "summary"
                ? "bg-[#191919] text-white"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Summary
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("submissions")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-all cursor-pointer ${
              activeTab === "submissions"
                ? "bg-[#191919] text-white"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Table2 className="w-4 h-4" />
            Submissions ({responses.length})
          </button>
        </div>

        {responses.length === 0 ? (
          <div className="rounded-2xl bg-white border border-zinc-200/80 p-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto mb-4">
              <Inbox className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-zinc-900">No responses yet</h2>
            <p className="mt-1 text-sm text-zinc-500 max-w-md mx-auto">
              Share your published form link to start collecting responses and seeing real-time statistics.
            </p>
          </div>
        ) : activeTab === "summary" ? (
          <div className="space-y-5">
            {analytics.questions.map((qStat, idx) => (
              <div
                key={qStat.question_id}
                className="rounded-2xl bg-white border border-zinc-200/80 p-6 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-zinc-400 mb-1">
                      <span>Q{idx + 1}</span>
                      <span>&middot;</span>
                      <span className="inline-flex items-center gap-1 capitalize">
                        <QuestionTypeIcon type={qStat.type} className="w-3.5 h-3.5" />
                        {qStat.type.replace("_", " ")}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-bold text-zinc-900">
                      {qStat.title}
                    </h3>
                  </div>
                  <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-600">
                    {qStat.total_answers} {qStat.total_answers === 1 ? "answer" : "answers"}
                  </span>
                </div>

                {/* Rating average */}
                {qStat.type === "rating" && qStat.average !== null && (
                  <div className="mb-4 inline-flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200/80 px-4 py-2">
                    <Star className="w-5 h-5 fill-amber-400 text-amber-500" />
                    <span className="text-xl font-bold text-zinc-900">
                      {qStat.average}
                    </span>
                    <span className="text-xs text-zinc-500">/ 5 average</span>
                  </div>
                )}

                {/* Number stats */}
                {qStat.type === "number" && qStat.average !== null && (
                  <div className="grid grid-cols-3 gap-3 mb-4 max-w-md">
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/60 p-3">
                      <p className="text-[11px] font-semibold text-zinc-400 uppercase">Average</p>
                      <p className="text-lg font-bold text-zinc-900">{qStat.average}</p>
                    </div>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/60 p-3">
                      <p className="text-[11px] font-semibold text-zinc-400 uppercase">Min</p>
                      <p className="text-lg font-bold text-zinc-900">{qStat.min_value}</p>
                    </div>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/60 p-3">
                      <p className="text-[11px] font-semibold text-zinc-400 uppercase">Max</p>
                      <p className="text-lg font-bold text-zinc-900">{qStat.max_value}</p>
                    </div>
                  </div>
                )}

                {/* Option distribution bars */}
                {qStat.option_stats.length > 0 && (
                  <div className="space-y-3 mt-2">
                    {qStat.option_stats.map((opt) => (
                      <div key={opt.option}>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <span className="font-medium text-zinc-800">{opt.option}</span>
                          <span className="text-xs font-semibold text-zinc-500">
                            {opt.count} ({opt.percentage}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-zinc-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#191919] transition-all duration-500"
                            style={{ width: `${opt.percentage}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Recent text / number answers */}
                {qStat.recent_answers.length > 0 && (
                  <div className="space-y-2 mt-2">
                    {qStat.recent_answers.map((ans, i) => (
                      <div
                        key={i}
                        className="rounded-xl bg-zinc-50 border border-zinc-200/60 px-4 py-2.5 text-sm text-zinc-800"
                      >
                        {ans}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-zinc-200/80 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="py-3.5 px-5">Submission</th>
                    <th className="py-3.5 px-5">Submitted At</th>
                    <th className="py-3.5 px-5">Preview</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-sm">
                  {responses.map((resp, idx) => {
                    const firstAnswer = resp.answers[0]?.value ?? "—";
                    return (
                      <tr
                        key={resp.id}
                        onClick={() => setSelectedResponse(resp)}
                        className="hover:bg-zinc-50/80 transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-5 font-semibold text-zinc-900">
                          #{responses.length - idx}
                        </td>
                        <td className="py-3.5 px-5 text-zinc-500">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-zinc-400" />
                            {formatLocalDateTime(resp.submitted_at)}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-zinc-600 max-w-xs truncate">
                          {firstAnswer}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedResponse(resp);
                            }}
                            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-200 transition-colors cursor-pointer"
                          >
                            View details
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Individual Response Detail Modal */}
      <Modal
        open={Boolean(selectedResponse)}
        onClose={() => setSelectedResponse(null)}
        title="Submission Details"
        description={
          selectedResponse
            ? `Submitted on ${formatLocalDateTime(selectedResponse.submitted_at)}`
            : undefined
        }
        maxWidthClass="max-w-xl"
      >
        {selectedResponse && (
          <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
            {form.questions.map((q, idx) => {
              const ans = selectedResponse.answers.find((a) => a.question_id === q.id);
              return (
                <div
                  key={q.id}
                  className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-4"
                >
                  <p className="text-xs font-semibold text-zinc-400 mb-1">
                    Q{idx + 1} &middot; {q.type.replace("_", " ")}
                  </p>
                  <p className="text-sm font-semibold text-zinc-900">{q.title}</p>
                  <p className="mt-2 text-sm text-zinc-700 whitespace-pre-wrap">
                    {ans?.value ? (
                      ans.value
                    ) : (
                      <span className="italic text-zinc-400">No answer provided</span>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
}
