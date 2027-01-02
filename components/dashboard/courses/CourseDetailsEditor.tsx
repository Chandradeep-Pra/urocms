"use client";

import { useEffect, useState } from "react";
import { Popover } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/client/adminApi";
import type { CourseDetails, CourseOptions } from "@/lib/courseDetails";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CoursePoints } from "./CoursePoints";
import { CourseBanner } from "./CourseBanner";
import type { Course } from "./types";

const panel = "min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5";
const select = "w-full min-w-0 rounded-lg border border-slate-200 bg-white p-2 text-sm";
type Props = {
  course: Course;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  onSaved: (description: string, revision: number) => void;
};

export function CourseDetailsEditor({course, saving, setSaving, onSaved}: Props) {
  const url = "/api/courses/" + encodeURIComponent(course.id) + "/details";
  const [uploadingBanner,setUploadingBanner] = useState(false);
  const [options, setOptions] = useState<CourseOptions>();
  const [saved, setSaved] = useState<CourseDetails>();
  const [draft, setDraft] = useState<CourseDetails>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const links = JSON.stringify(course.sections?.filter(s => s.contentType === "videos"));
  const revision = course.membershipRevision ?? 0;

  useEffect(() => {
    let current = true;
    async function load() {
      setError("");
      setOptions(undefined);
      try {
        const res = await adminFetch(url);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (current) {
          setOptions(data.options);
          setSaved(data.details);
          setDraft(prev => prev ?? data.details);
        }
      } catch (e) {
        if (current) setError(e instanceof Error ? e.message : "Could not load course details.");
      }
    }
    void load();
    return () => { current = false; };
  }, [url, links, retry]);

  if (error) return <div className={panel}>{error} <Button onClick={() => setRetry(retry+1)}>Retry</Button></div>;
  if (!options || !draft || !saved) return <p role="status">Loading course details…</p>;

  const update = (change: Partial<CourseDetails>) => setDraft(prev => prev ? {...prev, ...change} : prev);
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const setPlans = (plans:CourseDetails["plans"]) => update({plans,planId:plans[0]?.id ?? ""});
  const selected = draft.testimonialIds;
  const missing = selected.filter(id => !options.testimonials.some(t => t.id === id));
  const availableVideos = new Set(options.videos.map(v => v.id));
  const assignments = new Map(draft.videoTests.map(pair => [pair.videoId, pair.testKey]));
  const detached = draft.videoTests.filter(pair => !availableVideos.has(pair.videoId));
  const changeTest = (videoId: string, testKey: string) => {
    const other = draft.videoTests.filter(pair => pair.videoId !== videoId);
    update({videoTests: testKey ? [...other, {videoId, testKey}] : other});
  };

  async function save() {
    setSaving(true);
    const id = toast.loading("Saving course details…");
    try {
      const res = await adminFetch(url, {
        method: "PUT", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({details: draft, revision}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSaved(data.details);
      setDraft(data.details);
      onSaved(data.details.description, data.revision);
      toast.success("Course details saved", {id});
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Unable to save course details.", {id});
    } finally {
      setSaving(false);
    }
  }

  return <fieldset disabled={saving} className="min-w-0 space-y-4 text-sm text-slate-900">
    <div className="flex items-center justify-between gap-3">
      <span className="text-slate-500" role="status">{dirty ? "Unsaved changes" : "All fields are optional"}</span>
      <div className="flex gap-2">
        {dirty && <Button variant="outline" onClick={() => setDraft(saved)}>Discard</Button>}
        <Button disabled={!dirty || saving || uploadingBanner} onClick={save} className="bg-teal-700 text-white hover:bg-teal-800">Save details</Button>
      </div>
    </div>
    <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <div className={panel}>
        <CourseBanner onUploading={setUploadingBanner} title={course.title} value={draft.banner} onChange={banner => update({banner})} />
        <h2 className="text-base font-semibold">About the course</h2>
        <Textarea aria-label="Course description" className="min-h-36" placeholder="What will students learn?"
          maxLength={10000} value={draft.description} onChange={e => update({description:e.target.value})}/>
        <CoursePoints items={draft.included} onChange={included => update({included})}/>
      </div>
      <div className="min-w-0 space-y-4">
        <div className={panel}>
          <h2 className="text-base font-semibold">Featured plans</h2>
          {draft.plans.map((link,index)=>{
            const plan=options.plans.find(p=>p.id===link.id);
            return <div key={link.id} className="space-y-2 border-b pb-3">
              <div className="flex items-center justify-between gap-3">
                <strong>{plan?.title || "Unavailable plan"}</strong>
                <button type="button" className="text-sm text-red-700" onClick={()=>setPlans(draft.plans.filter(p=>p.id!==link.id))}>Remove</button>
              </div>
              <input className={select} maxLength={120} value={link.note} aria-label={"Note for "+(plan?.title || link.id)}
                placeholder="Optional note, e.g. Video Lectures or Tests"
                onChange={e=>setPlans(draft.plans.map((p,i)=>i===index?{...p,note:e.target.value}:p))}/>
              {!plan?.active && <p className="text-amber-800">
                {!plan?"Remove this unavailable plan.":"Inactive plan. Hidden in the app."}
              </p>}
            </div>;
          })}
          <select aria-label="Add plan" className={select} value="" onChange={e=>{
            if(e.target.value)setPlans([...draft.plans,{id:e.target.value,note:""}]);
          }}>
            <option value="">+ Add plan</option>
            {options.plans.filter(p=>!draft.plans.some(link=>link.id===p.id)).map(p=>
              <option key={p.id} value={p.id}>{p.title}{!p.active?" (inactive)":p.includesCourse?" (includes course)":""}</option>)}
          </select>
        </div>
        <div className={panel}>
          <h2 className="text-base font-semibold">Student testimonials · {selected.length} selected</h2>
          {missing.length > 0 && <button className="text-amber-800 underline" onClick={() => update({testimonialIds:selected.filter(id => !missing.includes(id))})}>Remove {missing.length} unavailable</button>}
          {!options.testimonials.length && <p>No testimonials yet.</p>}
          <div className="max-h-64 divide-y overflow-auto">
            {options.testimonials.map(t => <label key={t.id} className="flex cursor-pointer gap-3 py-3">
              <input type="checkbox" className="mt-1 size-4 shrink-0 accent-teal-700" checked={selected.includes(t.id)}
                onChange={e => update({testimonialIds:e.target.checked ? [...selected,t.id] : selected.filter(id => id !== t.id)})}/>
              <span className="min-w-0"><strong>{t.title}</strong>{!t.active && " (inactive)"}
                <span className="line-clamp-2 text-slate-500">{t.quote}</span>
              </span>
            </label>)}
          </div>
        </div>
      </div>
    </div>
    {(options.videos.length > 0 || detached.length > 0) && <div className={panel}>
      <h2 className="text-base font-semibold">Video chapter tests</h2>
      <p className="text-slate-500">Choose one optional chapter test per video. Links apply only to this course and do not grant test access.</p>
      {detached.length > 0 && <button className="text-amber-800 underline" onClick={() => update({videoTests:draft.videoTests.filter(pair => availableVideos.has(pair.videoId))})}>
        Remove links for {detached.length} videos no longer in this course
      </button>}
      {options.videos.length > 6 && <Input type="search" aria-label="Find videos" placeholder="Search videos or folders" value={search} onChange={e => setSearch(e.target.value)}/>}
      <div className="max-h-[32rem] divide-y overflow-auto">
        {options.videos.filter(v => (v.title+" "+v.folder).toLowerCase().includes(search.toLowerCase())).map(v => {
          const key = assignments.get(v.id) ?? "";
          return <div key={v.id} className="grid items-center gap-3 py-3 md:grid-cols-[1fr_42%]">
            <span><span className="block text-xs text-slate-500">{v.folder}</span>{v.title}</span>
            <ChapterTestPicker video={v.title} tests={options.tests} value={key}
              onChange={testKey => changeTest(v.id, testKey)} />
          </div>;
        })}
      </div>
    </div>}
  </fieldset>;
}

function ChapterTestPicker({video, tests, value, onChange}: {
  video: string;
  tests: CourseOptions["tests"];
  value: string;
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const title = value ? tests.find(t => t.id === value)?.title ?? "Unavailable test" : "No chapter test";
  const term = query.trim().toLowerCase();
  const results = term ? tests.filter(t => t.title.toLowerCase().includes(term)) : tests;

  return <Popover.Root onOpenChange={() => setQuery("")}>
    <Popover.Trigger type="button" aria-label={`Chapter test for ${video}, ${title}`}
      className={select + " flex items-center justify-between gap-2 text-left hover:border-teal-500"}>
      <span className="truncate">{title}</span><ChevronDown size={16} className="shrink-0 text-slate-500" />
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content align="end" sideOffset={5} collisionPadding={12} aria-label={"Chapter test for " + video}
        className="z-50 flex max-h-[var(--radix-popover-content-available-height)] w-[var(--radix-popover-trigger-width)] flex-col rounded-xl border bg-white p-2 text-sm text-slate-900 shadow-lg"
        onKeyDown={event => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("input, button"));
          const index = items.indexOf(event.target as HTMLElement);
          event.preventDefault();
          items[index + (event.key === "ArrowDown" ? 1 : -1)]?.focus();
        }}>
        <Input type="search" aria-label="Search chapter tests" placeholder="Search chapter tests…"
          className="mb-2 shrink-0" value={query} onChange={event => setQuery(event.target.value)} />
        <div className="max-h-64 overflow-y-auto">
          {!term && <Popover.Close type="button" onClick={() => onChange("")}
            className="w-full rounded-lg p-2 text-left text-slate-500 hover:bg-slate-50 focus:bg-slate-100">
            No chapter test
          </Popover.Close>}
          {results.map(test => <Popover.Close key={test.id} type="button" onClick={() => onChange(test.id)}
            aria-pressed={test.id === value}
            className="flex w-full items-center justify-between gap-2 rounded-lg p-2 text-left hover:bg-teal-50 focus:bg-teal-50 aria-pressed:text-teal-700">
            {test.title}{test.id === value && <Check size={16} className="shrink-0" />}
          </Popover.Close>)}
          {!results.length && <p role="status" className="p-2 text-slate-500">No chapter tests found.</p>}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
