import { NextRequest, NextResponse } from "next/server";
import { requireAppUser } from "@/lib/server/appSession";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { timetable, type LiveClass } from "@/lib/liveClasses";

export async function GET(req: NextRequest) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;
  const headers = { "Cache-Control":"private, no-store" };
  try {
    const { courses, entitlements } = await buildAppContentAccessContext(user);
    // Free catalogue visibility and individual content purchases don't confer live enrolment.
    const enrolled = courses.filter(c => {
      if (user.tier === "guest" || !c.showOnApp) return false;
      if (entitlements.courses.includes(c.id)) return true;
      const grant = c.memberAccessGrants.find(g => g.userId === user.uid);
      if (grant) return grant.sectionGrants.some(({sectionId}: {sectionId: string}) =>
        c.sections.some(s => s?.id === sectionId));
      return c.memberUserIds.includes(user.uid) || user.activeCourseIds.some(id => id === c.id);
    });
    const db = getAdminDb();
    const docs = enrolled.length ? await db.getAll(...enrolled.map(c => db.collection("courseSchedules").doc(c.id))) : [];
    const now = new Date();
    const todayByCourse: Record<string, LiveClass> = {};
    const classes = docs.flatMap((doc,index) => {
      const { upcoming, today } = timetable(doc.data()?.classes ?? [], now);
      const batchName = enrolled[index].title;
      if (today) todayByCourse[doc.id] = today;
      return upcoming.map(c => ({ ...c, batchName, courseId:doc.id }));
    }).sort((a,b) => a.startsAt.localeCompare(b.startsAt));
    return NextResponse.json({ classes, todayByCourse }, { headers });
  } catch {
    return NextResponse.json({ error:"Could not load schedule" }, {status:500, headers});
  }
}
