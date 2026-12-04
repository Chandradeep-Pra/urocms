import type { NextRequest } from "next/server";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { adminWinnerStates, awardMock, requiredId } from "@/lib/server/certificates";
import { certificateFailure, certificateResponse } from "@/lib/server/certificateResponse";
type Context = {params: Promise<{id:string}>};
export async function GET(req:NextRequest, context:Context) {
  const {response} = await requireAdminSession(req);
  if (response) return response;
  try { return certificateResponse({winners:await adminWinnerStates(requiredId((await context.params).id))}); }
  catch(error) { return certificateFailure(error); }
}
export async function POST(req:NextRequest, context:Context) {
  const {response} = await requireAdminSession(req);
  if (response) return response;
  try {
    const email = String((await req.json()).email || "").trim().toLowerCase();
    if (!email) return certificateResponse({error:"Select a ranked attendee."},400);
    return certificateResponse({certificate:await awardMock(requiredId((await context.params).id),email)});
  } catch(error) { return certificateFailure(error); }
}
