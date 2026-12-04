"use client";

import type { AdminMockAttemptRow } from "@/lib/server/mockAttemptTracking";
import { useCallback, useEffect, useState } from "react";
import { adminFetch } from "@/lib/client/adminApi";
import { toast } from "sonner";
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
  }, [load]);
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
                      <button
                        type="button"
                        disabled={
                          !!busy ||
                          !winner.linked ||
                          (winner.issued && winner.delivery === "sent")
                        }
                        onClick={() => void issue(winner.email)}
                        className="ml-2 rounded-full border border-amber-400 bg-amber-50 px-3 py-1 text-xs text-amber-950 disabled:opacity-70"
                      >
                        #{winner.rank} ·{" "}
                        {busy === winner.email
                          ? "Sending…"
                          : !winner.linked
                            ? "Profile required"
                            : winner.issued
                              ? winner.delivery === "sent"
                                ? "Issued"
                                : "Retry email"
                              : "Issue certificate"}
                      </button>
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
