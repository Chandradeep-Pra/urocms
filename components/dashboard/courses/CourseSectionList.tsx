"use client";

import { ChevronDown, Layers, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";
import { EmptyState } from "@/components/dashboard/shared/EmptyState";
import { getCourseIcon } from "./courseConfig";
import { contentTypeLabels, type CourseSection, type SectionCatalog } from "./types";

function move<T>(items: T[], from: number, to: number) {
  const copy = items.slice();
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}

function Order({ title, index, count, disabled, onMove }: {
  title: string; index: number; count: number; disabled: boolean; onMove: (to: number) => void;
}) {
  if (count < 2) return null;
  return (
    <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
      Order
      <select className="rounded-lg border bg-white p-2" aria-label={"Order for " + title}
        disabled={disabled} value={index} onChange={e => onMove(Number(e.target.value))}>
        {Array.from({ length: count }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
      </select>
    </label>
  );
}

export function CourseSectionList({
  saving,
  onReorder,
  sections,
  catalog,
  expandedSections,
  onToggleExpanded,
  onToggleContent,
  onDelete,
}: {
  saving: boolean;
  onReorder: (sections: CourseSection[]) => void;
  sections: CourseSection[];
  catalog: SectionCatalog;
  expandedSections: string[];
  onToggleExpanded: (sectionId: string) => void;
  onToggleContent: (sectionId: string, contentId: string) => void;
  onDelete: (sectionId: string) => void;
}) {
  return (
    <Card className="border-slate-200 shadow-sm">
      <CardContent className="space-y-4 p-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Course Sections</h2>
          <p className="mt-1 text-sm text-slate-500">
            Expand a section to manage its content. Order changes save automatically.
          </p>
        </div>

        {sections.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No sections added yet"
            description="Add the first section from the left panel."
          />
        ) : (
          <div className="space-y-3">
            {sections.map((section, index) => {
              const Icon = getCourseIcon(section.iconKey);
              const isExpanded = expandedSections.includes(section.id);
              const available = catalog[section.contentType] || [];
              const byId = new Map(available.map(item => [item.id, item]));
              const attached = new Set(section.linkedContentIds);
              const items = isExpanded ? [
                ...section.linkedContentIds.map(id => byId.get(id) ?? { id, title: "Unavailable item", subtitle: id }),
                ...available.filter(item => !attached.has(item.id)),
              ] : [];

              return (
                <div
                  key={section.id}
                  className="rounded-3xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onToggleExpanded(section.id)}
                      className="flex flex-1 items-center gap-3 text-left"
                    >
                      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-slate-700 shadow-sm">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{section.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {contentTypeLabels[section.contentType]}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {section.linkedContentIds.length} content item(s) attached
                        </p>
                      </div>
                      <ChevronDown
                        className={`ml-auto h-4 w-4 text-slate-400 transition-transform ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    <Order title={section.title} index={index} count={sections.length} disabled={saving}
                      onMove={to => onReorder(move(sections, index, to))} />
                    <ConfirmDialog
                      title="Delete this section?"
                      description="This removes the section from the course."
                      confirmLabel="Delete Section"
                      destructive
                      onConfirm={() => onDelete(section.id)}
                      trigger={
                        <button
                          type="button"
                          className="rounded-xl border border-rose-200 p-2 text-rose-600 transition hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      }
                    />
                  </div>

                  {isExpanded ? (
                    <div className="mt-4 space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                        Attached Content
                      </p>

                      {items.length === 0 ? (
                        <p className="text-sm text-slate-500">
                          No content available for this type yet.
                        </p>
                      ) : (
                        items.map((item, position) => {
                          const checked = attached.has(item.id);

                          return (
                            <div className="flex items-center gap-3" key={item.id}>
                            <label
                              className={`flex flex-1 cursor-pointer items-start gap-3 rounded-2xl border px-3 py-3 transition ${
                                checked
                                  ? "border-cyan-600 bg-cyan-50"
                                  : "border-slate-200 bg-slate-50 hover:border-slate-300"
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={saving}
                                checked={checked}
                                onChange={() => onToggleContent(section.id, item.id)}
                                className="mt-1 h-4 w-4"
                              />
                              <div>
                                <p className="text-sm font-medium text-slate-900">{item.title}</p>
                                {item.subtitle ? (
                                  <p className="mt-1 text-xs text-slate-500">{item.subtitle}</p>
                                ) : null}
                              </div>
                            </label>
                            {checked && <Order title={item.title} index={position}
                              count={section.linkedContentIds.length} disabled={saving}
                              onMove={to => onReorder(sections.map(s => s.id === section.id
                                ? { ...s, linkedContentIds: move(s.linkedContentIds, position, to) }
                                : s))} />}
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
