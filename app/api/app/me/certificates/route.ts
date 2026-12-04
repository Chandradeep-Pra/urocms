import { NextRequest } from "next/server";
import { requireAppUser } from "@/lib/server/appSession";
import {
  certificateFailure,
  certificateResponse,
} from "@/lib/server/certificateResponse";
import {
  certificateDownload,
  certificatesFor,
  claimCourse,
  deliverCertificate,
  requiredId,
} from "@/lib/server/certificates";
import { courseCertificateStatuses } from "@/lib/server/certificateEligibility";

export async function GET(req: NextRequest) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  if (!auth.user.email)
    return certificateResponse(
      { error: "Sign in to access your certificates." },
      403,
    );
  try {
    const id = req.nextUrl.searchParams.get("download");
    if (id)
      return certificateResponse({
        url: await certificateDownload(auth.user.uid, id),
      });
    const [certificates, courses] = await Promise.all([
      certificatesFor(auth.user.uid),
      courseCertificateStatuses(auth.user.uid),
    ]);
    return certificateResponse({ certificates, courses });
  } catch (error) {
    return certificateFailure(error);
  }
}
export async function POST(req: NextRequest) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  if (!auth.user.email)
    return certificateResponse(
      { error: "Sign in to claim your certificate." },
      403,
    );
  try {
    const body = await req.json();
    const certificate =
      body.action === "retry-email"
        ? await deliverCertificate(
            auth.user.uid,
            requiredId(body.id),
            auth.user.email,
          )
        : await claimCourse(auth.user, requiredId(body.courseId));
    return certificateResponse({ certificate });
  } catch (error) {
    return certificateFailure(error);
  }
}
