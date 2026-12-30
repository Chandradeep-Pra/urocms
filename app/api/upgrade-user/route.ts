import { NextRequest, NextResponse } from "next/server";
import {
  getConfiguredDriveResourceIds,
  grantDriveAccessToEmail,
} from "@/lib/server/googleDrive";
import {
  completeAppUserProfile,
  markWelcomeEmailSent,
} from "@/lib/server/appOnboardingService";
import { requireAppUser } from "@/lib/server/appSession";
import { sendWelcomeEmail } from "@/lib/server/emailService";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAppUser(req, {requireVerifiedEmail:true});
    if ("response" in auth) return auth.response;

    const {
      name,
      phone,
      country,
      medicalInstitution,
      googleAccessEmail,
      profileImageUrl,
    } = await req.json();
    const upgradedUser = await completeAppUserProfile({
      uid: auth.user.uid,
      authEmail: auth.user.email,
      authName: auth.user.name,
      name,
      phone,
      country,
      medicalInstitution,
      googleAccessEmail,
      profileImageUrl,
    });

    const configuredResourceIds = getConfiguredDriveResourceIds();

    if (upgradedUser.googleAccessEmail && configuredResourceIds.length > 0) {
      await grantDriveAccessToEmail(upgradedUser.googleAccessEmail, configuredResourceIds);
    }

    if (upgradedUser.shouldSendWelcomeEmail && upgradedUser.email) {
      try {
        await sendWelcomeEmail({
          to: upgradedUser.email,
          name: upgradedUser.name,
        });
        await markWelcomeEmailSent(upgradedUser.uid);
      } catch (emailError) {
        console.error("Welcome email send error:", emailError);
      }
    }

    return NextResponse.json({
      success: true,
      tier: upgradedUser.tier,
      googleAccessEmail: upgradedUser.googleAccessEmail,
      driveAccessGranted:
        Boolean(upgradedUser.googleAccessEmail) && configuredResourceIds.length > 0,
    });
  } catch (err) {
    console.error("Upgrade error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upgrade" },
      { status: err instanceof Error ? 400 : 500 }
    );
  }
}
