"use client";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/client/adminApi";
import { Button } from "@/components/ui/button";
export default function ExportTestPdf({id,kind="quizzes"}:{id:string;kind?:"quizzes"|"mocks"}) {
  const [busy,setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const res=await adminFetch(`/api/${kind}/${encodeURIComponent(id)}/export`);
      if (!res.ok) {const data=await res.json();throw new Error(data.error || "Unable to export test.");}
      const url=URL.createObjectURL(await res.blob());
      const a=document.createElement("a");a.href=url;
      a.download=res.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] || "urologics-test.pdf";
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e) {toast.error(e instanceof Error ? e.message : "Unable to export test.");} finally {setBusy(false);}
  }
  return <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void download()}>{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Download className="h-4 w-4"/>}{busy ? "Exporting…" : "Export as PDF"}</Button>;
}
