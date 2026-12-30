"use client";

import { Popover } from "radix-ui";
import { Plus, X, Stethoscope, Microscope, Scissors, ScanLine, Medal } from "lucide-react";
import {
  PlayCircleIcon, DocumentTextIcon, QuestionMarkCircleIcon, ClipboardDocumentListIcon,
  ChartBarIcon, VideoCameraIcon, CalendarDaysIcon, AcademicCapIcon, TrophyIcon,
  ChatBubbleLeftRightIcon, CheckCircleIcon,
  BookOpenIcon, BookmarkIcon, DocumentArrowDownIcon, LightBulbIcon, ClockIcon,
  SparklesIcon, MicrophoneIcon, DocumentChartBarIcon, UserGroupIcon,
  PresentationChartBarIcon, DevicePhoneMobileIcon, DocumentMagnifyingGlassIcon,
} from "@heroicons/react/24/outline";
import { pointIconGroups, type Point } from "@/lib/courseDetails";
import { Input } from "@/components/ui/input";

function Kidneys({className}: {className: string}) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <path d="M8 10C12 8 10 3 7 3 1 3 0 16 5 16c3 0 4-3 3-6Zm8 0C12 8 14 3 17 3c6 0 7 13 2 13-3 0-4-3-3-6Z" />
    <path d="M8 10c4 1 1 8 3 11m5-11c-4 1-1 8-3 11" />
  </svg>;
}

const icons = {
  Bullet: () => <span className="size-1.5 rounded-full bg-current" />,
  Video: PlayCircleIcon, Notes: DocumentTextIcon, Quiz: QuestionMarkCircleIcon,
  Exam: ClipboardDocumentListIcon, Progress: ChartBarIcon, Live: VideoCameraIcon,
  Calendar: CalendarDaysIcon, Course: AcademicCapIcon, Certificate: TrophyIcon,
  Discussion: ChatBubbleLeftRightIcon, Check: CheckCircleIcon,
  Leaderboard: Medal, Textbook: BookOpenIcon, Bookmarks: BookmarkIcon,
  Downloads: DocumentArrowDownIcon, Revision: LightBulbIcon, "Timed mock": ClockIcon,
  "AI Viva": SparklesIcon, "Oral practice": MicrophoneIcon, Results: DocumentChartBarIcon,
  Mentorship: UserGroupIcon, Presentation: PresentationChartBarIcon, "Mobile access": DevicePhoneMobileIcon,
  Kidneys, Consultation: Stethoscope, Diagnostics: Microscope, Surgery: Scissors,
  Imaging: ScanLine, "Case review": DocumentMagnifyingGlassIcon,
};

export function CoursePoints({ items, onChange }: { items: Point[]; onChange: (items: Point[]) => void }) {
  return <div className="space-y-2">
    <div className="flex items-center justify-between">
      <h3 className="text-sm font-semibold">What’s included</h3>
      <button type="button" className="flex items-center gap-1 text-sm font-semibold text-teal-700 disabled:opacity-40"
        disabled={items.length >= 40} onClick={() => onChange([...items, {text: "", icon: "Bullet"}])}>
        <Plus size={16} /> Add point
      </button>
    </div>
    {items.length === 0 && <p className="text-xs text-slate-500">Add course benefits with a bullet or an icon.</p>}
    {items.map((item, i) => {
      const Icon = icons[item.icon];
      const update = (change: Partial<Point>) => onChange(items.map((p,j) => i === j ? {...p, ...change} : p));
      return <div key={i} className="flex items-center gap-2">
        <Popover.Root>
          <Popover.Trigger type="button" aria-label={`Point ${i+1} icon, ${item.icon}`} title="Choose icon"
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-teal-50 text-teal-700 hover:bg-teal-100">
            <Icon className="size-5" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content sideOffset={6} align="start" collisionPadding={12}
              className="z-[100] max-h-[var(--radix-popover-content-available-height)] space-y-2 overflow-y-auto rounded-xl border bg-white p-3 shadow-lg">
              {Object.entries(pointIconGroups).map(([group, choices]) => (
                <div key={group} role="group" aria-label={group}>
                  <p className="mb-1 px-1 text-xs font-medium text-slate-500">{group}</p>
                  <div className="grid grid-cols-6 gap-1">
                    {choices.map(icon => {
                      const Choice = icons[icon];
                      return <Popover.Close key={icon} type="button" aria-label={icon} title={icon}
                        aria-pressed={icon === item.icon} onClick={() => update({icon})}
                        className="grid size-10 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 aria-pressed:bg-teal-100 aria-pressed:text-teal-800">
                        <Choice className="size-5" />
                      </Popover.Close>;
                    })}
                  </div>
                </div>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        <Input aria-label={`Point ${i+1}`} maxLength={250} value={item.text} placeholder="e.g. Topic-wise video lectures"
          onChange={e => update({text: e.target.value})} />
        <button type="button" className="p-1 text-slate-500 hover:text-red-600" aria-label={`Remove point ${i+1}`}
          onClick={() => onChange(items.filter((_,j) => i !== j))}><X size={16}/></button>
      </div>;
    })}
  </div>;
}
