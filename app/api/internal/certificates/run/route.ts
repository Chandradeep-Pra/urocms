import { NextRequest, NextResponse } from "next/server";
import { OAuth2Client } from "google-auth-library";
import { runCertificateJob } from "@/lib/server/certificateJob";

export const runtime = "nodejs";
export const maxDuration = 300;
export async function POST(req: NextRequest) {
  const email = process.env.CERTIFICATE_JOB_SERVICE_ACCOUNT;
  const audience = process.env.CERTIFICATE_JOB_AUDIENCE;
  if (!email || !audience) return NextResponse.json({error:"Scheduled certificate checks are not configured."}, {status:503});
  try {
    const authorization = req.headers.get("authorization") || "";
    if (!authorization.startsWith("Bearer ")) throw new Error("Unauthorized");
    const ticket = await new OAuth2Client().verifyIdToken({idToken:authorization.slice(7), audience});
    const payload = ticket.getPayload();
    if (payload?.email !== email || payload.email_verified !== true) throw new Error("Unauthorized");
  } catch { return NextResponse.json({error:"Unauthorized"}, {status:401}); }
  return NextResponse.json(await runCertificateJob(), {headers:{"Cache-Control":"no-store"}});
}
