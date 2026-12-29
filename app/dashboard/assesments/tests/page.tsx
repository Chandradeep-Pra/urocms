"use client";

import { useEffect, useRef, useState } from "react";
import { Edit, Clock, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import ExportTestPdf from "@/components/dashboard/ExportTestPdf";
import QuizBuilderPage from "@/components/dashboard/QuizBuilder";
import { AssessmentMenu } from "@/components/dashboard/AssessmentMenu";
import { adminFetch } from "@/lib/client/adminApi";
import { useAssessmentGroups } from "@/components/dashboard/AssessmentPills";

interface Quiz {
  id: string;
  title: string;
  description?: string;
  type?: string;
  category?: string;
  durationMinutes: number;
  bankIds: string[];
  questionIds?: string[];
  createdAt?: FirestoreTimestamp | string | Date | null;
}

type FirestoreTimestamp = {
  _seconds?: number;
  seconds?: number;
  toDate?: () => Date;
};

const MockTestsPage = () => {
  const [tests, setTests] = useState<Quiz[]>([]);
  const { visible, pills } = useAssessmentGroups(tests);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);

  /* ───────── LOAD QUIZZES ───────── */

  useEffect(() => {
    loadQuizzes();
  }, []);

  const loadQuizzes = async () => {
    try {
      setLoading(true);
      const res = await adminFetch("/api/quizzes");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Failed to load quizzes");
      }

      setTests(data.quizzes || []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load quizzes");
    } finally {
      setLoading(false);
    }
  };

  /* ───────── DELETE QUIZ ───────── */

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      const res = await adminFetch(`/api/quizzes/${deleteId}`, {
        method: "DELETE",
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(data?.error || "Failed to delete quiz");
      }

      setTests((prev) =>
        prev.filter((quiz) => quiz.id !== deleteId)
      );

      toast.success("Quiz deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete quiz");
    } finally {
      setDeleteId(null);
    }
  };

  const handleEdit = async (test: Quiz) => {
    try {
      setEditingId(test.id);

      const res = await adminFetch(`/api/quizzes/${test.id}`);
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(data?.error || "Failed to load quiz for editing");
      }

      setEditingQuiz(data?.quiz || test);

      requestAnimationFrame(() => {
        editorRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });

      toast.info(`Editing ${test.title}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to edit quiz");
    } finally {
      setEditingId(null);
    }
  };

  /* ───────── FORMAT DATE ───────── */

  const formatDate = (timestamp?: FirestoreTimestamp | string | Date | null) => {
    if (!timestamp) return "-";

    if (timestamp instanceof Date) {
      return timestamp.toISOString().split("T")[0];
    }

    if (typeof timestamp === "string") {
      const date = new Date(timestamp);
      return Number.isNaN(date.getTime()) ? "-" : date.toISOString().split("T")[0];
    }

    if (typeof timestamp.toDate === "function") {
      return timestamp.toDate().toISOString().split("T")[0];
    }

    const seconds = timestamp._seconds ?? timestamp.seconds;
    if (typeof seconds === "number") {
      return new Date(seconds * 1000).toISOString().split("T")[0];
    }

    return "-";
  };

  /* ───────── UI ───────── */

  return (
    <div className="space-y-8">

      {/* QUIZ BUILDER */}
      <div ref={editorRef} className="scroll-mt-24">
        <QuizBuilderPage
          initialQuiz={editingQuiz}
          onSaved={async () => {
            await loadQuizzes();
            setEditingQuiz(null);
          }}
          onCancelEdit={() => setEditingQuiz(null)}
        />
      </div>

      {pills}

      {/* LIST */}
      {loading ? (
        <p className="text-sm text-muted-foreground">
          Loading quizzes...
        </p>
      ) : !visible.length ? (
        <p role="status" className="py-8 text-center text-sm text-muted-foreground">No tests in this group.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {visible.map((test) => (
            <Card
              key={test.id}
              className="shadow-sm hover:shadow-md transition-shadow"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-semibold">
                      {test.title}
                    </h3>

                    <div className="mt-2 flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <FileText className="h-4 w-4" />
                        {test.bankIds?.length || 0} banks
                      </span>

                      <span className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        {test.durationMinutes} min
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-muted-foreground">
                      Created: {formatDate(test.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      disabled={editingId === test.id}
                      onClick={() => handleEdit(test)}
                      title="Edit quiz"
                    >
                      <Edit className="h-4 w-4" />
                    </Button>

                    <AssessmentMenu
                      item={test}
                      source="quizzes"
                      onDelete={() => setDeleteId(test.id)}
                      onMoved={category => setTests(prev => prev.map(row =>
                        row.id === test.id ? { ...row, category } : row
                      ))}
                    />
                  </div>
                </div>
                <div className="mt-4"><ExportTestPdf id={test.id}/></div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* DELETE CONFIRM */}
      <AlertDialog
        open={!!deleteId}
        onOpenChange={() => setDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete Quiz
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel>
              Cancel
            </AlertDialogCancel>

            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MockTestsPage;
