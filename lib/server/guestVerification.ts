import { createHmac, randomInt } from "node:crypto";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { sendGuestCode } from "./emailService";

function digest(...parts: string[]) {
  const secret = process.env.GUEST_OTP_SECRET || process.env.EMAIL_PASS;
  if (!secret) throw new Error("Email verification is not configured");
  return createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
}

export async function requestGuestCode(uid: string, email: string) {
  const db = getAdminDb();
  const records = db.collection("guestVerification");
  const emailRef = records.doc(digest("email", email));
  const userRef = records.doc(digest("user", uid));
  const code = String(randomInt(100000, 1000000));
  const allowed = await db.runTransaction(async tx => {
    const docs = await tx.getAll(emailRef, userRef);
    const now = Date.now();
    for (const doc of docs) {
      const previous = doc.data();
      if (previous && (previous.sent > now - 60000 ||
        (previous.start > now - 3600000 && previous.count >= 5))) return false;
    }
    for (const doc of docs) {
      const previous = doc.data();
      const continuing = previous && previous.start > now - 3600000;
      tx.set(doc.ref, {
        start: continuing ? previous.start : now, sent: now,
        count: continuing ? previous.count + 1 : 1,
        ...(doc.ref.id === userRef.id ? {
          hash: digest("code", uid, email, code, String(now)), attempts: 0,
        } : {}),
      });
    }
    return true;
  });
  if (allowed) await sendGuestCode(email, code);
  return allowed;
}

export async function verifyGuestCode(uid: string, email: string, code: string) {
  if (!/^\d{6}$/.test(code)) return false;
  const db = getAdminDb();
  const ref = db.collection("guestVerification").doc(digest("user", uid));
  return db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    const now = Date.now();
    if (!record?.hash || record.attempts >= 5 || now - record.sent >= 600000) return false;
    if (record.hash !== digest("code", uid, email, code, String(record.sent))) {
      tx.update(ref, { attempts: record.attempts + 1 });
      return false;
    }
    tx.update(ref, { hash: null, verifiedAt: now, proof: digest("verified", uid, email, String(now)) });
    return true;
  });
}

// Only the original anonymous UID that subsequently linked this exact address can redeem it.
export async function consumeGuestProof(uid: string, email: string) {
  const db = getAdminDb();
  const ref = db.collection("guestVerification").doc(digest("user", uid));
  return db.runTransaction(async tx => {
    const record = (await tx.get(ref)).data();
    if (!record?.proof || Date.now() - record.verifiedAt > 86400000 ||
      record.proof !== digest("verified", uid, email, String(record.verifiedAt))) return false;
    tx.update(ref, { proof: null });
    return true;
  });
}
