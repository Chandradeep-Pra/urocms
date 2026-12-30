import { assessmentCategory, assessmentLabels } from "@/lib/assessmentCategory";
import { directPeriod, historicStart, expiredMembers, MembershipError, type DirectMember } from "@/lib/courseExpiry";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { AppUserSession } from "@/lib/server/appSession";
import { buildAppContentAccessContext } from "@/lib/server/appContentAccess";
import { sendCourseAssignedEmail } from "@/lib/server/emailService";
import { syncCourseVivaAllowedUsers } from "@/lib/server/vivaService";
import { isVisibleUserDoc, normalizeEmail } from "@/lib/server/userIdentity";

export type CourseAccessTier = "free" | "members";

export type CourseMemberUser = {
  id: string;
  name: string;
  email: string;
};

export type CourseSectionGrant = {
  sectionId: string;
  accessMode: "full" | "partial";
  contentIds: string[];
  vivaMinutes: number;
};

export type CourseMemberAccessGrant = {
  userId: string;
  name: string;
  email: string;
  sectionGrants: CourseSectionGrant[];
};

function normalizeIdList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.map((item) => String(item || "").trim()).filter(Boolean))
  );
}

function normalizeSortOrder(value: unknown): number | null {
  if (typeof value === "string" && !value.trim()) return null;
  if (value === null || typeof value === "undefined") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getCreatedAtMillis(value: unknown) {
  if (!value) return Number.MAX_SAFE_INTEGER;
  if (value instanceof Date) return value.getTime();
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate?: () => Date }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().getTime();
  }

  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

function sortCourseDocs(
  docs: (FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot)[]
) {
  return [...docs].sort((left, right) => {
    const leftData = left.data() ?? {};
    const rightData = right.data() ?? {};
    const leftSort = normalizeSortOrder(leftData.sortOrder);
    const rightSort = normalizeSortOrder(rightData.sortOrder);

    if (leftSort !== null || rightSort !== null) {
      const sortDelta = (leftSort ?? Number.MAX_SAFE_INTEGER) - (rightSort ?? Number.MAX_SAFE_INTEGER);
      if (sortDelta !== 0) return sortDelta;
    }

    const createdDelta =
      getCreatedAtMillis(leftData.createdAt) - getCreatedAtMillis(rightData.createdAt);
    if (createdDelta !== 0) return createdDelta;

    return left.id.localeCompare(right.id);
  });
}

function normalizeCourseMemberAccessGrants(value: unknown) {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => ({
      userId: String(item?.userId || "").trim(),
      name: String(item?.name || "").trim(),
      email: String(item?.email || "").trim().toLowerCase(),
      sectionGrants: Array.isArray(item?.sectionGrants)
        ? item.sectionGrants
            .map((grant: any) => ({
              sectionId: String(grant?.sectionId || "").trim(),
              accessMode: grant?.accessMode === "partial" ? "partial" : "full",
              contentIds: normalizeIdList(grant?.contentIds),
              vivaMinutes: Number.isFinite(Number(grant?.vivaMinutes))
                ? Math.max(0, Number(grant?.vivaMinutes))
                : 0,
            }))
            .filter((grant: CourseSectionGrant) => Boolean(grant.sectionId))
        : [],
    }))
    .filter((item) => Boolean(item.userId));
}

export function normalizeCourseAccessTier(value: unknown): CourseAccessTier {
  return value === "members" || value === "paid" ? "members" : "free";
}

export function createCourseSlug(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function shapeCourseDoc(
  doc: FirebaseFirestore.QueryDocumentSnapshot | FirebaseFirestore.DocumentSnapshot
) {
  const data = doc.data() ?? {};

  return {
    id: doc.id,
    title: String(data.title || ""),
    description: String(data.description || ""),
    slug: String(data.slug || ""),
    sortOrder: normalizeSortOrder(data.sortOrder),
    accessTier: normalizeCourseAccessTier(data.accessTier),
    showOnApp: Boolean(data.showOnApp),
    enrolledOnly: data.enrolledOnly === true,
    memberUserIds: Array.isArray(data.memberUserIds) ? data.memberUserIds : [],
    membershipRevision: Number(data.membershipRevision || 0),
    memberUsers: Array.isArray(data.memberUsers) ? data.memberUsers : [],
    memberAccessGrants: normalizeCourseMemberAccessGrants(data.memberAccessGrants),
    sections: Array.isArray(data.sections) ? data.sections : [],
  };
}

export function parseCreateCourseInput(body: any) {
  return {
    title: String(body?.title || "").trim(),
    description: String(body?.description || "").trim(),
    sortOrder: normalizeSortOrder(body?.sortOrder),
    accessTier: normalizeCourseAccessTier(body?.accessTier),
    showOnApp: Boolean(body?.showOnApp),
  };
}

export function parseUpdateCourseInput(body: any) {
  return {
    title: String(body?.title || "").trim(),
    description: String(body?.description || "").trim(),
    sortOrder: normalizeSortOrder(body?.sortOrder),
    accessTier: normalizeCourseAccessTier(body?.accessTier),
    showOnApp: Boolean(body?.showOnApp),
    sections: Array.isArray(body?.sections) ? body.sections : [],
    membershipRevision: body?.membershipRevision as number | undefined,
    enrolledOnly: typeof body?.enrolledOnly === "boolean" ? body.enrolledOnly : undefined,
    expiryChange: body?.expiryChange as { userId: string; date: string | null; start?: string } | undefined,
    memberUserIds: Array.isArray(body?.memberUserIds) ? body.memberUserIds : [],
    memberAccessGrants: normalizeCourseMemberAccessGrants(body?.memberAccessGrants),
  };
}

export async function listCourses() {
  const snapshot = await getAdminDb().collection("courses").orderBy("createdAt", "asc").get();
  return sortCourseDocs(snapshot.docs).map((doc) => shapeCourseDoc(doc));
}

export async function getCourseById(id: string) {
  const doc = await getAdminDb().collection("courses").doc(id).get();
  if (!doc.exists) return null;
  return shapeCourseDoc(doc);
}

export async function createCourse(
  input: ReturnType<typeof parseCreateCourseInput>,
  included: import("@/lib/courseDetails").Point[] = [],
  banner: import("@/lib/courseDetails").Banner = "kidneys",
) {
  const slug = createCourseSlug(input.title);
  const existingCourses = await getAdminDb().collection("courses").get();
  const nextSortOrder =
    input.sortOrder ??
    existingCourses.docs.reduce((max, doc) => {
      const sortOrder = normalizeSortOrder(doc.data()?.sortOrder);
      return sortOrder === null ? max : Math.max(max, sortOrder);
    }, 0) + 10;

  const docRef = await getAdminDb().collection("courses").add({
    courseDetails: { included, banner },
    title: input.title,
    description: input.description,
    slug,
    sortOrder: nextSortOrder,
    accessTier: input.accessTier,
    showOnApp: input.showOnApp,
    memberUserIds: [],
    memberUsers: [],
    memberAccessGrants: [],
    sections: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return {
    id: docRef.id,
    title: input.title,
    description: input.description,
    slug,
    sortOrder: nextSortOrder,
    accessTier: input.accessTier,
    showOnApp: input.showOnApp,
    memberUserIds: [],
    memberUsers: [],
    memberAccessGrants: [],
    sections: [],
  };
}

async function resolveCourseMemberUsers(memberUserIds: string[]) {
  if (!memberUserIds.length) return [];

  const users = await Promise.all(
    memberUserIds.map(async (userId) => {
      const userDoc = await getAdminDb().collection("users").doc(userId).get();
      if (!userDoc.exists) return null;
      const user = userDoc.data() ?? {};

      return {
        id: userDoc.id,
        name: String(user.name || "").trim(),
        email: String(user.email || "").trim(),
      };
    })
  );

  return users.filter(Boolean) as CourseMemberUser[];
}

async function notifyCourseAssignedUsers(params: {
  userIds: string[];
  users: CourseMemberUser[];
  courseName: string;
}) {
  if (!params.userIds.length) {
    return { attempted: 0, sent: 0, failed: 0, skipped: 0 };
  }

  const userLookup = new Map(params.users.map((user) => [user.id, user]));
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  await Promise.all(
    params.userIds.map(async (userId) => {
      const user = userLookup.get(userId);
      if (!user?.email) {
        skipped += 1;
        return;
      }

      try {
        await sendCourseAssignedEmail({
          to: user.email,
          name: user.name,
          courseName: params.courseName,
        });
        sent += 1;
      } catch (error) {
        failed += 1;
        console.error("Course assignment email failed:", {
          userId,
          email: user.email,
          courseName: params.courseName,
          error,
        });
      }
    })
  );

  return {
    attempted: params.userIds.length,
    sent,
    failed,
    skipped,
  };
}

export async function updateCourse(
  id: string,
  input: ReturnType<typeof parseUpdateCourseInput>
) {
  const previousDoc = await getAdminDb().collection("courses").doc(id).get();
  if (!previousDoc.exists) {
    throw new Error("Course not found");
  }

  const previousData = previousDoc.data() ?? {};
  const previousMemberUserIds = Array.isArray(previousData.memberUserIds)
    ? previousData.memberUserIds
    : [];
  const previousMemberAccessGrants = normalizeCourseMemberAccessGrants(
    previousData.memberAccessGrants
  );
  const previousSections = Array.isArray(previousData.sections) ? previousData.sections : [];
  const membershipRevision = Number(previousData.membershipRevision || 0);
  if (input.membershipRevision !== undefined && input.membershipRevision !== membershipRevision) {
    throw new MembershipError("Course changed in another tab. Reload before saving.");
  }
  const previousMembers: DirectMember[] = previousData.memberUsers || [];
  const prior = new Map(previousMembers.map(member => [member.id, member]));
  const change = input.expiryChange;
  if (change !== undefined && (!change || typeof change.userId !== "string" ||
      !input.memberUserIds.includes(change.userId) ||
      (change.date !== null && (typeof change.date !== "string" || !change.date)))) {
    throw new MembershipError("Invalid direct membership or expiry.");
  }
  const now = new Date();
  const memberUsers = (await resolveCourseMemberUsers(input.memberUserIds)).map(member => ({
    ...member,
    ...directPeriod(prior.get(member.id), change?.userId === member.id ? change.date : undefined,
      previousMemberUserIds.includes(member.id), now),
  }));
  if (change && !memberUsers.some(m => m.id === change.userId)) throw new MembershipError("Member not found.");
  if (change?.start !== undefined) {
    const member = memberUsers.find(m => m.id === change.userId);
    if (!member || member.startsAt || typeof change.start !== "string") {
      throw new MembershipError("Only missing direct start dates can be filled in.");
    }
    member.startsAt = historicStart(change.start, now);
  }
  const expired = expiredMembers(memberUsers, now.getTime());
  const grantUserIds = Array.from(
    new Set(input.memberAccessGrants.map((grant) => grant.userId))
  );
  const grantUsers = await resolveCourseMemberUsers(grantUserIds);
  const grantUserLookup = new Map(grantUsers.map((user) => [user.id, user]));
  const memberAccessGrants = input.memberAccessGrants.map((grant) => {
    const user = grantUserLookup.get(grant.userId);
    return {
      userId: grant.userId,
      name: user?.name || grant.name || "",
      email: user?.email || grant.email || "",
      sectionGrants: grant.sectionGrants,
    };
  });
  const assignmentEmailUsers = Array.from(
    new Map<string, CourseMemberUser>([
      ...memberUsers.map((user) => [user.id, user] as [string, CourseMemberUser]),
      ...memberAccessGrants.map(
        (grant) =>
          [
            grant.userId,
            {
              id: grant.userId,
              name: grant.name,
              email: grant.email,
            },
          ] as [string, CourseMemberUser]
      ),
    ]).values()
  );
  const nextAccessibleUserIds = Array.from(
    new Set([...input.memberUserIds, ...memberAccessGrants.map((grant) => grant.userId)])
  );
  const previousAccessibleUserIds = Array.from(
    new Set([
      ...previousMemberUserIds,
      ...previousMemberAccessGrants.map((grant) => grant.userId),
    ])
  );

  const db = getAdminDb();
  const batch = db.batch();
  batch.update(previousDoc.ref, {
    title: input.title,
    description: input.description,
    slug: createCourseSlug(input.title),
    sortOrder: input.sortOrder,
    accessTier: input.accessTier,
    showOnApp: input.showOnApp,
    memberUserIds: input.memberUserIds,
    memberUsers,
    memberAccessGrants,
    membershipRevision: membershipRevision + 1,
    enrolledOnly: !input.showOnApp && (input.enrolledOnly ?? previousData.enrolledOnly === true),
    nextDirectExpiry: nextExpiry(memberUsers, now.toISOString(), previousData.nextDirectExpiry),
    sections: input.sections,
    updatedAt: FieldValue.serverTimestamp(),
  }, { lastUpdateTime: previousDoc.updateTime! });

  const addedUserIds = nextAccessibleUserIds.filter(userId => !previousAccessibleUserIds.includes(userId));
  const removedUserIds = previousAccessibleUserIds.filter(userId => !nextAccessibleUserIds.includes(userId));
  const refresh = new Set([...addedUserIds, ...removedUserIds]);
  if (change) refresh.add(change.userId);
  for (const userId of refresh) {
    batch.set(db.collection("users").doc(userId), {
      activeCourseIds: removedUserIds.includes(userId) ? FieldValue.arrayRemove(id) : FieldValue.arrayUnion(id),
      updatedAt: now.toISOString(),
    }, { merge: true });
  }
  const [written] = await batch.commit();
  await syncCourseVivaAllowedUsers({
    courseVersion: written.writeTime,
    courseId: id,
    previousSections,
    nextSections: input.sections,
    fullMemberUsers: memberUsers.filter(m => !expired.has(m.id)),
    memberAccessGrants: memberAccessGrants.filter(g => !expired.has(g.userId)),
  });

  const assignmentEmailReport = await notifyCourseAssignedUsers({
    userIds: addedUserIds,
    users: assignmentEmailUsers,
    courseName: input.title,
  });

  return { assignmentEmailReport, memberUsers, membershipRevision: membershipRevision + 1 };
}

function nextExpiry(members: DirectMember[], now: string, pending?: string) {
  // Keep a due cleanup queued if an admin saves before the scheduled run.
  return members.map(m => m.endsAt)
    .filter((end): end is string => !!end && (end > now || (!!pending && end >= pending)))
    .sort()[0] ?? FieldValue.delete();
}

// The job only reconciles cached access. Request-time checks enforce the actual cutoff.
export async function reconcileExpiredMemberships() {
  const db = getAdminDb();
  const now = new Date();
  const due = await db.collection("courses").where("nextDirectExpiry", "<=", now.toISOString()).limit(20).get();
  for (const doc of due.docs) {
    const data = doc.data();
    const members: DirectMember[] = data.memberUsers || [];
    const expired = expiredMembers(members, now.getTime());
    const grants = normalizeCourseMemberAccessGrants(data.memberAccessGrants);
    await syncCourseVivaAllowedUsers({
      courseVersion: doc.updateTime,
      courseId: doc.id, previousSections: data.sections, nextSections: data.sections,
      fullMemberUsers: members.filter(m => !expired.has(m.id)),
      memberAccessGrants: grants.filter(g => !expired.has(g.userId)),
    });
    const batch = db.batch();
    batch.update(doc.ref, { nextDirectExpiry: nextExpiry(members, now.toISOString()) },
      { lastUpdateTime: doc.updateTime });
    for (const member of members) {
      if (expired.has(member.id) && member.endsAt && member.endsAt >= data.nextDirectExpiry) {
        batch.update(db.collection("users").doc(member.id), { activeCourseIds: FieldValue.arrayRemove(doc.id) });
      }
    }
    await batch.commit();
  }
}

export async function deleteCourse(id: string) {
  const courseDoc = await getAdminDb().collection("courses").doc(id).get();
  const courseData = courseDoc.data() ?? {};
  const memberUserIds = Array.isArray(courseData.memberUserIds) ? courseData.memberUserIds : [];
  const memberUsers = Array.isArray(courseData.memberUsers) ? courseData.memberUsers : [];
  const memberAccessGrants = normalizeCourseMemberAccessGrants(courseData.memberAccessGrants);
  const previousSections = Array.isArray(courseData.sections) ? courseData.sections : [];
  const accessibleUserIds = Array.from(
    new Set([...memberUserIds, ...memberAccessGrants.map((grant) => grant.userId)])
  );

  await Promise.all([
    ...accessibleUserIds.map((userId: string) =>
      getAdminDb().collection("users").doc(userId).set(
        {
          activeCourseIds: FieldValue.arrayRemove(id),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    ),
    syncCourseVivaAllowedUsers({
      courseId: id,
      previousSections,
      nextSections: [],
      fullMemberUsers: memberUsers,
      memberAccessGrants: [],
    }),
    getAdminDb().batch().delete(getAdminDb().collection("courses").doc(id))
      .delete(getAdminDb().collection("courseSchedules").doc(id)).commit(),
  ]);
}

export async function loadCourseContentCatalog() {
  const [videoSectionsSnap, chaptersSnap, mocksSnap, vivaCasesSnap] = await Promise.all([
    getAdminDb().collection("videoSections").get(),
    getAdminDb().collection("chapters").where("isActive", "==", true).get(),
    getAdminDb().collection("mocks").get(),
    getAdminDb().collection("vivaCases").where("isActive", "==", true).get(),
  ]);

  const videoSections = videoSectionsSnap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      title: String(data.title || "Untitled Video Section"),
      subtitle: `Access: ${data.accessTier === "paid" ? "Paid" : "Free"}`,
    };
  });

  const chapterQuizzes = chaptersSnap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title || doc.id),
        nodeType: String(data.nodeType || "TEST"),
        parentId: data.parentId || null,
        difficulty: data.difficulty || null,
      };
    })
    .map((item) => ({
      id: item.id,
      title: item.title,
      subtitle:
        item.nodeType === "GROUP"
          ? "Full chapter group"
          : item.parentId
            ? `Quiz node inside ${item.parentId}`
            : item.difficulty
              ? `Quiz node • ${item.difficulty}`
              : "Quiz node",
    }));

  const mocks = mocksSnap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title || "Untitled Mock"),
        type: String(data.type || "mock"),
        category: assessmentCategory(data),
      };
    })
    .filter((item) => item.type === "mock")
    .map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: assessmentLabels[item.category],
    }));

  const grandMocks = mocksSnap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title || "Untitled Grand Mock"),
        type: String(data.type || "mock"),
        category: assessmentCategory(data),
      };
    })
    .filter((item) => item.type === "grand-mock")
    .map((item) => ({
      id: item.id,
      title: item.title,
      subtitle: assessmentLabels[item.category],
    }));

  const aiVivas = vivaCasesSnap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      title: String(data?.case?.title || "Untitled AI Viva"),
      subtitle: data.folderName ? `Folder: ${String(data.folderName)}` : "AI Viva case",
    };
  });

  return {
    videos: videoSections,
    "chapter-quizzes": chapterQuizzes,
    mocks,
    "grand-mocks": grandMocks,
    "ai-vivas": aiVivas,
  };
}

export async function loadCourseMembersCatalog(courseId?: string) {
  const users = getAdminDb().collection("users");
  const snapshot = await (courseId ? users : users.orderBy("createdAt", "desc")).get();

  const periods = courseId
    ? await (await import("./courseEnrollment")).activePeriods(courseId, snapshot.docs)
    : null;
  const visibleUsers = snapshot.docs
    .filter((doc) => isVisibleUserDoc(doc.data() ?? {}))
    .map((doc) => {
      const data = doc.data() ?? {};
      return {
        id: doc.id,
        period: periods?.get(doc.id),
        name: String(data.name || "").trim(),
        email: String(data.email || "").trim(),
        tier: data.tier === "paid" ? "paid" : data.tier === "free" ? "free" : "guest",
        activeCourseIds: Array.isArray(data.activeCourseIds) ? data.activeCourseIds : [],
      };
    });

  const deduped = new Map<string, (typeof visibleUsers)[number]>();

  visibleUsers.forEach((user) => {
    const key = normalizeEmail(user.email) || user.id;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, user);
      return;
    }

    if (existing.period && !user.period) return;
    if (!existing.period && user.period) {
      deduped.set(key, user);
      return;
    }
    if (existing.tier !== "paid" && user.tier === "paid") {
      deduped.set(key, user);
      return;
    }

    if (existing.tier === "guest" && user.tier === "free") {
      deduped.set(key, user);
    }
  });

  return Array.from(deduped.values());
}

export async function listAppCoursesForUser(user: AppUserSession) {
  const accessContext = await buildAppContentAccessContext(user);
  const contentCatalog = await loadCourseContentCatalog();
  const contentLookup = Object.fromEntries(
    Object.entries(contentCatalog).map(([contentType, items]) => [
      contentType,
      new Map(items.map((item) => [item.id, item])),
    ])
  ) as Record<string, Map<string, { id: string; title: string; subtitle?: string }>>;

  return accessContext.courses.map((course) => {
      const courseAccess = accessContext.getCourseAccess(course);
      return {
        id: course.id,
        title: course.title,
        description: course.description,
        slug: course.slug,
        sortOrder: course.sortOrder,
        accessTier: course.accessTier,
        showOnApp: true,
        sectionCount: course.sections.length,
        videoTests: courseAccess.allowed ? course.videoTests.map(({videoId,testKey}: {videoId:string; testKey:string}) => ({videoId,testKey})) : [],
        sections: course.sections.map((section: any) => {
          const sectionAccess = accessContext.getSectionAccess(course, section);
          const items = contentLookup[section.contentType] || new Map();
          const linkedContent = sectionAccess.allowed && Array.isArray(section.linkedContentIds)
            ? section.linkedContentIds
                .map((contentId: string) => items.get(contentId))
                .filter(Boolean)
            : [];

          return {
            ...section,
            access: sectionAccess,
            linkedContent,
          };
        }),
        access: {
          allowed: courseAccess.allowed,
          mode: courseAccess.mode,
          reason: courseAccess.reason,
          required: course.accessTier === "free" ? "free-account" : "course-membership",
        },
      };
    });
}
