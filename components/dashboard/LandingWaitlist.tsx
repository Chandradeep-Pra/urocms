"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Users } from "lucide-react";
import { adminFetch } from "@/lib/client/adminApi";

type Entry = {
  id: string;
  name: string;
  email: string;
  phone: string;
  country: string;
  title: string;
  currentInstitute: string;
  note: string;
  createdAt: string;
};

type Sort = "asc" | "desc";

export default function LandingWaitlist({ entry }: { entry?: string | null }) {
  const [items, setItems] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<Array<string | null>>([null]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [country, setCountry] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [sort, setSort] = useState<Sort>("desc");

  const load = useCallback(async (next: string | null = null, targetPage = 0, selectedCountry = "", dateSort: Sort = "desc") => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (entry) params.set("entry", entry);
      if (next) params.set("cursor", next);
      if (selectedCountry) params.set("country", selectedCountry);
      params.set("sort", dateSort);
      if (!next) params.set("countries", "1");
      const response = await adminFetch(`/api/landing-waitlist?${params}`, { cache: "no-store" });
      const data = await response.json() as { items: Entry[]; total: number; nextCursor: string | null; countries?: string[]; error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to load waitlist.");
      setItems(data.items);
      setTotal(data.total);
      if (data.countries) setCountries(data.countries);
      setCursor(data.nextCursor);
      setPage(targetPage);
      setPageCursors(previous => targetPage === 0 ? [null] : [...previous.slice(0, targetPage), next]);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to load waitlist.");
    } finally {
      setLoading(false);
    }
  }, [entry]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  return <section className="space-y-4" aria-label="Landing page waitlist">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-semibold text-slate-900">Landing page waitlist</h2>
        <p className="text-sm text-slate-500">{total} submissions</p></div>
      <button type="button" disabled={loading} onClick={() => void load(null, 0, country, sort)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"><RefreshCw size={15} />Refresh</button>
    </div>
    {!entry && <div className="flex flex-wrap gap-3 text-sm">
      <label className="flex items-center gap-2 text-slate-600">Country
        <select value={country} disabled={loading} onChange={event => {
          const value = event.target.value;
          setCountry(value); setItems([]); setTotal(0); setPage(0); setCursor(null); setPageCursors([null]);
          void load(null, 0, value, sort);
        }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800">
          <option value="">All countries</option>
          {countries.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-slate-600">Date order
        <select value={sort} disabled={loading} onChange={event => {
          const value = event.target.value as Sort;
          setSort(value); setItems([]); setTotal(0); setPage(0); setCursor(null); setPageCursors([null]);
          void load(null, 0, country, value);
        }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800">
          <option value="desc">Newest first</option><option value="asc">Oldest first</option>
        </select>
      </label>
    </div>}
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error} <button type="button" className="ml-2 font-semibold underline" onClick={() => void load(pageCursors[page], page, country, sort)}>Try again</button></div>}
    {loading && !items.length ? <div role="status" className="flex justify-center py-20"><Loader2 className="animate-spin text-slate-500" /></div>
      : !items.length && !error ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center"><Users className="mx-auto text-slate-300" size={36} /><p className="mt-4 font-semibold text-slate-800">No waitlist submissions yet</p></div> : null}
    {items.length > 0 && <div className="-mx-6 overflow-x-auto border-y border-slate-200 bg-white">
      <table className="w-full text-left text-sm text-slate-700">
        <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
          <tr>{["Name", "Email", "Phone", "Country", "Title", "Current institute", "Note", "Submitted"].map(label => <th key={label} scope="col" className="whitespace-nowrap px-4 py-3">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map(item => <tr key={item.id} className="align-top hover:bg-slate-50">
            <th scope="row" className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">{item.name || "-"}</th>
            <td className="whitespace-nowrap px-4 py-3">{item.email || "-"}</td>
            <td className="whitespace-nowrap px-4 py-3">{item.phone || "-"}</td>
            <td className="whitespace-nowrap px-4 py-3">{item.country || "-"}</td>
            <td className="px-4 py-3">{item.title || "-"}</td>
            <td className="px-4 py-3">{item.currentInstitute || "-"}</td>
            <td className="min-w-40 max-w-xs whitespace-pre-wrap break-words px-4 py-3">{item.note || "-"}</td>
            <td className="whitespace-nowrap px-4 py-3">{Number.isNaN(Date.parse(item.createdAt)) ? "-" : new Date(item.createdAt).toLocaleString()}</td>
          </tr>)}
        </tbody>
      </table>
    </div>}
    {items.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
      <span>Page {page + 1} of {Math.max(1, Math.ceil(total / 25))}</span>
      <div className="flex gap-2">
        <button type="button" disabled={loading || page === 0} onClick={() => void load(pageCursors[page - 1], page - 1, country, sort)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-medium disabled:opacity-50">Previous</button>
        <button type="button" disabled={loading || !cursor} onClick={() => void load(cursor, page + 1, country, sort)} className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-medium disabled:opacity-50">Next</button>
      </div>
    </div>}
  </section>;
}
