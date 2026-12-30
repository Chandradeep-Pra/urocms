import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebaseAdmin";
import { ensureGuestAppUser } from "@/lib/server/appOnboardingService";
import { normalizeEmail } from "@/lib/server/userIdentity";
import { requestGuestCode, verifyGuestCode, consumeGuestProof } from "@/lib/server/guestVerification";

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("authorization");

    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const decoded = await getAdminAuth().verifyIdToken(token, true);

    const uid = decoded.uid;
    const { email, action, code } = await req.json();
    const requestedEmail = normalizeEmail(typeof email === "string" ? email : null);

    if (!requestedEmail || requestedEmail.length > 254 || !/^[a-z0-9._%+\-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(requestedEmail)) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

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
    if (action === "send") {
      if (!await requestGuestCode(uid, requestedEmail)) {
        return NextResponse.json({error:"Please wait before requesting another code. Limit 5 per hour."}, {status:429});
      }
      return NextResponse.json({sent:true});
    }
    if (typeof code !== "string" || !await verifyGuestCode(uid, requestedEmail, code)) {
      return NextResponse.json({error:code ? "Incorrect or expired code. Try again or request a new code." :
        "Update Urologics to verify your guest email."}, {status:403});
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
