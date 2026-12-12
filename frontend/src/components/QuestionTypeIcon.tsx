import React from "react";
import {
  AlignLeft,
  ChevronDownSquare,
  Hash,
  ListChecks,
  Mail,
  Star,
  ToggleLeft,
  Type,
} from "lucide-react";
import type { QuestionType } from "@/types/form";

export function QuestionTypeIcon({
  type,
  className = "w-4 h-4",
}: {
  type: QuestionType;
  className?: string;
}) {
  switch (type) {
    case "short_text":
      return <Type className={className} />;
    case "long_text":
      return <AlignLeft className={className} />;
    case "multiple_choice":
      return <ListChecks className={className} />;
    case "dropdown":
      return <ChevronDownSquare className={className} />;
    case "email":
      return <Mail className={className} />;
    case "number":
      return <Hash className={className} />;
    case "yes_no":
      return <ToggleLeft className={className} />;
    case "rating":
      return <Star className={className} />;
    default:
      return <Type className={className} />;
  }
}
