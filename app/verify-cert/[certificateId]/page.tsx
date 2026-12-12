import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ArrowUpRight, CircleHelp } from "lucide-react";
import { publicCertificate } from "@/lib/server/certificates";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:"Certificate verification | Urologics", robots:{index:false,follow:false}};

export default async function VerifyCertificate({params}:{params:Promise<{certificateId:string}>}) {
  const {certificateId} = await params;
  const award = await publicCertificate(certificateId);
  const date = (value:string) => new Intl.DateTimeFormat("en-GB", {dateStyle:"long", timeZone:"UTC"}).format(new Date(value));
  return <main className="min-h-screen bg-[#0b1930] text-white">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
      <Link href="/" className="text-lg font-bold tracking-wide">Urologics</Link>
      <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#d9b45b]/50 px-4 py-2 text-sm text-[#ffdb77] transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#ffdb77]">
        <span>Explore <strong className="font-extrabold">Urologics</strong></span><ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </header>
    <div className="mx-auto flex max-w-6xl justify-center px-5 py-10 sm:py-16">
      <article className="w-full max-w-xl rounded-3xl border border-white/10 bg-white p-6 text-slate-900 shadow-xl sm:p-10">
        {award ? <>
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><BadgeCheck aria-hidden="true"/>Authentic Urologics certificate</p>
          <h1 className="mt-7 text-xl leading-relaxed">This certificate is issued by <strong>Urologics</strong> to <span className="mt-3 block break-words font-serif text-4xl font-bold sm:text-5xl">{award.candidateName}</span></h1>
          <p className="mt-7 text-sm text-slate-600">{award.kind === "course" ? "Certificate of Completion" : "Top Performer Certificate"}</p>
          <p className="mt-1 break-words text-xl font-semibold">{award.title}</p>
          <dl className="mt-6 grid gap-4 border-t border-slate-200 pt-6 text-sm sm:grid-cols-2">
            {award.rank && <div><dt className="text-slate-500">Rank</dt><dd className="mt-1 font-semibold">#{award.rank}</dd></div>}
            <div><dt className="text-slate-500">{award.kind === "course" ? "Course period" : "Test date"}</dt><dd className="mt-1 font-medium">{award.kind === "course" ? `${date(award.startsAt)} – ${date(award.endsAt)}` : date(award.startsAt)}</dd></div>
            <div><dt className="text-slate-500">Issued</dt><dd className="mt-1 font-medium">{date(award.issuedAt)}</dd></div>
          </dl>
          <p className="mt-6 break-all border-t border-slate-200 pt-4 text-xs text-slate-500">Certificate ID: {certificateId}</p>
        </> : <><CircleHelp className="text-slate-500" aria-hidden="true"/><h1 className="mt-4 text-2xl font-semibold">Certificate not found</h1><p className="mt-3 leading-relaxed text-slate-600">We couldn’t find a certificate for this link. Check the address or scan the QR code on the original Urologics certificate.</p></>}
      </article>
    </div>
  </main>;
}
