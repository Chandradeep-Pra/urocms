import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { certificatesFor, certificateDownload, deliverCertificate, issueManualCourse, manualCourseAward, requiredId } from "@/lib/server/certificates";
import { courseCertificateStatuses } from "@/lib/server/certificateEligibility";
import { renderCertificate } from "@/lib/server/certificatePdf";
import { certificateFailure, certificateResponse } from "@/lib/server/certificateResponse";

export const runtime = "nodejs";
export async function GET(req: NextRequest) {
  const {response} = await requireAdminSession(req);
  if (response) return response;
  try {
    const email = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
    if (!email) return certificateResponse({error:"Enter the candidate’s account email."}, 400);
    const users = await getAdminDb().collection("users").where("email", "==", email).limit(10).get();
    const matches = users.docs.filter(d => !d.get("isShadowDuplicate") && (!d.get("canonicalUserId") || d.get("canonicalUserId") === d.id));
    if (matches.length !== 1) return certificateResponse({error:"No unique candidate profile found for this email."}, 404);
    const user = matches[0];
    const [courses, statuses, certificates] = await Promise.all([
      getAdminDb().collection("courses").select("title").get(), courseCertificateStatuses(user.id), certificatesFor(user.id),
    ]);
    return certificateResponse({candidate:{id:user.id,name:String(user.get("name") || ""),email},
      courses:courses.docs.map(d => ({id:d.id,title:String(d.get("title") || "Course")})).sort((a,b) => a.title.localeCompare(b.title)), statuses, certificates});
  } catch(error) { return certificateFailure(error); }
}

export async function POST(req: NextRequest) {
  const {session, response} = await requireAdminSession(req);
  if (response) return response;
  try {
    const body = await req.json();
    const userId = requiredId(body.userId);
    if (body.action === "download") return certificateResponse({url:await certificateDownload(userId, requiredId(body.id))});
    if (body.action === "retry-email") {
      const user = await getAdminDb().collection("users").doc(userId).get();
      if (!user.exists || !user.get("email")) return certificateResponse({error:"Candidate email is missing."}, 409);
      return certificateResponse({certificate:await deliverCertificate(userId, requiredId(body.id), String(user.get("email")))});
    }
    const input = {userId, courseId:requiredId(body.courseId), startsAt:String(body.startsAt || ""), endsAt:String(body.endsAt || "")};
    if (body.action === "preview") {
      const {award} = await manualCourseAward(input);
      // Preview is never registered as an authentic certificate.
      const pdf = await renderCertificate(award, "https://urologics.co.uk/verify-cert/preview", true);
      return new Response(new Uint8Array(pdf), {headers:{"Content-Type":"application/pdf", "Content-Disposition":"inline; filename=Urologics-Preview.pdf", "Cache-Control":"private, no-store"}});
    }
    if (body.action !== "issue") return NextResponse.json({error:"Invalid certificate action."}, {status:400});
    return certificateResponse({certificate:await issueManualCourse(input, session!.uid)});
  } catch(error) { return certificateFailure(error); }
}
