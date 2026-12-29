import { NextRequest, NextResponse } from "next/server";
import { isAssessmentCategory } from "@/lib/assessmentCategory";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAdminSession } from "@/lib/server/adminAccess";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { response } = await requireAdminSession(req);
  if (response) return response;
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const source = body?.source;
  if ((source !== "quizzes" && source !== "mocks") || !isAssessmentCategory(body?.category)
      || !id || id.includes("/")) {
    return NextResponse.json({ error: "Invalid assessment or category." }, { status: 400 });
  }
  try {
    // Never resubmit scheduling, attempt or course attachment fields for a move.
    await getAdminDb().collection(source).doc(id).update({ category: body.category });
    return NextResponse.json({ success: true });
  } catch (error) {
    const missing = (error as { code?: number })?.code === 5;
    return NextResponse.json({ error: missing ? "Assessment no longer exists." : "Could not move assessment." },
      { status: missing ? 404 : 500 });
  }
}
