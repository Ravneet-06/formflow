"use client";

import React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { Question } from "@/types/form";
import { QuestionTypeIcon } from "@/components/QuestionTypeIcon";

interface SortableQuestionItemProps {
  question: Question;
  index: number;
  isSelected: boolean;
  onSelect: () => void;
}

export function SortableQuestionItem({
  question,
  index,
  isSelected,
  onSelect,
}: SortableQuestionItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: question.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 30 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={onSelect}
      className={`group flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left transition-all cursor-pointer border ${
        isDragging
          ? "bg-white border-indigo-400 shadow-lg opacity-95"
          : isSelected
          ? "bg-[#191919] text-white border-[#191919] shadow-xs"
          : "bg-white text-zinc-700 border-zinc-200/70 hover:border-zinc-300 hover:bg-zinc-50"
      }`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        className={`p-1 rounded-md cursor-grab active:cursor-grabbing transition-colors ${
          isSelected
            ? "text-zinc-400 hover:text-white"
            : "text-zinc-300 group-hover:text-zinc-500"
        }`}
        aria-label={`Drag to reorder question ${index + 1}`}
      >
        <GripVertical className="w-4 h-4" />
      </button>

      <div
        className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold shrink-0 ${
          isSelected ? "bg-white/15 text-white" : "bg-zinc-100 text-zinc-600"
        }`}
      >
        {index + 1}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold truncate">
          {question.title || "Untitled question"}
          {question.required && <span className="text-rose-400 ml-0.5">*</span>}
        </p>
        <div
          className={`flex items-center gap-1 mt-0.5 text-[11px] ${
            isSelected ? "text-zinc-300" : "text-zinc-400"
          }`}
        >
          <QuestionTypeIcon type={question.type} className="w-3 h-3" />
          <span className="truncate capitalize">
            {question.type.replace("_", " ")}
          </span>
        </div>
      </div>
    </div>
  );
}
