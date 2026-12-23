import { notifyAdmin } from "@/lib/server/adminActivity";
import { getAdminAuth, getAdminDb, getResolvedAdminStorageBucket } from "@/lib/firebaseAdmin";

const USER_SCOPED_ITEM_COLLECTIONS = [
  "bookmarks",
  "mockAttempts",
  "quizAttempts",
  "videoProgress",
  "vivaAttempts",
];

async function deleteCollectionItems(
  collectionRef: FirebaseFirestore.CollectionReference<FirebaseFirestore.DocumentData>
) {
  const batchSize = 300;

  while (true) {
    const snapshot = await collectionRef.limit(batchSize).get();
    if (snapshot.empty) {
      return;
    }

    const batch = getAdminDb().batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function deleteUserScopedDoc(collectionName: string, uid: string) {
  const docRef = getAdminDb().collection(collectionName).doc(uid);
  await deleteCollectionItems(docRef.collection("items"));
  await docRef.delete();
}

async function deleteCandidateCertificates(uid: string) {
  const db = getAdminDb();
  const records = await db.collection("users").doc(uid).collection("certificates").get();
  if (records.empty) return;
  const bucket = await getResolvedAdminStorageBucket();
  for (const record of records.docs) {
    const token = record.get("token");
    const batch = db.batch();
    if (typeof token === "string" && /^[a-f0-9]{32}$/.test(token)) {
      await bucket.file("certificates/" + token + ".pdf").delete({ ignoreNotFound: true });
      batch.delete(db.collection("certificateVerification").doc(token));
    }
    batch.delete(record.ref);
    await batch.commit();
  }
}

async function deleteAppDevicesForUid(uid: string) {
  while (true) {
    const snapshot = await getAdminDb()
      .collection("appDevices")
      .where("uid", "==", uid)
      .limit(300)
      .get();

    if (snapshot.empty) {
      return;
    }

    const batch = getAdminDb().batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }
}

async function deleteFirebaseAuthUser(uid: string) {
  try {
    await getAdminAuth().deleteUser(uid);
  } catch (error: unknown) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code !== "auth/user-not-found") {
      throw error;
    }
  }
}

export async function deleteAppAccount(params: {
  authUid: string;
  canonicalUid: string;
  email?: string | null;
}) {
  const userIds = Array.from(new Set([params.authUid, params.canonicalUid].filter(Boolean)));

  await Promise.all(
    userIds.flatMap((uid) => [
      getAdminDb().collection("users").doc(uid).delete(),
      getAdminDb().collection("userStats").doc(uid).delete(),
      deleteAppDevicesForUid(uid),
      deleteCandidateCertificates(uid),
      ...USER_SCOPED_ITEM_COLLECTIONS.map((collectionName) =>
        deleteUserScopedDoc(collectionName, uid)
      ),
    ])
  );

  await deleteFirebaseAuthUser(params.authUid);
  await notifyAdmin({ group: "Users", key: "deleted:" + params.canonicalUid,
    title: "Account deleted", preview: "A candidate completed account deletion.", url: "/dashboard/users" });

  return {
    success: true,
    deletedUserIds: userIds,
  };
}
