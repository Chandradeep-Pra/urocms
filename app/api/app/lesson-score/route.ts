import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAppUser } from "@/lib/server/appSession";
import { getQuizAttemptsCollection } from "@/lib/server/candidateProgress";

export async function GET(req: NextRequest) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  const params = new URL(req.url).searchParams;
  const id = params.get("id");
  const kind = params.get("kind");
  if (!id || id.includes("/") || (kind !== "mock" && kind !== "quiz")) {
    return NextResponse.json({error:"Invalid test"}, {status:400});
  }
  const uid = auth.user.uid;
  // Ranking uses the first attempt. Submissions include subsequent runs.
  const query = kind === "mock"
    ? getAdminDb().collection("mocks").doc(id).collection("submissions").where("candidate.uid", "==", uid)
    : getQuizAttemptsCollection(uid).where("quizId", "==", id);
  const field = kind === "mock" ? "marks" : "score";
  const snapshot = await query.select("submittedAt", field, "totalQuestions").get();
  const latest = snapshot.docs.sort((a,b) =>
    String(b.get("submittedAt")).localeCompare(String(a.get("submittedAt"))))[0];
  return NextResponse.json({
    score: latest?.get(field) ?? null,
    total: kind === "mock" ? latest?.get("totalQuestions") ?? null : null,
  }, {headers:{"Cache-Control":"private, no-store"}});
}
