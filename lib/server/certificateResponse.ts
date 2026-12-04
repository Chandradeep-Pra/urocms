import { NextResponse } from "next/server";
import { CertificateError } from "./certificates";

export function certificateResponse(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export function certificateFailure(error: unknown) {
  if (error instanceof CertificateError)
    return certificateResponse({ error: error.message }, error.status);
  console.error("Certificate operation failed", error);
  return certificateResponse(
    { error: "Unable to process the certificate. Please try again." },
    500,
  );
}
