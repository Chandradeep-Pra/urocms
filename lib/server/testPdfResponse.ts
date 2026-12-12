import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAdminSession } from "./adminAccess";
import { createQuestionBankPdf, questionBankPdfFilename, QuestionBankPdfError } from "./questionBankPdf";
import { loadTestQuestions } from "./testQuestions";

export async function testPdfResponse(req: NextRequest, id: string, kind: "quiz" | "mock") {
  const {response} = await requireAdminSession(req);
  if (response) return response;
  const headers = {"Cache-Control":"private, no-store"};
  if (!id || id.includes("/") || id.length>512) return NextResponse.json({error:"Invalid test."},{status:400,headers});
  try {
    const db = getAdminDb();
    const source = await db.collection(kind === "quiz" ? "quizzes" : "mocks").doc(id).get();
    if (!source.exists) return NextResponse.json({error:"Test not found."},{status:404,headers});
    const quiz = kind === "quiz" ? source : await db.collection("quizzes").doc(String(source.get("quizId"))).get();
    if (!quiz.exists) return NextResponse.json({error:"Linked test not found."},{status:404,headers});
    let questions;
    try { questions = await loadTestQuestions(quiz.data()!,true); }
    catch { return NextResponse.json({error:"The test questions could not be loaded. Check its selections and retry."},{status:422,headers}); }
    if (!questions.length) return NextResponse.json({error:"This test has no questions to export."},{status:400,headers});
    const title = String(source.get("title") || quiz.get("title") || "Test");
    const pdf = await createQuestionBankPdf(title,questions,{signal:AbortSignal.any([req.signal,AbortSignal.timeout(50_000)])});
    return new Response(new Uint8Array(pdf),{headers:{...headers,"Content-Type":"application/pdf","Content-Disposition":`attachment; filename="${questionBankPdfFilename(title)}"`,"X-Content-Type-Options":"nosniff"}});
  } catch(error) {
    return NextResponse.json({error:error instanceof QuestionBankPdfError ? error.message : "Unable to export this test. Please try again."},{status:error instanceof QuestionBankPdfError ? error.status : 500,headers});
  }
}
