"use client";

import type { AdminMockAttemptRow } from "@/lib/server/mockAttemptTracking";
import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "@/lib/client/adminApi";
import { toast } from "sonner";
import { Award, Check, Loader2 } from "lucide-react";
import { Tooltip } from "radix-ui";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function formatTime(seconds: number) {
  const rounded = Math.floor(seconds);
  return `${Math.floor(rounded / 60)}m ${rounded % 60}s`;
}

type Winner = {
  email: string;
  rank: number;
  linked: boolean;
  issued: boolean;
  delivery: string | null;
};
export default function MockAttemptsTable({
  rows,
  mockId,
  endTime,
}: {
  rows: AdminMockAttemptRow[];
  mockId: string;
  endTime?: string;
}) {
  const [winners, setWinners] = useState<Winner[]>([]);
  const [busy, setBusy] = useState("");
  const url = `/api/mocks/${encodeURIComponent(mockId)}/certificates`;
  const load = useCallback(async () => {
    if (!endTime || Date.parse(endTime) > Date.now()) return;
    const response = await adminFetch(url);
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || "Unable to load award eligibility.");
    setWinners(data.winners);
  }, [url, endTime]);
  useEffect(() => {
    void load().catch((e) => toast.error(e.message));
    const untilEnd = endTime ? Date.parse(endTime) - Date.now() : NaN;
    if (!Number.isFinite(untilEnd) || untilEnd <= 0) return;
    const timer = window.setTimeout(() => void load().catch((e) => toast.error(e.message)), Math.min(untilEnd + 1000, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [load, endTime]);
  async function issue(email: string) {
    setBusy(email);
    try {
      const response = await adminFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to issue certificate.");
      toast.success(
        data.certificate.delivery === "sent"
          ? "Certificate issued and emailed."
          : "Certificate saved to the candidate’s profile.",
      );
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy("");
    }
  }
  const byEmail = new Map(winners.map((w) => [w.email, w]));
  const winnerFor = (row: AdminMockAttemptRow) =>
    byEmail.get((row.candidate.email || "").trim().toLowerCase());
  const ordered = [...rows].sort(
    (a, b) => (winnerFor(a)?.rank ?? 4) - (winnerFor(b)?.rank ?? 4),
  );
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-zinc-200">
      <Table className="min-w-[760px]" aria-label="Student mock attempts">
        <TableHeader>
          <TableRow className="bg-zinc-50">
            <TableHead className="px-4">Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Marks</TableHead>
            <TableHead>Time spent</TableHead>
            <TableHead className="pr-4 text-right">Total attempts</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.length ? (
            ordered.map((row) => {
              const winner = winnerFor(row);
              return (
                <TableRow key={row.candidate.email || row.candidate.name}>
                  <TableCell className="px-4 font-medium">
                    {row.candidate.name}
                    {winner && (
                      <Tooltip.Provider delayDuration={150}>
                        <Tooltip.Root>
                          <Tooltip.Trigger asChild>
                            <button
                              type="button"
                              aria-label={winner.issued && winner.delivery === "sent" ? "Top performer certificate issued" : !winner.linked ? "Candidate profile required" : winner.issued ? "Retry certificate email" : "Issue top performer certificate"}
                              aria-disabled={!!busy || !winner.linked || (winner.issued && winner.delivery === "sent")}
                              onClick={() => {
                                if (!busy && winner.linked && !(winner.issued && winner.delivery === "sent")) void issue(winner.email);
                              }}
                              className="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-300 bg-amber-50 align-middle text-amber-800 transition hover:border-amber-500 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600 aria-disabled:opacity-60"
                            >
                              {busy === winner.email ? <Loader2 size={17} className="animate-spin" aria-hidden="true"/> : winner.issued && winner.delivery === "sent" ? <Check size={17} aria-hidden="true"/> : <Award size={17} aria-hidden="true"/>}
                            </button>
                          </Tooltip.Trigger>
                          <Tooltip.Portal>
                            <Tooltip.Content side="top" sideOffset={6} className="z-[150] rounded-full bg-slate-900 px-3 py-2 text-xs font-medium text-white shadow-lg">
                              {winner.issued && winner.delivery === "sent" ? "Top performer certificate issued" : !winner.linked ? "Candidate profile required" : winner.issued ? "Retry certificate email" : "Issue top performer certificate"}
                            </Tooltip.Content>
                          </Tooltip.Portal>
                        </Tooltip.Root>
                      </Tooltip.Provider>
                    )}
                  </TableCell>
                  <TableCell>{row.candidate.email || "Not recorded"}</TableCell>
                  <TableCell>{row.marks}</TableCell>
                  <TableCell>
                    {row.timeTakenSeconds === null ? (
                      "Not recorded"
                    ) : (
                      <>
                        <span>{formatTime(row.timeTakenSeconds)}</span>
                        {row.timedAttempts < row.totalAttempts ? (
                          <span className="mt-1 block text-xs text-zinc-500">
                            {row.timedAttempts} of {row.totalAttempts} attempts
                            timed
                          </span>
                        ) : null}
                      </>
                    )}
                  </TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {row.totalAttempts}
                  </TableCell>
                </TableRow>
              );
            })
          ) : (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-zinc-500">
                No attempts recorded yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
