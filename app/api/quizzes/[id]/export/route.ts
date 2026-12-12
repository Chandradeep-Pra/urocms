import { NextRequest } from "next/server";
import { testPdfResponse } from "@/lib/server/testPdfResponse";
export const runtime = "nodejs";
export async function GET(req: NextRequest, {params}:{params:Promise<{id:string}>}) {
  return testPdfResponse(req,(await params).id,"quiz");
}
