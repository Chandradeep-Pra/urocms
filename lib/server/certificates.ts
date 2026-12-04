import { createHash, randomBytes } from "node:crypto";
import {
  getAdminAuth,
  getAdminDb,
  getResolvedAdminStorageBucket,
} from "@/lib/firebaseAdmin";
import { absoluteUrl } from "@/lib/site";
import type { CertificateSummary } from "@/lib/certificateTypes";
import { sendCertificateEmail } from "./emailService";
import { renderCertificate, type Award } from "./certificatePdf";
import { getPublicMockResults } from "./mockService";
import { courseCertificateStatuses } from "./certificateEligibility";
import type { AppUserSession } from "./appSession";

export class CertificateError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function requiredId(value: unknown) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.includes("/") ||
    value.length > 512
  )
    throw new CertificateError("Invalid identifier.", 400);
  return value;
}
const collection = (uid: string) =>
  getAdminDb().collection("users").doc(uid).collection("certificates");
const awardKey = (kind: Award["kind"], sourceId: string) =>
  kind + "-" + createHash("sha256").update(sourceId).digest("hex");
export const verifyPath = (token: string) => "/verify/" + token;
type Stored = Award & {
  token: string;
  ready: boolean;
  delivery: CertificateSummary["delivery"];
  leaseUntil?: number;
};
function summary(id: string, data: Stored): CertificateSummary {
  return {
    id,
    kind: data.kind,
    sourceId: data.sourceId,
    title: data.title,
    candidateName: data.candidateName,
    issuedAt: data.issuedAt,
    rank: data.rank,
    delivery: data.delivery,
  };
}
export async function certificatesFor(uid: string) {
  const docs = await collection(uid).where("ready", "==", true).get();
  return docs.docs
    .map((d) => summary(d.id, d.data() as Stored))
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}
async function ownerRecord(uid: string, id: string) {
  const ref = collection(uid).doc(requiredId(id));
  const doc = await ref.get();
  if (!doc.exists || !doc.get("ready"))
    throw new CertificateError("Certificate not found.", 404);
  return { ref, data: doc.data() as Stored };
}
const objectPath = (token: string) => "certificates/" + token + ".pdf";
export async function certificateDownload(uid: string, id: string) {
  const { data } = await ownerRecord(uid, id);
  const bucket = await getResolvedAdminStorageBucket();
  const [url] = await bucket
    .file(objectPath(data.token))
    .getSignedUrl({
      action: "read",
      expires: Date.now() + 5 * 60_000,
      responseDisposition: 'attachment; filename="Urologics-Certificate.pdf"',
    });
  return url;
}
export async function publicCertificate(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  const doc = await getAdminDb()
    .collection("certificateVerification")
    .doc(token)
    .get();
  return doc.exists ? (doc.data() as Award) : null;
}
export async function deliverCertificate(
  uid: string,
  id: string,
  email: string,
) {
  const { ref, data } = await ownerRecord(uid, id);
  const lease = Date.now() + 5 * 60_000;
  const acquired = await getAdminDb().runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data() as Stored;
    if (current.delivery === "sent" || (current.leaseUntil || 0) > Date.now())
      return false;
    tx.update(ref, { delivery: "sending", leaseUntil: lease });
    return true;
  });
  if (acquired) {
    let sent = false;
    try {
      const bucket = await getResolvedAdminStorageBucket();
      const [attachment] = await bucket.file(objectPath(data.token)).download();
      await sendCertificateEmail({
        to: email,
        name: data.candidateName,
        title: data.title,
        token: data.token,
        url: absoluteUrl(verifyPath(data.token)),
        attachment,
      });
      sent = true;
    } catch (error) {
      console.error(
        "Certificate email delivery failed",
        id,
        error instanceof Error ? error.name : "Error",
      );
    }
    await getAdminDb().runTransaction(async (tx) => {
      if ((await tx.get(ref)).get("leaseUntil") === lease)
        tx.update(ref, { delivery: sent ? "sent" : "failed", leaseUntil: 0 });
    });
  }
  return summary(id, (await ref.get()).data() as Stored);
}
async function issue(uid: string, email: string, award: Award) {
  const db = getAdminDb();
  const ref = collection(uid).doc(awardKey(award.kind, award.sourceId));
  const stored = await db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return existing.data() as Stored;
    const data: Stored = {
      ...award,
      token: randomBytes(16).toString("hex"),
      ready: false,
      delivery: "pending",
    };
    tx.create(ref, data);
    return data;
  });
  if (!stored.ready) {
    const bucket = await getResolvedAdminStorageBucket();
    const file = bucket.file(objectPath(stored.token));
    const pdf = await renderCertificate(
      stored,
      absoluteUrl(verifyPath(stored.token)),
    );
    try {
      await file.save(pdf, {
        contentType: "application/pdf",
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { cacheControl: "private, no-store" },
      });
    } catch (error) {
      if (Number((error as { code?: number }).code) !== 412) throw error;
    }
    const {
      kind,
      sourceId,
      candidateName,
      title,
      startsAt,
      endsAt,
      issuedAt,
      rank,
    } = stored;
    const batch = db.batch();
    batch.set(db.collection("certificateVerification").doc(stored.token), {
      kind,
      sourceId,
      candidateName,
      title,
      startsAt,
      endsAt,
      issuedAt,
      rank,
    });
    batch.update(ref, { ready: true });
    await batch.commit();
  }
  return deliverCertificate(uid, ref.id, email);
}
export async function claimCourse(user: AppUserSession, id: string) {
  const existing = await collection(user.uid).doc(awardKey("course", id)).get();
  if (existing.get("ready") && user.email)
    return deliverCertificate(user.uid, existing.id, user.email);
  const [course] = await courseCertificateStatuses(user.uid, id);
  if (!course?.eligible)
    throw new CertificateError(
      "Complete all course videos and wait until your access period ends.",
      409,
    );
  if (!user.name?.trim() || !user.email)
    throw new CertificateError(
      "Add your name and email to your profile before claiming.",
      409,
    );
  return issue(user.uid, user.email, {
    kind: "course",
    sourceId: id,
    candidateName: user.name.trim(),
    title: course.title,
    startsAt: course.startsAt,
    endsAt: course.endsAt,
    issuedAt: new Date().toISOString(),
    rank: null,
  });
}

export async function mockWinners(id: string) {
  const { mock, results } = await getPublicMockResults(id, true);
  const final =
    !!mock.endTime && Date.parse(String(mock.endTime)) <= Date.now();
  const winners = final ? results.slice(0, 3) : [];
  return { mock, winners };
}
// Public tests may be taken before registration. Reserve a candidate record only when
// an admin actually issues an award. The existing verified-email login resolves it.
async function candidateByEmail(email: string, awardName?: string) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return { id: null, name: null, available: false };
  const users = getAdminDb().collection("users");
  const matches = await users.where("email", "==", email).get();
  const candidates = matches.docs.filter(
    (d) =>
      !d.get("isShadowDuplicate") &&
      (!d.get("canonicalUserId") || d.get("canonicalUserId") === d.id),
  );
  if (candidates.length === 1)
    return {
      id: candidates[0].id,
      name: candidates[0].get("name"),
      available: true,
    };
  if (!matches.empty && matches.size > 0)
    return { id: null, name: null, available: false };
  const account = await getAdminAuth()
    .getUserByEmail(email)
    .catch((e: { code?: string }) => {
      if (e.code !== "auth/user-not-found") throw e;
      return null;
    });
  const id =
    account?.uid ||
    "attendee-" + createHash("sha256").update(email).digest("hex");
  const profile = users.doc(id);
  const doc = await profile.get();
  if (doc.exists) {
    const sameOwner =
      String(doc.get("email") || "")
        .trim()
        .toLowerCase() === email;
    if (!sameOwner || doc.get("isShadowDuplicate"))
      return { id: null, name: null, available: false };
    return { id, name: doc.get("name"), available: true };
  }
  if (awardName) {
    await getAdminDb().runTransaction(async (tx) => {
      const current = await tx.get(profile);
      if (!current.exists)
        tx.create(profile, {
          email,
          name: awardName,
          tier: "free",
          canonicalUserId: id,
          source: "mock-attendee",
          createdAt: new Date().toISOString(),
        });
      else if (
        String(current.get("email") || "")
          .trim()
          .toLowerCase() !== email ||
        current.get("isShadowDuplicate")
      )
        throw new CertificateError(
          "Candidate profile changed. Reload the results.",
          409,
        );
    });
  }
  return { id, name: awardName, available: true };
}
export async function adminWinnerStates(id: string) {
  const { winners } = await mockWinners(id);
  return Promise.all(
    winners.map(async (w) => {
      const email = w.email.trim().toLowerCase();
      const user = await candidateByEmail(email);
      const doc =
        user.id && (await collection(user.id).doc(awardKey("mock", id)).get());
      return {
        email,
        rank: w.rank,
        linked: user.available,
        issued: !!(doc && doc.get("ready")),
        delivery: (doc && doc.get("delivery")) || null,
      };
    }),
  );
}
export async function awardMock(id: string, email: string) {
  const { mock, winners } = await mockWinners(id);
  const winner = winners.find((w) => w.email.trim().toLowerCase() === email);
  if (!winner)
    throw new CertificateError(
      "Only the final top three candidates can receive this award.",
      409,
    );
  const user = await candidateByEmail(email, winner.name || "Candidate");
  if (!user.id)
    throw new CertificateError(
      "Link this attendee to a candidate profile before issuing.",
      409,
    );
  return issue(user.id, email, {
    kind: "mock",
    sourceId: id,
    title: mock.title,
    candidateName: String(user.name || winner.name),
    startsAt: String(mock.startTime || mock.endTime),
    endsAt: String(mock.endTime),
    issuedAt: new Date().toISOString(),
    rank: winner.rank,
  });
}
