import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";
import {
  averageWithNext,
  getQuizAttemptsCollection,
  toPercent,
  toPositiveNumber,
  updateUserStats,
} from "@/lib/server/candidateProgress";
import { requireAppUser, tierLockedResponse } from "@/lib/server/appSession";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const body = await req.json();
    const quizDoc = await getAdminDb().collection("quizzes").doc(id).get();

    if (!quizDoc.exists) {
      return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
    }

    const quizData = quizDoc.data() ?? {};
    const quizType = String(quizData.type ?? "chapter");
    const accessContext = await buildAppContentAccessContext(auth.user);
    const access = accessContext.getQuizAccess({
      id,
      bankIds: Array.isArray(quizData.bankIds) ? quizData.bankIds : [],
      type: quizType,
    });

    if (!access.allowed) {
      return tierLockedResponse({
        feature: quizType === "chapter" ? "chapter-quiz" : quizType,
        tier: auth.user.tier,
        requiredTier: "paid",
        reason: access.reason ?? "Locked",
      });
    }

    const score = toPositiveNumber(body?.score);
    const correctCount = toPositiveNumber(body?.correctCount);
    const totalQuestions = toPositiveNumber(body?.totalQuestions);
    const timeTakenSeconds = toPositiveNumber(body?.timeTakenSeconds);
    const percent =
      totalQuestions > 0 ? toPercent(correctCount || score, totalQuestions) : null;
    const submittedAt = new Date().toISOString();

    const attempt = getQuizAttemptsCollection(auth.user.uid).doc();
    const eligible = access.mode === "full" && quizData.isActive === true &&
      Number.isSafeInteger(totalQuestions) && totalQuestions > 0 &&
      Number.isSafeInteger(correctCount) && correctCount <= totalQuestions &&
      score === Math.round(correctCount * 100 / totalQuestions) &&
      !["urologoics.org@gmail.com", "chandradeepp611@gmail.com", "ankitgoel042@gmail.com"].includes(auth.user.email?.trim().toLowerCase() ?? "");
    const saveAttempt = (data: Record<string, unknown>) => {
      if (!eligible) return attempt.set(data);
      const first = quizDoc.ref.collection("firstQuizScores").doc(auth.user.uid);
      return getAdminDb().runTransaction(async tx => {
        const existing = await tx.get(first);
        if (!existing.exists) tx.create(first, { score, submittedAt });
        tx.set(attempt, data);
      });
    };

    await Promise.all([
      saveAttempt({
        quizId: id,
        quizTitle: String(quizData.title || "").trim() || null,
        quizDescription: String(quizData.description || "").trim() || null,
        type: quizType,
        score,
        correctCount: correctCount || null,
        totalQuestions: totalQuestions || null,
        percent,
        timeTakenSeconds: timeTakenSeconds || null,
        submittedAt,
      }),
      updateUserStats(auth.user.uid, (current) => ({
        quizzesAttempted: current.quizzesAttempted + 1,
        averageQuizScore: averageWithNext(
          current.averageQuizScore,
          current.quizzesAttempted,
          score
        ),
        lastActivityAt: submittedAt,
      })),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Quiz attempt submit error:", error);
    return NextResponse.json({ error: "Failed to submit quiz attempt" }, { status: 500 });
  }
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  const { id } = await context.params;
  const quiz = await getAdminDb().collection("quizzes").doc(id).get();
  const data = quiz.data();
  if (!data?.isActive) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
  const access = (await buildAppContentAccessContext(auth.user)).getQuizAccess({
    id, type: String(data.type ?? "chapter"), bankIds: Array.isArray(data.bankIds) ? data.bankIds : [],
  });
  if (!access.allowed || access.mode !== "full") {
    return NextResponse.json({ error: "Full test access required" }, { status: 403 });
  }
  const scores = await quiz.ref.collection("firstQuizScores").get();
  const results = scores.docs.map(doc => ({
    mine: doc.id === auth.user.uid, marks: Number(doc.get("score")), submittedAt: String(doc.get("submittedAt")),
  })).sort((a, b) => b.marks - a.marks || a.submittedAt.localeCompare(b.submittedAt))
    .map((row, index) => ({
      ...row, rank: index + 1, maxMarks: 100, name: "Candidate " + (index + 1),
      userImage: null, uid: null, email: "", attended: "",
    }));
  return NextResponse.json({ title: data.title, results }, { headers: { "Cache-Control": "private, no-store" } });
}
