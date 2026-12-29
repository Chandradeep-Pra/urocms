"use client";

import { useState } from "react";
import { EllipsisVertical, FolderInput, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/client/adminApi";
import { assessmentCategory, assessmentLabels, type AssessmentCategory } from "@/lib/assessmentCategory";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function AssessmentMenu({ item, source, disabled, onMoved, onDelete }: {
  item: { id: string; title: string; type?: string; category?: string };
  source: "quizzes" | "mocks";
  disabled?: boolean;
  onMoved: (category: AssessmentCategory) => void;
  onDelete: () => void;
}) {
  const [moving, setMoving] = useState(false);
  const current = assessmentCategory(item);
  const targets = (Object.keys(assessmentLabels) as AssessmentCategory[]).filter(key => key !== current);

  async function move(category: AssessmentCategory) {
    setMoving(true);
    const label = assessmentLabels[category];
    const id = toast.loading("Moving to " + label + "…");
    try {
      const res = await adminFetch("/api/assessments/" + encodeURIComponent(item.id) + "/category", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source, category }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Could not move assessment.");
      onMoved(category);
      toast.success("Moved to " + label, { id });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Move failed", { id });
    } finally {
      setMoving(false);
    }
  }

  return (
    <div onClick={event => event.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 rounded-full text-muted-foreground"
            disabled={disabled || moving} aria-label={"Actions for " + item.title}>
            {moving ? <LoaderCircle className="animate-spin" /> : <EllipsisVertical />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuSub>
            <DropdownMenuSubTrigger><FolderInput className="mr-2 size-4" />Move to</DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent className="w-40">
                {targets.map(key => (
                  <DropdownMenuItem key={key} onSelect={() => void move(key)}>
                    {assessmentLabels[key]}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDelete}><Trash2 />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
