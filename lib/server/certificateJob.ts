import { reconcileExpiredMemberships } from "./courseService";
import { notifyAdmin } from "@/lib/server/adminActivity";
import { randomUUID } from "node:crypto";
import { FieldPath } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { automaticallyIssueCourses } from "./certificates";

// Resumable pages, deterministic certificate IDs and email leases allow retries.
export async function runCertificateJob() {
  const db = getAdminDb();
  const ref = db.collection("automationState").doc("courseCertificates");
  const owner = randomUUID();
  const acquired = await db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data();
    if (Number(state?.leaseUntil || 0) > Date.now()) return null;
    tx.set(ref, {owner, leaseUntil:Date.now() + 10 * 60_000}, {merge:true});
    return {cursor:typeof state?.cursor === "string" ? state.cursor : ""};
  });
  if (!acquired) return {busy:true};
  let cursor = acquired.cursor;
  let processed = 0;
  let failed = 0;
  let complete = false;
  const deadline = Date.now() + 180_000;
  try {
    try {
      await reconcileExpiredMemberships();
    } catch {
      console.error("Direct course access reconciliation failed. Will retry on the next run.");
    }
    while (processed < 250 && Date.now() < deadline) {
      let query = db.collection("users").orderBy(FieldPath.documentId()).limit(25);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      if (page.empty) { cursor = ""; complete = true; break; }
      for (const doc of page.docs) {
        try { await automaticallyIssueCourses(doc.id); }
        catch { failed++; console.error("Scheduled certificate check failed for candidate", doc.id); }
        cursor = doc.id;
        processed++;
        if (Date.now() >= deadline) break;
      }
      await ref.set({cursor}, {merge:true});
    }
    if (failed) await notifyAdmin({ group: "System", key: "cert:" + owner, critical: true,
      title: "Certificate checks failed", preview: failed + " of " + processed + " candidates affected", url: "/dashboard/content/issue/certificate" });
    return {processed, failed, complete};
  } catch (error) {
    await notifyAdmin({ group: "System", key: "cert:" + owner, critical: true, title: "Certificate job failed",
      preview: "Review the scheduled certificate checks.", url: "/dashboard/content/issue/certificate" });
    throw error;
  } finally {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get("owner") === owner)
        tx.set(ref, {cursor, leaseUntil:0, lastRunAt:new Date().toISOString(), processed, failed}, {merge:true});
    });
  }
}
