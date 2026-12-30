import type { NextRequest } from "next/server";
import { guestPost } from "@/lib/server/guestApi";

export function POST(req: NextRequest) {
  return guestPost(req, 2);
}
