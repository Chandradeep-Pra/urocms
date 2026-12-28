"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Video, Pencil, Trash2, Plus } from "lucide-react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { adminFetch } from "@/lib/client/adminApi";
import { Calendar } from "@/components/ui/calendar";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";
import { classZones, type LiveClass } from "@/lib/liveClasses";

const blank = { name:"", from:"18:00", to:"19:00", zone:"Europe/London", zoomUrl:"", id:"" };
const field = "mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-900 focus:border-teal-600";
type Schedule = { revision:number; classes:LiveClass[] };

export function LiveSchedule({ id, title }: { id:string; title:string }) {
  const url = "/api/courses/" + encodeURIComponent(id) + "/live-classes";
  const [schedule, setSchedule] = useState<Schedule>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(blank);
  const [days, setDays] = useState<Date[]>([]);
  const [month, setMonth] = useState(new Date());
  const [history, setHistory] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    adminFetch(url).then(async res => {
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (active) setSchedule(data);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; clearInterval(timer); };
  }, [url]);

  function clear() { setDays([]); setDraft(blank); }

  async function save(classes: unknown[], message:string, reset = true) {
    if (busy || !schedule) return;
    setBusy(true);
    try {
      const res = await adminFetch(url, { method:"PUT", headers:{"Content-Type":"application/json"},
        body: JSON.stringify({revision:schedule.revision, classes}) });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Unable to save schedule");
      setSchedule(result);
      if (reset) clear();
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save schedule");
    } finally { setBusy(false); }
  }

  if (!schedule) return <p className="rounded-2xl bg-white p-5 text-sm">{failed ? "Timetable unavailable. Reload to retry." : "Loading timetable…"}</p>;
  const { classes } = schedule;
  const upcoming = classes.filter(c => Date.parse(c.endsAt) > now);
  const shown = history ? classes.filter(c => Date.parse(c.endsAt) <= now).reverse() : upcoming;
  return <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
    <header className="flex items-center gap-3 border-b border-slate-100 p-4">
      <CalendarDays className="size-11 rounded-2xl bg-teal-50 p-2.5 text-teal-700"/>
      <div><h2 className="text-xl font-semibold text-slate-900">Live classes</h2>
        <p className="text-sm text-slate-500">Batch · {title}</p></div>
      <span className="ml-auto rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">{upcoming.length} upcoming</span>
    </header>
    <form onSubmit={e => {
      e.preventDefault();
      if (!days.length) return toast.error("Choose a date on the calendar");
      const entries = days.map(d => ({...draft, date:format(d,"yyyy-MM-dd"), id:draft.id || crypto.randomUUID()}));
      void save([...classes.filter(c => c.id !== draft.id), ...entries], draft.id ? "Class updated" : "Classes scheduled");
    }}>
      <fieldset disabled={busy} className="grid grid-cols-[320px_minmax(0,1fr)] gap-4 p-4">
        <div className="rounded-2xl border border-slate-200">
          <Calendar mode="multiple" month={month} onMonthChange={setMonth} selected={days}
            onSelect={(selection, day) => setDays(draft.id ? [day] : selection || [])}
            modifiers={{ booked:classes.map(c => parseISO(c.date)) }}
            modifiersClassNames={{booked:"underline decoration-2 underline-offset-4"}}
            className="mx-auto w-fit"/>
          <p className="px-4 pb-4 text-center text-xs text-slate-500">Underlined dates have classes</p>
        </div>
        <div className="space-y-4 text-sm font-medium text-slate-700">
          <div><h3 className="font-semibold text-slate-900">{draft.id ? "Edit class" : "Schedule classes"}</h3>
            <p className="mt-1 font-normal text-slate-500">{draft.id ? "Choose a new date to move this class." : "Pick one or more dates. Each class can be edited separately."}</p></div>
          <label className="block">Class name<input required maxLength={150} className={field} placeholder="e.g. Renal tumour case discussion" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <div className="grid grid-cols-[1fr_1fr_1.4fr] gap-3">
            <label>From<input required className={field} type="time" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
            <label>To<input required className={field} type="time" value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
            <label>Time zone<select className={field} value={draft.zone} onChange={e=>setDraft({...draft,zone:e.target.value})}>{classZones.map(z=><option key={z}>{z}</option>)}</select></label>
          </div>
          <label className="block">Zoom link <span className="text-slate-400">(optional)</span>
            <input className={field} type="url" maxLength={1200} placeholder="https://zoom.us/j/…" value={draft.zoomUrl} onChange={e=>setDraft({...draft,zoomUrl:e.target.value})}/></label>
          <div className="flex items-center gap-3">
            <button disabled={!days.length || !draft.name.trim()} className="flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-white hover:bg-teal-800 disabled:opacity-50">
              {!draft.id && <Plus size={16}/>}{busy ? "Saving…" : draft.id ? "Save class" : days.length > 1 ? "Add " + days.length + " classes" : "Add class"}</button>
            <button type="button" onClick={clear}>{draft.id ? "Cancel edit" : "Clear"}</button>
            <span className="ml-auto text-xs text-slate-500">{days.length} selected</span>
          </div>
          {!!days.length && <p className="max-h-16 overflow-auto text-xs font-normal text-teal-800">{days.map(d=>format(d,"dd MMM yyyy")).join(" · ")}</p>}
        </div>
      </fieldset>
    </form>
    <div className="flex gap-5 border-y bg-slate-50 px-4 py-3 text-sm font-semibold">
      {[false,true].map(past=><button key={String(past)} aria-pressed={history===past} className={history===past ? "text-teal-800" : "text-slate-500"} onClick={()=>setHistory(past)}>{past ? "Past" : "Upcoming"}</button>)}
    </div>
    <div className="max-h-96 divide-y overflow-auto">
      {!shown.length && <p className="p-6 text-sm text-slate-500">No {history ? "past" : "upcoming"} classes.</p>}
      {shown.map(c=><div key={c.id} className="flex items-center gap-4 px-4 py-4">
        <div className="w-16 rounded-xl bg-slate-100 py-2 text-center text-xs font-semibold text-slate-600">{format(parseISO(c.date),"dd MMM")}</div>
        <div className="min-w-0 flex-1"><p className="break-words font-semibold text-slate-900">{c.name}</p>
          <p className="text-sm text-slate-500">{format(parseISO(c.date),"EEE, dd MMM yyyy")} · {c.from} – {c.to} · {c.zone}</p></div>
        {!history && Date.parse(c.startsAt)<=now && <span className="text-sm font-semibold text-rose-600">Live now</span>}
        <span className="flex items-center gap-2 text-sm text-slate-500"><Video size={16}/>{c.zoomUrl ? "Zoom added" : "No link"}</span>
        <button disabled={busy} aria-label={"Edit " + c.name} className="p-2 text-teal-700" onClick={()=>{
          const d=parseISO(c.date); setDraft(c);setDays([d]);setMonth(d);
        }}><Pencil size={17}/></button>
        <ConfirmDialog title="Remove class?" description={c.name+" · "+c.date+" "+c.from} confirmLabel="Remove class" destructive
          onConfirm={()=>save(classes.filter(x=>x.id!==c.id),"Class removed",draft.id===c.id)}
          trigger={<button disabled={busy} aria-label={"Remove " + c.name} className="p-2 text-rose-600"><Trash2 size={17}/></button>}/>
      </div>)}
    </div>
  </section>;
}
