"use client";
import { useState } from "react";
import { Award, Search, Download, Mail, Eye, Loader2 } from "lucide-react";
import { adminFetch } from "@/lib/client/adminApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import type { CertificateSummary, CourseCertificateStatus } from "@/lib/certificateTypes";

type CandidateData = {candidate:{id:string;name:string;email:string};courses:{id:string;title:string}[];statuses:(CourseCertificateStatus & {startsAt:string})[];certificates:CertificateSummary[]};
const endpoint = "/api/admin/certificates";
const today = () => new Date().toISOString().slice(0,10);
export default function IssueCertificatePage() {
  const [email,setEmail] = useState("");
  const [data,setData] = useState<CandidateData | null>(null);
  const [courseId,setCourseId] = useState("");
  const [startsAt,setStartsAt] = useState(today);
  const [endsAt,setEndsAt] = useState(today);
  const [busy,setBusy] = useState("");
  const [preview,setPreview] = useState<{url:string;key:string} | null>(null);
  const key = JSON.stringify([data?.candidate.id,courseId,startsAt,endsAt]);
  async function lookup(address = email) {
    const res = await adminFetch(`${endpoint}?email=${encodeURIComponent(address.trim())}`);
    const result = await res.json();
    if (!res.ok) throw new Error(result.error);
    setData(result);
  }
  async function search(event:React.FormEvent) {
    event.preventDefault(); setBusy("search"); setData(null); setCourseId("");
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
    try { await lookup(); } catch(e) {toast.error(e instanceof Error ? e.message : "Unable to find candidate.");} finally {setBusy("");}
  }
  async function act(action:string,id?:string) {
    if (!data) return;
    setBusy(action);
    try {
      const res = await adminFetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,userId:data.candidate.id,courseId,startsAt,endsAt,id})});
      if (action === "preview" && res.ok) {
        if (preview) URL.revokeObjectURL(preview.url);
        setPreview({url:URL.createObjectURL(await res.blob()),key}); return;
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Unable to process certificate.");
      if (action === "download") {window.location.assign(result.url); return;}
      toast.success(result.certificate.delivery === "sent" ? "Certificate issued and emailed." : "Certificate saved. Email delivery can be retried below.");
      await lookup(data.candidate.email);
    } catch(e) {toast.error(e instanceof Error ? e.message : "Please try again.");} finally {setBusy("");}
  }
  const issued = data?.certificates.find(c => c.kind === "course" && c.sourceId === courseId);
  return <div className="mx-auto max-w-5xl space-y-7 px-4 py-8 sm:px-8">
    <header><div className="mb-2 flex items-center gap-2 text-teal-700"><Award size={22}/><span className="text-sm font-semibold">Content</span></div><h1 className="text-3xl font-bold tracking-tight">Issue Certificate</h1><p className="mt-2 text-sm text-slate-600">Preview and issue a course certificate to a candidate. Automatic certificates are issued when access ends or all course videos are completed.</p></header>
    <form onSubmit={search} className="rounded-2xl border bg-white p-5 shadow-sm"><Label htmlFor="candidate-email">Candidate email</Label><div className="mt-2 flex flex-col gap-3 sm:flex-row"><Input id="candidate-email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="candidate@example.com"/><Button disabled={!!busy}><Search size={16}/>Find candidate</Button></div></form>
    {data && <>
      <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-xl font-semibold">{data.candidate.name || "Name missing from profile"}</h2><p className="mt-1 text-sm text-slate-500">{data.candidate.email}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label htmlFor="award-course">Course</Label><select id="award-course" value={courseId} disabled={!!busy} onChange={e=>{setCourseId(e.target.value);const s=data.statuses.find(c=>c.courseId===e.target.value);setStartsAt(s?.startsAt.slice(0,10)||today());setEndsAt(s?.endsAt && s.endsAt < new Date().toISOString()?s.endsAt.slice(0,10):today());}} className="mt-2 h-11 w-full rounded-md border bg-white px-3 text-sm"><option value="">Select a course</option>{data.courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
          <div><Label htmlFor="award-start">Course start date</Label><Input className="mt-2" id="award-start" type="date" value={startsAt} max={endsAt} disabled={!!busy} onChange={e=>setStartsAt(e.target.value)}/></div>
          <div><Label htmlFor="award-end">Course end date</Label><Input className="mt-2" id="award-end" type="date" value={endsAt} min={startsAt} max={today()} disabled={!!busy} onChange={e=>setEndsAt(e.target.value)}/></div>
        </div>
        <p className="mt-4 text-sm text-slate-500">Manual issuance confirms this candidate has earned the certificate. It is saved to their profile and emailed as a PDF.</p>
        <div className="mt-5 flex flex-wrap gap-3"><Button variant="outline" disabled={!!busy || !courseId || !data.candidate.name} onClick={()=>void act("preview")}><Eye size={16}/>Preview certificate</Button><Button disabled={!!busy || !courseId || preview?.key !== key || !!issued} onClick={()=>void act("issue")}>{busy==="issue"?<Loader2 size={16} className="animate-spin"/>:<Award size={16}/>} {issued ? "Already issued" : "Issue and email certificate"}</Button></div>
        {preview?.key === key && <div className="mt-5"><p className="mb-2 text-xs text-slate-500">Preview only — its QR code does not verify a certificate until one is issued.</p><iframe title="Certificate preview" src={preview.url} className="h-[440px] w-full rounded-xl border"/><a href={preview.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-medium text-teal-700 underline">Open preview in a new tab</a></div>}
      </section>
      <section className="rounded-2xl border bg-white p-5 sm:p-6"><h2 className="text-lg font-semibold">Issued certificates</h2>{!data.certificates.length && <p className="mt-3 text-sm text-slate-500">No certificates issued yet.</p>}<div className="divide-y">{data.certificates.map(c=><div key={c.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"><div><h3 className="font-medium">{c.title}</h3><p className="mt-1 text-sm text-slate-500">{c.kind === "mock" ? `Top performer · Rank ${c.rank}` : "Course completion"} · Email {c.delivery}</p></div><div className="flex gap-2"><Button variant="outline" disabled={!!busy} onClick={()=>void act("download",c.id)}><Download size={16}/>PDF</Button>{c.delivery !== "sent" && <Button variant="outline" disabled={!!busy || c.delivery === "sending"} onClick={()=>void act("retry-email",c.id)}><Mail size={16}/>Retry email</Button>}</div></div>)}</div></section>
    </>}
    {!!busy && <p role="status" className="text-sm text-slate-500">{busy === "search" ? "Finding candidate…" : "Processing certificate…"}</p>}
  </div>;
}
