import type { DirectMember } from "@/lib/courseExpiry";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  paymentDate,
  paypalAccessPeriods,
  type PayPalGrant,
} from "@/lib/paypal-payments";
import { appleAccessPeriods } from "./applePurchaseLedger";
import { paypalSandboxAllowed } from "./paypalService";
import { getVideoProgressCollection } from "./candidateProgress";
import { courseIsEligible } from "./certificatePolicy";

type Period = { startsAt: string; endsAt: string | null };
const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter(
        (v): v is string => typeof v === "string" && !!v && !v.includes("/"),
      )
    : [];

async function enrollmentPeriods(uid: string) {
  const db = getAdminDb();
  const [profile, purchases, apple] = await Promise.all([
    db.collection("users").doc(uid).get(),
    db.collection("purchases").where("userId", "==", uid).get(),
    db.collection("appleTransactions").where("userId", "==", uid).get(),
  ]);
  const periods = new Map<string, Period>();
  function record(courseId: string, start: unknown, end: unknown) {
    const from = paymentDate(start)?.toISOString();
    const to = paymentDate(end)?.toISOString();
    if (!courseId || courseId.includes("/") || !from || !to || from >= to)
      return;
    const existing = periods.get(courseId);
    periods.set(courseId, {
      startsAt: existing && existing.startsAt < from ? existing.startsAt : from,
      endsAt: existing?.endsAt && existing.endsAt > to ? existing.endsAt : to,
    });
  }
  const payments = purchases.docs.map(
    (d) => ({ ...d.data(), id: d.id }) as PayPalGrant,
  );
  for (const p of paypalAccessPeriods(payments, uid, paypalSandboxAllowed()))
    if (p.courseId) record(p.courseId, p.accessStartsAt, p.accessEndsAt);
  for (const p of appleAccessPeriods(
    apple.docs.map((d) => d.data()),
    uid,
  )) {
    for (const id of ids(p.courseIds))
      record(id, p.accessStartsAt, p.accessEndsAt);
  }
  for (const d of purchases.docs) {
    const p = d.data();
    if (
      p.verificationVersion === 3 ||
      p.provider === "app-store" ||
      p.appleTransactionId ||
      p.status !== "COMPLETED"
    )
      continue;
    if (p.environment === "sandbox" && !paypalSandboxAllowed()) continue;
    record(
      String(p.courseId || ""),
      p.accessStartsAt || p.purchasedAt,
      p.accessEndsAt,
    );
  }
  const user = profile.data();
  if (
    user?.activePlanId &&
    user.planActivatedAt &&
    user.planExpiresAt &&
    !apple.docs.some(
      (d) =>
        d.data().planId === user.activePlanId &&
        d.data().verificationVersion !== 2,
    )
  ) {
    const plan = await db
      .collection("pricingPlans")
      .doc(user.activePlanId)
      .get();
    for (const id of ids(plan.data()?.accessScopes?.courseIds))
      record(id, user.planActivatedAt, user.planExpiresAt);
  }
  const assigned = await db.collection("courses").where("memberUserIds", "array-contains", uid).get();
  for (const course of assigned.docs) {
    const member = (course.get("memberUsers") || []).find((m: DirectMember) => m?.id === uid);
    // Preserve eligibility when an expired assignment is renewed before the job runs.
    const direct = member?.completedPeriod ?? member;
    const start = paymentDate(direct?.startsAt) || paymentDate(course.get("createdAt")) || paymentDate(user?.createdAt);
    const end = paymentDate(direct?.endsAt);
    if (!start) continue;
    const paid = periods.get(course.id);
    if (!paid || (end && end.getTime() <= Date.now() && (!paid.endsAt || Date.parse(paid.endsAt) > Date.now()))) {
      periods.set(course.id, { startsAt: start.toISOString(), endsAt: end?.toISOString() ?? null });
    }
  }
  return periods;
}

export async function courseCertificateStatuses(
  uid: string,
  filterId?: string,
) {
  const db = getAdminDb();
  const periods = await enrollmentPeriods(uid);
  const entries = [...periods].filter(([id]) => !filterId || id === filterId);
  if (!entries.length) return [];
  const completed = await getVideoProgressCollection(uid)
    .where("completed", "==", true)
    .get();
  const completedIds = new Set(completed.docs.map((d) => d.id));
  const videos = db.collection("videoItems");
  const groups = new Map<string, Promise<string[]>>();
  function resolveLink(id: string) {
    let group = groups.get(id);
    if (!group) {
      group = Promise.all([
        videos
          .where("sectionId", "==", id)
          .select("sortOrder", "provider", "storagePath", "title")
          .get(),
        videos.doc(id).get(),
      ]).then(([section, direct]) => {
        const docs = section.empty && direct.exists ? [direct] : section.docs;
        return docs
          .filter(
            (d) => d.get("provider") !== "drive" || !!d.get("storagePath"),
          )
          .sort(
            (a, b) =>
              Number(a.get("sortOrder") ?? Number.MAX_SAFE_INTEGER) -
                Number(b.get("sortOrder") ?? Number.MAX_SAFE_INTEGER) ||
              String(a.get("title") || "").localeCompare(
                String(b.get("title") || ""),
              ) ||
              a.id.localeCompare(b.id),
          )
          .map((d) => d.id);
      });
      groups.set(id, group);
    }
    return group;
  }
  const results = await Promise.all(
    entries.map(async ([courseId, period]) => {
      const doc = await db.collection("courses").doc(courseId).get();
      if (!doc.exists) return null;
      const sections: { contentType?: string; linkedContentIds?: unknown }[] =
        doc.get("sections") || [];
      const linked = sections
        .filter((s) => s.contentType === "videos")
        .flatMap((s) => ids(s.linkedContentIds));
      const required = [
        ...new Set((await Promise.all(linked.map(resolveLink))).flat()),
      ];
      const remaining = required.filter((id) => !completedIds.has(id)).length;
      return {
        courseId,
        title: String(doc.get("title") || "Course"),
        ...period,
        lastVideoId: required.at(-1) ?? null,
        remaining,
        eligible: courseIsEligible({...period, required: required.length, remaining}),
      };
    }),
  );
  return results.filter((r) => r !== null);
}
