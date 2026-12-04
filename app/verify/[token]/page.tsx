import type { Metadata } from "next";
import { BadgeCheck, CircleHelp } from "lucide-react";
import { publicCertificate } from "@/lib/server/certificates";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"Certificate verification | Urologics", robots:{index:false,follow:false}};
export default async function VerifyCertificate({params}:{params:Promise<{token:string}>}) {
  const award = await publicCertificate((await params).token);
  const date = (v:string) => new Intl.DateTimeFormat("en-GB",{dateStyle:"long",timeZone:"UTC"}).format(new Date(v));
  return <main className="min-h-screen bg-[#0b1930] flex items-center justify-center p-5">
    <article className="w-full max-w-lg rounded-2xl bg-white p-8 text-slate-900 shadow-lg">
      {award ? <>
        <p className="flex items-center gap-2 font-semibold text-emerald-800"><BadgeCheck aria-hidden="true"/>Verified by Urologics</p>
        <h1 className="mt-6 break-words font-serif text-4xl">{award.candidateName}</h1>
        <p className="mt-3 text-lg">{award.kind === "course" ? "Certificate of Completion" : "Top Performer Certificate"}</p>
        <p className="font-semibold">{award.title}</p>
        <dl className="mt-6 grid gap-3 border-t pt-4">
          {award.rank && <div><dt className="text-sm text-slate-600">Rank</dt><dd>{award.rank}</dd></div>}
          <div><dt className="text-sm text-slate-600">{award.kind === "course" ? "Enrollment period" : "Test date"}</dt>
            <dd>{award.kind === "course" ? date(award.startsAt) + " – " + date(award.endsAt) : date(award.startsAt)}</dd></div>
          <div><dt className="text-sm text-slate-600">Issued</dt><dd>{date(award.issuedAt)}</dd></div>
        </dl></> : <><CircleHelp aria-hidden="true"/><h1 className="mt-4 text-2xl font-semibold">Certificate not found</h1>
        <p className="mt-2">Scan the QR code on the original Urologics certificate to check its record.</p></>}
    </article>
  </main>;
}
