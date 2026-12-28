import { getAdminDb } from "@/lib/firebaseAdmin";
import { paymentDate, paypalAccessPeriods, type PayPalGrant } from "@/lib/paypal-payments";
import { appleAccessPeriods } from "./applePurchaseLedger";
import { paypalSandboxAllowed } from "./paypalService";

type Period = { startsAt: string | null; endsAt: string | null };

function groupByUser<T extends { userId?: unknown }>(records: T[]) {
  const groups = new Map<string, T[]>();
  for (const record of records) {
    if (typeof record.userId !== "string") continue;
    const group = groups.get(record.userId) ?? [];
    group.push(record);
    groups.set(record.userId, group);
  }
  return groups;
}

export async function activePeriods(courseId: string, profiles: FirebaseFirestore.QueryDocumentSnapshot[]) {
  const db = getAdminDb();
  const [plans, purchases, apple] = await Promise.all([
    db.collection("pricingPlans").where("accessScopes.courseIds", "array-contains", courseId).get(),
    db.collection("purchases").where("courseId", "==", courseId).get(),
    db.collection("appleTransactions").where("courseIds", "array-contains", courseId).get(),
  ]);
  const activePlans = new Set(plans.docs.filter(d => d.data().isActive !== false).map(d => d.id));
  const periods = new Map<string, Period>();
  const now = new Date().toISOString();
  function record(uid: string, start: unknown, end: unknown) {
    const startsAt = paymentDate(start)?.toISOString() ?? null;
    const endsAt = paymentDate(end)?.toISOString() ?? null;
    if ((startsAt && startsAt > now) || (endsAt && endsAt <= now)) return;
    const previous = periods.get(uid);
    periods.set(uid, {
      startsAt: previous?.startsAt && (!startsAt || previous.startsAt < startsAt) ? previous.startsAt : startsAt,
      endsAt: previous && (!previous.endsAt || (endsAt && previous.endsAt > endsAt)) ? previous.endsAt : endsAt,
    });
  }
  for (const doc of profiles) {
    const user = doc.data();
    if (activePlans.has(user.activePlanId) && user.activePlanStatus !== "expired") {
      record(doc.id, user.planActivatedAt, user.planExpiresAt);
    }
  }
  for (const doc of purchases.docs) {
    const p = doc.data();
    if (p.verificationVersion === 3 || p.provider === "app-store" || p.appleTransactionId ||
        p.status !== "COMPLETED" || !p.userId || !paymentDate(p.accessEndsAt) ||
        (p.environment === "sandbox" && !paypalSandboxAllowed())) continue;
    record(p.userId, p.accessStartsAt || p.purchasedAt, p.accessEndsAt);
  }
  const payments = purchases.docs.map(d => ({ ...d.data(), id: d.id }) as PayPalGrant);
  const sandbox = paypalSandboxAllowed();
  for (const [uid, records] of groupByUser(payments)) {
    for (const p of paypalAccessPeriods(records, uid, sandbox)) record(uid, p.accessStartsAt, p.accessEndsAt);
  }
  const transactions = apple.docs.map(d => ({ ...d.data(), userId: d.get("userId") }));
  for (const [uid, records] of groupByUser(transactions)) {
    for (const p of appleAccessPeriods(records, uid)) record(uid, p.accessStartsAt, p.accessEndsAt);
  }
  return periods;
}
