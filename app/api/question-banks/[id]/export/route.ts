import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { createQuestionBankPdf, questionBankPdfFilename, QuestionBankPdfError, type PdfQuestion } from "@/lib/server/questionBankPdf";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminSession(req);
  if (response) return response;
  try {
    const { id } = await params;
    if (!id || id.includes("/") || id.length > 128) return NextResponse.json({ error: "Invalid question bank." }, { status: 400, headers });
    const db = getAdminDb();
    const bank = await db.collection("questionBanks").doc(id).get();
    if (!bank.exists) return NextResponse.json({ error: "Question bank not found." }, { status: 404, headers });
    const snapshot = await db.collection("questions").where("bankId", "==", id).where("isActive", "==", true)
      .orderBy("createdAt", "desc").get();
    const questions = snapshot.docs.map(doc => doc.data() as PdfQuestion);
    const title = String(bank.data()?.title || "Question Bank");
    const pdf = await createQuestionBankPdf(title, questions, { signal: AbortSignal.any([req.signal, AbortSignal.timeout(50_000)]) });
    return new Response(new Uint8Array(pdf), { headers: { ...headers,
      "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${questionBankPdfFilename(title)}"`,
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (error) {
    if (error instanceof QuestionBankPdfError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    return NextResponse.json({ error: "The PDF could not be created. Please try again." }, { status: 500, headers });
  }
}
