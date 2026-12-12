import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import {
  getVideoProgressCollection,
  toPositiveNumber,
  getUserStatsRef,
} from "@/lib/server/candidateProgress";
import { FieldValue } from "firebase-admin/firestore";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";
import { requireAppUser } from "@/lib/server/appSession";
import { after } from "next/server";
import { automaticallyIssueCourses } from "@/lib/server/certificates";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAppUser(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const body = await req.json();

    const lastPositionSeconds = toPositiveNumber(body?.lastPositionSeconds);
    const watchedSeconds = toPositiveNumber(body?.watchedSeconds, lastPositionSeconds);
    const durationSeconds = toPositiveNumber(body?.durationSeconds);
    const bookmarked = Boolean(body?.bookmarked);

    if (durationSeconds <= 0) {
      return NextResponse.json(
        { error: "durationSeconds must be greater than 0" },
        { status: 400 }
      );
    }

    const videoRef = getAdminDb().collection("videoItems").doc(id);
    const videoDoc = await videoRef.get();

    if (!videoDoc.exists) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 });
    }

    const progressRef = getVideoProgressCollection(auth.user.uid).doc(id);
    const video = videoDoc.data() ?? {};
    const threshold = Boolean(body?.completed) || watchedSeconds / durationSeconds >= 0.9;
    const access = threshold ? (await buildAppContentAccessContext(auth.user)).getVideoAccess({
      id, sectionId: video.sectionId, effectiveAccessTier: video.effectiveAccessTier, accessTier: video.accessTier,
    }) : null;
    const canComplete = threshold && access?.allowed && access.mode === "full";
    const stats = getUserStatsRef(auth.user.uid);
    const {progress, newlyCompleted} = await getAdminDb().runTransaction(async tx => {
      const existingDoc = await tx.get(progressRef);
      const existing = existingDoc.data() ?? {};
      const highestWatched = Math.max(toPositiveNumber(existing.watchedSeconds), watchedSeconds);
      const completed = existing.completed === true || !!canComplete;
      const now = new Date().toISOString();
      const row = {
        videoId: id, sectionId: video.sectionId ?? null, title: String(video.title ?? "Untitled Video"),
        durationSeconds, watchedSeconds: highestWatched, lastPositionSeconds,
        percentComplete: Math.min(100, Number((100 * highestWatched / durationSeconds).toFixed(2))),
        completed, completedAt: completed ? existing.completedAt || (existing.completed && existing.lastWatchedAt) || now : null,
        bookmarked: typeof body?.bookmarked === "boolean" ? bookmarked : !!existing.bookmarked,
        lastWatchedAt: now, updatedAt: now, watchSessionsCount: Math.max(1, Number(existing.watchSessionsCount) || 0),
      };
      tx.set(progressRef, row, {merge:true});
      tx.set(stats, {
        videosStarted: FieldValue.increment(existingDoc.exists ? 0 : 1),
        videosCompleted: FieldValue.increment(!existing.completed && completed ? 1 : 0),
        totalWatchMinutes: FieldValue.increment((highestWatched - toPositiveNumber(existing.watchedSeconds)) / 60),
        lastActivityAt: now, updatedAt: now,
      }, {merge:true});
      return {progress:row, newlyCompleted:!existing.completed && completed};
    });
    if (newlyCompleted) after(async () => {
      try { await automaticallyIssueCourses(auth.user.uid); }
      catch { console.error("Automatic course certificate check failed; scheduled retry will follow."); }
    });
    return NextResponse.json({success:true, progress});
  } catch (error) {
    console.error("Video progress save error:", error);
    return NextResponse.json({ error: "Failed to save video progress" }, { status: 500 });
  }
}
