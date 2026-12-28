import { getAdminDb } from "@/lib/firebaseAdmin";
import { expiredMembers } from "@/lib/courseExpiry";

// Filter the stored assignment index before adding independently purchased access.
export async function currentAssignments(uid: string, rawIds: unknown) {
  const ids = Array.isArray(rawIds) ? rawIds.filter((id): id is string =>
    typeof id === "string" && !!id && !id.includes("/")) : [];
  if (!ids.length) return [];
  const db = getAdminDb();
  const docs = await db.getAll(...ids.map(id => db.collection("courses").doc(id)), { fieldMask: ["memberUsers"] });
  return docs.filter(doc => doc.exists && !expiredMembers(doc.get("memberUsers") ?? []).has(uid)).map(doc => doc.id);
}
