"use client";

import { ukDay } from "@/lib/courseExpiry";
import { Plus, Search, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/dashboard/shared/ConfirmDialog";
import type { Course, CourseMemberUser } from "./types";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
function formatDate(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : "Not recorded";
}

export function CourseMemberPicker({
  course, memberCatalog, memberSearch, onSearchChange, onToggleMember, onSaveExpiry, saving,
}: {
  course: Course;
  memberCatalog: CourseMemberUser[];
  memberSearch: string;
  onSearchChange: (value: string) => void;
  onToggleMember: (userId: string, date?: string) => void;
  onSaveExpiry: (userId: string, date: string | null, start?: string) => Promise<boolean>;
  saving: boolean;
}) {
  const today = ukDay();
  const query = memberSearch.trim().toLowerCase();
  const assigned = new Set(course.memberUserIds || []);
  const profiles = new Map(memberCatalog.map(user => [user.id, user]));
  const details = new Map(course.memberUsers?.map(user => [user.id, user]));
  const enrolled = new Set([...assigned, ...memberCatalog.filter(user => user.period).map(user => user.id)]);
  const matches = query ? memberCatalog.filter(user =>
    !enrolled.has(user.id) && [user.name, user.email].some(value => value?.toLowerCase().includes(query))
  ).slice(0, 10) : [];
  const rows = Array.from(enrolled, id => {
    const profile = profiles.get(id);
    const member = details.get(id);
    const direct = assigned.has(id);
    return {
      id, direct, name: profile?.name || member?.name || "Name unavailable",
      email: profile?.email || member?.email || id,
      start: profile?.period?.startsAt ?? member?.startsAt,
      directStart: member?.startsAt,
      end: profile?.period?.endsAt,
      paid: !!profile?.period,
      expiresOn: member?.expiresOn,
      expired: !!member?.expiresOn && member.expiresOn < today,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const visible = rows.filter(row => [row.name, row.email].some(v => v.toLowerCase().includes(query)));

  return (
    <Card className="gap-0 overflow-hidden border-slate-200 py-0 shadow-sm">
      <CardContent className="p-0">
        <div className="space-y-4 p-4">
          <h2 className="text-xl font-semibold text-slate-900">Course Members</h2>
          <p className="text-sm text-slate-500">Direct access runs through the selected date in UK time. Leave the date blank for no expiry. Plan dates stay unchanged.</p>
          <div className="relative">
            <Search className="absolute top-3 left-4 size-4 text-slate-400" />
            <Input type="search" aria-label="Find or add a member" className="h-10 rounded-xl pl-10"
              value={memberSearch} onChange={event => onSearchChange(event.target.value)}
              placeholder="Search by name or email to find or add a member" />
          </div>
          {query && (
            <div className="max-h-60 divide-y overflow-auto rounded-xl border bg-slate-50" aria-live="polite">
              {!matches.length && <p className="p-3 text-sm text-slate-500">
                {visible.length ? "Matching students are already enrolled." : "No matching users."}
              </p>}
              {matches.map(user => (
                <div key={user.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{user.name || user.email}</p>
                    <p className="text-xs text-slate-500">{user.email}</p>
                  </div>
                  <form className="flex items-center gap-3" onSubmit={event => {
                    event.preventDefault();
                    const date = String(new FormData(event.currentTarget).get("expiry") || "");
                    onToggleMember(user.id, date || undefined);
                  }}>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      Expiry (optional)
                      <Input type="date" name="expiry" min={today} max="2099-12-31" className="w-auto bg-white" />
                    </label>
                    <Button type="submit" size="sm" disabled={saving} className="rounded-full bg-teal-700 text-white hover:bg-teal-800"
                      aria-label={"Add " + user.email}>
                      <Plus /> Add
                    </Button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="max-h-[440px] overflow-auto">
          <table className="w-full text-left text-sm text-slate-600">
            <caption className="sr-only">Enrolled students</caption>
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-600">
              <tr>
                {["Name", "Email", "Course start date", "Course end date", "Access"].map(label =>
                  <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">{label}</th>
                )}
                <th scope="col" className="sr-only">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map(row => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <th scope="row" className="px-4 py-4 font-medium text-slate-900">{row.name}</th>
                  <td className="px-4 py-4">{row.email}</td>
                  <td className="whitespace-nowrap px-4 py-4 tabular-nums">{formatDate(row.start)}</td>
                  <td className="whitespace-nowrap px-4 py-4 tabular-nums">
                    {row.paid && <div>{row.direct && "Plan - "}{formatDate(row.end)}</div>}
                    {row.direct && (
                      <details key={row.expiresOn || "open"}>
                        <summary className="cursor-pointer text-teal-800 hover:underline">
                          {row.paid && "Direct - "}
                          {row.expiresOn ? formatDate(row.expiresOn + "T12:00:00Z") : "No expiry"}
                          <span className="ml-2 text-xs font-medium">{row.expired ? "Renew" : "Edit"}</span>
                        </summary>
                        <form className="mt-2 space-y-2" onSubmit={async event => {
                          event.preventDefault();
                          const form = event.currentTarget;
                          const date = String(new FormData(form).get("expiry") || "");
                          const start = String(new FormData(form).get("start") || "");
                          if (await onSaveExpiry(row.id, date || null, start || undefined)) form.closest("details")?.removeAttribute("open");
                        }}>
                          {!row.directStart && !row.expired && (
                            <label className="block text-xs text-slate-600">
                              Verified direct start (optional)
                              <Input type="date" name="start" max={today} />
                            </label>
                          )}
                          <span className="block text-xs text-slate-600">Direct expiry (optional)</span>
                          <Input type="date" name="expiry" aria-label={"Direct expiry for " + row.email}
                            defaultValue={row.expired ? "" : row.expiresOn || ""} min={today} max="2099-12-31" />
                          <div className="flex gap-2">
                            <Button type="submit" size="sm" disabled={saving}>Save</Button>
                            <Button type="button" size="sm" variant="ghost" onClick={event => {
                              event.currentTarget.form?.reset();
                              event.currentTarget.closest("details")?.removeAttribute("open");
                            }}>Cancel</Button>
                          </div>
                        </form>
                      </details>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <span className="whitespace-nowrap rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                      {row.expired ? row.paid ? "Plan" : "Expired" : row.direct ? row.paid ? "Direct + plan" : "Direct" : "Plan"}
                    </span>
                    {row.expired && row.paid && <p className="mt-1 text-xs text-slate-500">Direct access expired</p>}
                  </td>
                  <td className="pr-5 text-right">
                    {row.direct && <ConfirmDialog title="Remove course member?" destructive confirmLabel="Remove member"
                      description={"Remove direct access and section grants for " + row.email + "?" +
                        (row.paid ? " Their plan access will remain active." : "")}
                      onConfirm={() => onToggleMember(row.id)}
                      trigger={<Button variant="ghost" size="icon" disabled={saving}
                        aria-label={"Remove " + row.email} className="text-slate-400 hover:text-rose-600">
                        <UserMinus />
                      </Button>} />}
                  </td>
                </tr>
              ))}
              {!visible.length && <tr><td colSpan={6} className="p-7 text-center text-slate-500">
                {query ? "No matching enrolled students." : "No students enrolled yet. Search above to add someone."}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
