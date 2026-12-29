"use client";

import { useState } from "react";
import { assessmentCategory, assessmentLabels, type AssessmentCategory } from "@/lib/assessmentCategory";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const labels = [
  ["all", "All"],
  ...Object.entries(assessmentLabels),
] as const;

export function CategorySelect({value, onChange}: {
  value: AssessmentCategory; onChange: (value: AssessmentCategory) => void;
}) {
  return (
    <div className="space-y-2">
      <span className="text-sm font-medium">Assessment type</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label="Assessment type" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(assessmentLabels).map(([key, label]) => (
            <SelectItem key={key} value={key}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function useAssessmentGroups<T extends { title: string; type?: string; category?: string }>(items: T[]) {
  const [selected, setSelected] = useState<string>("all");
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = assessmentCategory(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const visible = selected === "all" ? items : items.filter(item => assessmentCategory(item) === selected);
  const pills = (
    <div role="group" aria-label="Filter by assessment type" className="flex flex-wrap items-center gap-2">
      {labels.map(([key, label]) => {
        const count = key === "all" ? items.length : counts.get(key) ?? 0;
        return (
          <button
            type="button"
            key={key}
            aria-pressed={selected === key}
            onClick={() => setSelected(key)}
            className="group inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-teal-400 focus-visible:ring-2 focus-visible:ring-teal-600 aria-pressed:border-teal-700 aria-pressed:bg-teal-700 aria-pressed:text-white"
          >
            {label}
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs tabular-nums group-aria-pressed:bg-white/20">
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
  return { visible, pills };
}
