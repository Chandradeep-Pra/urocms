import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { requireAppUser } from "@/lib/server/appSession";
import { notifyAdmin } from "@/lib/server/adminActivity";
import { limitPaymentRequests, paymentJson } from "@/lib/server/paypalPaymentHttp";

export async function POST(req: NextRequest) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;
  const { uid, name, email } = auth.user;
  if (!name?.trim() || !email?.trim()) {
    return paymentJson({ error: "Complete your name and email before requesting a mentor." }, 400);
  }

  try {
    await limitPaymentRequests(uid, "mentor", 3);
    const ref = await getAdminDb().collection("paymentQueries").add({
      kind: "mentor", userId: uid, name, email, query: "Connect to Mentor",
      platform: "android", planName: "Marketplace", versionLabel: "N/A",
      status: "open", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    await notifyAdmin({
      group: "Purchase Query", key: ref.id, title: "Connect to Mentor",
      preview: name + " - " + email,
      detail: ["Android marketplace", name, email].join("\n"),
      url: "/dashboard/users/" + encodeURIComponent(uid),
    });
    return paymentJson({ queryId: ref.id }, 201);
  } catch (error) {
    const limited = error instanceof Error && error.message === "TOO_MANY_REQUESTS";
    return paymentJson({ error: limited ? "Too many requests" : "Could not save mentor request" }, limited ? 429 : 503);
  }
}
