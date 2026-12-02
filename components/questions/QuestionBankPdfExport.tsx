"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { adminFetch } from "@/lib/client/adminApi";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const messages = ["Preparing your question paper…", "Including questions, answers and explanations…",
  "Keeping images clear and readable…", "Larger question banks can take a little longer…"];

export default function QuestionBankPdfExport({ bankId, bankTitle, disabled }: { bankId: string; bankTitle: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "creating" | "done" | "error">("idle");
  const [message, setMessage] = useState(0);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const download = useRef<{ url: string; filename: string } | null>(null);
  useEffect(() => {
    if (state !== "creating") return;
    const timer = setInterval(() => setMessage(current => (current + 1) % messages.length), 2400);
    return () => clearInterval(timer);
  }, [state]);
  useEffect(() => () => {
    request.current?.abort();
    if (download.current) URL.revokeObjectURL(download.current.url);
  }, []);

  function saveDownload() {
    if (!download.current) return;
    const link = document.createElement("a");
    link.href = download.current.url;
    link.download = download.current.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function createPdf() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    if (download.current) URL.revokeObjectURL(download.current.url);
    download.current = null;
    setMessage(0); setError(""); setState("creating");
    try {
      const response = await adminFetch(`/api/question-banks/${encodeURIComponent(bankId)}/export`, { signal: controller.signal });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || "The PDF could not be created. Please try again.");
      }
      if (!response.headers.get("content-type")?.includes("application/pdf")) throw new Error("The PDF could not be created. Please try again.");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") || "")?.[1] || "question-bank.pdf";
      download.current = { url: URL.createObjectURL(blob), filename };
      saveDownload();
      setState("done");
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "The PDF could not be created. Please try again.");
        setState("error");
      }
    } finally { if (request.current === controller) request.current = null; }
  }

  function close() {
    request.current?.abort(); request.current = null;
    if (download.current) URL.revokeObjectURL(download.current.url);
    download.current = null;
    setState("idle");
  }

  return <>
    <Button type="button" variant="outline" disabled={disabled || state === "creating"} onClick={() => void createPdf()}>
      <Download className="h-4 w-4" />Export to PDF
    </Button>
    <Dialog open={state !== "idle"} onOpenChange={open => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
            {state === "creating" ? <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin motion-reduce:animate-none" /> : <FileText aria-hidden="true" className="h-6 w-6" />}
          </div>
          <DialogTitle>{state === "creating" ? "Creating PDF" : state === "done" ? "Your PDF is ready" : "PDF could not be created"}</DialogTitle>
          <DialogDescription className="break-words">{bankTitle}</DialogDescription>
        </DialogHeader>
        {state === "creating" ? <>
          <p role="status" aria-live="polite" className="text-sm text-slate-600">{messages[message]}</p>
          <p className="text-xs leading-5 text-slate-500">Your PDF will download automatically when it is ready.</p>
          <div className="flex justify-end"><Button variant="outline" onClick={close}>Cancel</Button></div>
        </> : state === "error" ? <>
          <p role="alert" className="text-sm leading-6 text-red-700">{error}</p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={close}>Close</Button><Button onClick={() => void createPdf()}>Retry</Button></div>
        </> : <>
          <p role="status" className="text-sm text-slate-600">The download has started. If it did not appear, download it again below.</p>
          <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={close}>Done</Button><Button onClick={saveDownload}><Download className="h-4 w-4" />Download again</Button></div>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
