import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { ensureGuestAppUser } from "@/lib/server/appOnboardingService";
import { normalizeEmail } from "@/lib/server/userIdentity";
import { requestGuestCode, verifyGuestCode, consumeGuestProof } from "@/lib/server/guestVerification";

// A typed address is only a contact hint. Never resolve another UID or mark it verified.
async function legacyGuest(uid: string, email: string) {
  const db = getAdminDb();
  const ref = db.collection("users").doc(uid);
  const existing = await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    const data = doc.data();
    if (doc.exists && (data?.tier !== "guest" || data.email ||
        (data.canonicalUserId && data.canonicalUserId !== uid))) return null;
    const now = new Date().toISOString();
    tx.set(ref, {
      tier: "guest", legacyGuestEmail: email, source: "anonymous",
      createdAt: data?.createdAt ?? now, updatedAt: now,
    }, {merge:true});
    return doc.exists;
  });
  if (existing === null) return NextResponse.json({error:"Sign in to continue."}, {status:403});
  return NextResponse.json({
    success:true, existing, reusedExistingGuest:false, canonicalUserId:uid,
    user:{id:uid, name:"Guest User", email, tier:"guest", source:"anonymous"},
  });
}

export async function guestPost(req: NextRequest, version: 1 | 2) {
  try {
    const authHeader = req.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const decoded = await getAdminAuth().verifyIdToken(token, true).catch(() => null);
    if (!decoded) return NextResponse.json({error:"Unauthorized"}, {status:401});

    const uid = decoded.uid;
    const body = await req.json().catch(() => null);
    const { email, action, code } = body ?? {};
    const requestedEmail = normalizeEmail(typeof email === "string" ? email : null);

    if (!requestedEmail || requestedEmail.length > 254 || !/^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(requestedEmail)) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    // Interim mobile builds sent explicit OTP actions to the original URL.
    if (action === "linked") {
      if (normalizeEmail(decoded.email) !== requestedEmail || decoded.firebase.sign_in_provider === "anonymous" ||
          !(await consumeGuestProof(uid, requestedEmail))) {
        return NextResponse.json({error:"Email verification required."}, {status:403});
      }
      await getAdminAuth().updateUser(uid, {email: requestedEmail, emailVerified: true});
      return NextResponse.json({success:true});
    }
    if (decoded.firebase.sign_in_provider !== "anonymous" || decoded.email) {
      return NextResponse.json({error:"Start a guest session first."}, {status:403});
    }
    if (version === 1 && action === undefined && code === undefined && Object.keys(body).length === 1) {
      return legacyGuest(uid, requestedEmail);
    }
    if (action === "send") {
      if (!await requestGuestCode(uid, requestedEmail)) {
        return NextResponse.json({error:"Please wait before requesting another code. Limit 5 per hour."}, {status:429});
      }
      return NextResponse.json({sent:true});
    }
    if (action !== "verify" || typeof code !== "string" || !await verifyGuestCode(uid, requestedEmail, code)) {
      return NextResponse.json({error:"Incorrect or expired code. Try again or request a new code."}, {status:403});
    }
    const user = await ensureGuestAppUser({
      uid,
      authEmail: decoded.email ?? null,
      requestedEmail,
      source: decoded.firebase.sign_in_provider ?? "mobile-app",
      firebaseName: decoded.name ?? null,
    });

    return NextResponse.json({
      success: true,
      existing: user.existing,
      reusedExistingGuest: user.reusedExistingGuest ?? false,
      canonicalUserId: user.canonicalUserId ?? user.id,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        tier: user.tier,
        source: user.source,
      },
    });
  } catch (err) {
    console.error("Guest API error", (err as {code?:string})?.code);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
