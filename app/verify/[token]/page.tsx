import { permanentRedirect } from "next/navigation";
export default async function LegacyCertificate({params}:{params:Promise<{token:string}>}) {
  permanentRedirect(`/verify-cert/${encodeURIComponent((await params).token)}`);
}
