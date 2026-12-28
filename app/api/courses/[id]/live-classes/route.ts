import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { ScheduleError, validateSchedule } from "@/lib/liveClasses";

type Context = { params: Promise<{ id: string }> };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control":"private, no-store" } });

async function handle(req: NextRequest, { params }: Context) {
  const { response } = await requireAdminSession(req);
  if (response) return response;
  const { id } = await params;
  try {
    const db = getAdminDb();
    const schedule = db.collection("courseSchedules").doc(id);
    const course = db.collection("courses").doc(id);
    const body = req.method === "PUT" ? await req.json() : null;
    const classes = req.method === "PUT" ? validateSchedule(body?.classes) : null;
    return await db.runTransaction(async tx => {
      const [batch, saved] = await tx.getAll(course, schedule);
      if (!batch.exists) return json({error:"Course not found"}, 404);
      const revision = saved.data()?.revision ?? 0;
      if (!classes) return json({ revision, classes:saved.data()?.classes ?? [] });
      if (body.revision !== revision) return json({error:"Schedule changed in another tab. Reload before editing."},409);
      const next = { revision:revision+1, classes };
      if (Buffer.byteLength(JSON.stringify(next)) > 900000) return json({error:"Schedule too large. Shorten meeting links."},400);
      tx.set(schedule, next);
      return json(next);
    });
  } catch (error) {
    if (error instanceof ScheduleError) return json({error:error.message},400);
    return json({error:"Could not access the course timetable."},500);
  }
}
export { handle as GET, handle as PUT };
