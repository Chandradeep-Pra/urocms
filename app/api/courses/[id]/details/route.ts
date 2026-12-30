import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { courseOptions } from "@/lib/server/courseDetails";
import { readDetails, validateDetails } from "@/lib/courseDetails";

const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });

async function handle(req: NextRequest, context: { params: Promise<{id: string}> }) {
  const { response } = await requireAdminSession(req);
  if (response) return response;
  const { id } = await context.params;
  const conflict = () => json({ error: "Course changed. Reload before saving." }, 409);
  try {
    const doc = await getAdminDb().collection("courses").doc(id).get();
    const course = doc.data();
    if (!course) return json({ error: "Course not found." }, 404);
    const revision = Number(course.membershipRevision || 0);
    const options = await courseOptions(id, course.sections ?? []);
    if (req.method === "GET") return json({ options, details: readDetails(course), revision });

    const body = await req.json().catch(() => null);
    if (body?.revision !== revision) return conflict();
    const details = validateDetails(body.details, options);
    if (!details) return json({ error: "Check the description and remove any unavailable selections." }, 400);
    const { description, ...courseDetails } = details;
    await doc.ref.update({
      description, courseDetails, membershipRevision: revision + 1, updatedAt: FieldValue.serverTimestamp(),
    }, { lastUpdateTime: doc.updateTime! });
    return json({ details, revision: revision + 1 });
  } catch (error) {
    if ((error as {code?: number})?.code === 9) return conflict();
    return json({error: "Could not access course details."}, 500);
  }
}

export { handle as GET, handle as PUT };
