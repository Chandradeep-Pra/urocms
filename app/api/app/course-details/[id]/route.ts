import { appBanner } from "@/lib/server/appBanner";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAppUser } from "@/lib/server/appSession";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";
import { readDetails, eligiblePlans } from "@/lib/courseDetails";
import { timetable } from "@/lib/liveClasses";

const json = (data: unknown, status = 200) =>
  NextResponse.json(data, {status, headers: {"Cache-Control":"private, no-store"}});

export async function GET(req: NextRequest, {params}: {params: Promise<{id:string}>}) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  const {id} = await params;
  try {
    const context = await buildAppContentAccessContext(auth.user);
    const course = context.courses.find(c => c.id === id && c.showOnApp);
    if (!course) return json({error:"Course unavailable."},404);
    const db = getAdminDb();
    const [doc,schedule] = await db.getAll(db.collection("courses").doc(id), db.collection("courseSchedules").doc(id));
    if (!doc.get("showOnApp")) return json({error:"Course unavailable."},404);
    const {banner:savedBanner, included, plans:links, testimonialIds} = readDetails(doc.data() ?? {});
    const banner = appBanner(savedBanner);
    const enrolled = context.getCourseAccess(course).allowed;
    const {upcoming} = timetable(schedule.data()?.classes ?? []);
    // This public-facing agenda never includes meeting URLs. Live join uses the member endpoint.
    const classes = upcoming.map(({id,name,startsAt,endsAt}) => ({id,name,startsAt,endsAt}));
    if (enrolled) return json({banner, enrolled, classes});
    const [docs, reviews] = await Promise.all([
      links.length ? db.getAll(...links.map(link=>db.collection("pricingPlans").doc(link.id))) : [],
      testimonialIds.length ? db.getAll(...testimonialIds.map(key => db.collection("testimonials").doc(key))) : [],
    ]);
    const plans = eligiblePlans(links,docs);
    return json({
      banner, included, enrolled, classes,
      plans, plan: plans[0] ?? null,
      testimonials: reviews.filter(d => d.get("isActive") === true).map(d => ({
        id:d.id, name:d.get("candidateName") || d.get("title"), role:d.get("candidateRole") || "",
        quote:d.get("quote") || "", youtubeId:d.get("youtubeId") || "",
      })),
    });
  } catch {
    return json({error:"Unable to load course details."},500);
  }
}
