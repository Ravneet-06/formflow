"use client";

import React, { useEffect, useRef } from "react";
import { Check, ChevronDown, Star } from "lucide-react";
import type { Question } from "@/types/form";

interface QuestionInputProps {
  question: Question;
  value: string;
  onChange: (value: string) => void;
  onAdvance?: () => void;
  autoFocus?: boolean;
  readOnly?: boolean;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function QuestionInput({
  question,
  value,
  onChange,
  onAdvance,
  autoFocus = false,
  readOnly = false,
}: QuestionInputProps) {
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
      }
    };
  }, [question.id]);

  const scheduleAdvance = (delayMs = 320) => {
    if (!onAdvance || readOnly) return;
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
    }
    advanceTimerRef.current = setTimeout(() => {
      advanceTimerRef.current = null;
      onAdvance();
    }, delayMs);
  };
  switch (question.type) {
    case "short_text":
      return (
        <input
          type="text"
          autoFocus={autoFocus}
          readOnly={readOnly}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type your answer here..."
          className="w-full bg-transparent border-b-2 border-zinc-300 focus:border-[#191919] py-3 text-xl sm:text-2xl text-zinc-900 placeholder:text-zinc-300 focus:outline-none transition-colors"
        />
      );

    case "email":
      return (
        <input
          type="email"
          autoFocus={autoFocus}
          readOnly={readOnly}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="name@example.com"
          className="w-full bg-transparent border-b-2 border-zinc-300 focus:border-[#191919] py-3 text-xl sm:text-2xl text-zinc-900 placeholder:text-zinc-300 focus:outline-none transition-colors"
        />
      );

    case "number":
      return (
        <input
          type="number"
          step="any"
          min={question.settings?.min ?? undefined}
          max={question.settings?.max ?? undefined}
          autoFocus={autoFocus}
          readOnly={readOnly}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type a number..."
          className="w-full bg-transparent border-b-2 border-zinc-300 focus:border-[#191919] py-3 text-xl sm:text-2xl text-zinc-900 placeholder:text-zinc-300 focus:outline-none transition-colors"
        />
      );

    case "long_text":
      return (
        <div>
          <textarea
            rows={4}
            autoFocus={autoFocus}
            readOnly={readOnly}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Type your answer here..."
            className="w-full bg-white/70 border-2 border-zinc-200 focus:border-[#191919] rounded-xl p-4 text-lg text-zinc-900 placeholder:text-zinc-300 focus:outline-none transition-colors resize-y"
          />
          <p className="mt-2 text-xs text-zinc-400">
            Press <kbd className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono text-[11px]">Shift</kbd> +{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200 font-mono text-[11px]">Enter</kbd> to add a new line
          </p>
        </div>
      );

    case "multiple_choice":
      return (
        <div className="space-y-2.5 max-w-lg">
          {question.options.map((option, idx) => {
            const selected = value === option;
            const letter = LETTERS[idx] ?? String(idx + 1);
            return (
              <button
                key={`${option}-${idx}`}
                type="button"
                disabled={readOnly}
                onClick={() => {
                  onChange(option);
                  scheduleAdvance(280);
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition-all cursor-pointer ${
                  selected
                    ? "border-[#191919] bg-zinc-900 text-white shadow-sm"
                    : "border-zinc-200 bg-white hover:border-zinc-400 text-zinc-800"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center border shrink-0 ${
                      selected
                        ? "bg-white text-zinc-900 border-white"
                        : "bg-zinc-50 text-zinc-500 border-zinc-200"
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="text-base font-medium">{option}</span>
                </div>
                {selected && <Check className="w-4 h-4 shrink-0" />}
              </button>
            );
          })}
        </div>
      );

    case "dropdown":
      return (
        <div className="relative max-w-md">
          <select
            disabled={readOnly}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-full appearance-none rounded-xl border-2 border-zinc-200 focus:border-[#191919] bg-white px-4 py-3.5 pr-10 text-lg text-zinc-900 focus:outline-none transition-colors cursor-pointer"
          >
            <option value="">Select an option...</option>
            {question.options.map((opt, idx) => (
              <option key={`${opt}-${idx}`} value={opt}>
                {opt}
              </option>
            ))}
          </select>
          <ChevronDown className="w-5 h-5 text-zinc-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      );

    case "yes_no":
      return (
        <div className="flex flex-wrap gap-3 max-w-md">
          {[
            { label: "Yes", keyHint: "Y" },
            { label: "No", keyHint: "N" },
          ].map((item) => {
            const selected = value === item.label;
            return (
              <button
                key={item.label}
                type="button"
                disabled={readOnly}
                onClick={() => {
                  onChange(item.label);
                  scheduleAdvance(320);
                }}
                className={`flex-1 min-w-[140px] flex items-center justify-between rounded-xl border-2 px-4 py-3.5 transition-all cursor-pointer ${
                  selected
                    ? "border-[#191919] bg-zinc-900 text-white shadow-sm"
                    : "border-zinc-200 bg-white hover:border-zinc-400 text-zinc-800"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`w-6 h-6 rounded-md text-xs font-bold flex items-center justify-center border ${
                      selected
                        ? "bg-white text-zinc-900 border-white"
                        : "bg-zinc-50 text-zinc-500 border-zinc-200"
                    }`}
                  >
                    {item.keyHint}
                  </span>
                  <span className="text-base font-semibold">{item.label}</span>
                </div>
                {selected && <Check className="w-4 h-4" />}
              </button>
            );
          })}
        </div>
      );

    case "rating": {
      const current = Number(value) || 0;
      return (
        <div className="flex items-center gap-2.5 flex-wrap">
          {[1, 2, 3, 4, 5].map((num) => {
            const active = num <= current;
            const exact = num === current;
            return (
              <button
                key={num}
                type="button"
                disabled={readOnly}
                onClick={() => {
                  onChange(String(num));
                  scheduleAdvance(300);
                }}
                className={`w-14 h-14 rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                  exact
                    ? "border-[#191919] bg-zinc-900 text-white scale-105 shadow-sm"
                    : active
                    ? "border-amber-300 bg-amber-50 text-amber-700"
                    : "border-zinc-200 bg-white hover:border-zinc-400 text-zinc-500"
                }`}
                aria-label={`Rate ${num} out of 5`}
              >
                <Star
                  className={`w-5 h-5 ${
                    exact
                      ? "fill-amber-400 text-amber-400"
                      : active
                      ? "fill-amber-400 text-amber-500"
                      : ""
                  }`}
                />
                <span className="text-[11px] font-semibold">{num}</span>
              </button>
            );
          })}
        </div>
      );
    }

    default:
      return null;
  }
}
