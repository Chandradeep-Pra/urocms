import { appBanner } from "@/lib/server/appBanner";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { readDetails, eligiblePlans } from "@/lib/courseDetails";
import { requireAppUser } from "@/lib/server/appSession";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";

const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: {"Cache-Control":"private, no-store"},
});

// The web library addresses lessons by video ID, not by the CMS course ID.
export async function GET(req: NextRequest, {params}: {params:Promise<{id:string}>}) {
  const {id} = await params;
  if (!id || id.includes("/")) return json({error:"Invalid lesson"},400);
  try {
    const db = getAdminDb();
    const video = await db.collection("videoItems").doc(id).get();
    if (!video.exists) return json({error:"Lesson unavailable"},404);
    const sectionId = String(video.get("sectionId") || "");
    if (req.headers.has("authorization")) {
      const auth = await requireAppUser(req);
      if ("response" in auth) return auth.response;
      const ctx = await buildAppContentAccessContext(auth.user);
      const access = ctx.getVideoAccess({id,sectionId,accessTier:video.get("accessTier"),
        effectiveAccessTier:video.get("effectiveAccessTier")});
      if (access.mode === "full") return json({tests:ctx.videoTestKeys(id,sectionId)});
    }

    const snapshot = await db.collection("courses").where("showOnApp","==",true)
      .select("title","description","sortOrder","sections","courseDetails").get();
    const matches = snapshot.docs.flatMap(doc => {
      const data = doc.data();
      const ids = (data.sections ?? []).flatMap((section:{contentType:string;linkedContentIds:string[]}) =>
        section.contentType === "videos" ? section.linkedContentIds ?? [] : []);
      if (!ids.includes(id) && !(sectionId && ids.includes(sectionId))) return [];
      return [{doc, direct:ids.includes(id), order:Number(data.sortOrder ?? Number.MAX_SAFE_INTEGER)}];
    }).sort((a,b)=>Number(b.direct)-Number(a.direct) || a.order-b.order || a.doc.id.localeCompare(b.doc.id));
    const course = matches[0]?.doc;
    if (!course) return json({course:null});
    const {description,included,banner:savedBanner,plans:links} = readDetails(course.data());
    const banner = appBanner(savedBanner);
    const docs=links.length ? await db.getAll(...links.map(link=>db.collection("pricingPlans").doc(link.id))) : [];
    const plans=eligiblePlans(links,docs);
    return json({course:{
      title:course.get("title"), description, included, banner,
      plans, plan:plans[0] ?? null,
    }});
  } catch {
    return json({error:"Course information unavailable"},500);
  }
}
