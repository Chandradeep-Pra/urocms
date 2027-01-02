import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { getAllowedAdminEmails } from "./adminAccess";
import {
  groups,
  indexed,
  preferences,
  transition,
  type Activity,
  type Registration,
  type Group,
  type Action,
  type Selection,
  type Summary,
  type Page,
} from "@/lib/adminActivity";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
function mailbox(email: string) {
  return getAdminDb()
    .collection("adminNotificationStates")
    .doc(hash(email.trim().toLowerCase()));
}

type Event = {
  group: Group;
  key: string;
  title: string;
  preview: string;
  url: string;
  detail?: string;
  critical?: boolean;
  rollup?: string;
  registrationEmail?: string;
};

// Called after source writes commit. Never publish these events to the student feed.
export async function notifyAdmin(event: Event) {
  try {
    const time = Date.now();
    const eventId = hash(event.group + ":" + event.key);
    await Promise.all(
      getAllowedAdminEmails().map(async (email) => {
        const box = mailbox(email);
        await getAdminDb().runTransaction(
          async (tx) => {
            const receipt = box.collection("events").doc(eventId);
            const [settings, seen] = await tx.getAll(box, receipt);
            if (seen.exists) return;
            const prefs = preferences(settings.get("preferences"));
            const id =
              prefs.summaries && event.rollup
                ? hash(
                    event.group +
                      ":" +
                      event.rollup +
                      ":" +
                      Math.floor(time / 86400000),
                  )
                : eventId;
            const ref = box.collection("items").doc(id);
            const old =
              id === eventId
                ? undefined
                : ((await tx.get(ref)).get("item") as Activity | undefined);
            tx.create(receipt, { time, itemId: id });
            if (
              prefs.muted.includes(event.group) ||
              (prefs.criticalOnly && !event.critical)
            )
              return;
            const item: Activity = {
              id,
              group: event.group,
              time,
              title: event.title.slice(0, 160),
              preview: event.preview.slice(0, 300),
              detail: (event.detail || event.preview).slice(0, 6000),
              url: event.url,
              critical: !!event.critical,
              unread: true,
              starred: old?.starred ?? false,
              archived: false,
              occurrences: (old?.occurrences || 0) + 1,
            };
            if (event.rollup === "registration" && id !== eventId) {
              tx.create(ref.collection("registrations").doc(eventId), {
                name: event.preview, email: event.registrationEmail ?? "", time, url: event.url,
              });
            }
            tx.set(ref, indexed(item));
            tx.set(
              box,
              {
                version: randomUUID(),
                latest: { time, title: item.title, group: item.group },
                counts: {
                  [event.group]: FieldValue.increment(old?.unread ? 0 : 1),
                },
              },
              { merge: true },
            );
          },
          { maxAttempts: 3 },
        );
      }),
    );
  } catch {
    console.error("Admin activity write failed", event.group);
  }
}

export async function getItem(email: string, id: string) {
  return (
    (await mailbox(email).collection("items").doc(id).get()).get("item") || null
  );
}
export async function registrations(email:string, id:string): Promise<Registration[]> {
  const item: Activity | null = await getItem(email,id);
  if (!item || item.group !== "Users" || item.title !== "New registration" || item.occurrences < 2) return [];
  const box = mailbox(email);
  const saved = await box.collection("items").doc(id).collection("registrations").get();
  const rows = new Map(saved.docs.map(d => [d.id, d.data() as Registration]));
  // Legacy groups saved only the last name. Match profile completions to this inbox's receipts.
  if (rows.size < item.occurrences) {
    const start = Math.floor(item.time / 86400000) * 86400000;
    const users = await getAdminDb().collection("users")
      .where("profileCompletedAt", ">=", new Date(start - 60000).toISOString())
      .where("profileCompletedAt", "<", new Date(start + 86400000).toISOString())
      .select("name","email").get();
    const candidates = users.docs.map(user => ({user,key:hash("Users:profile:" + user.id)}))
      .filter(({key}) => !rows.has(key));
    for (let i=0; i<candidates.length; i+=200) {
      const batch = candidates.slice(i,i+200);
      const receipts = await getAdminDb().getAll(...batch.map(({key}) => box.collection("events").doc(key)));
      const individual = await getAdminDb().getAll(...batch.map(({key}) => box.collection("items").doc(key)));
      receipts.forEach((receipt,j) => {
        if (individual[j].exists || receipt.get("itemId")) return;
        const time = receipt.get("time");
        if (typeof time !== "number" || time < start || time > item.time) return;
        const {user,key} = batch[j];
        // Ungrouped registrations have their own item and must be excluded.
        rows.set(key,{name:String(user.get("name") || ""),email:String(user.get("email") || ""),
          time,url:"/dashboard/users/"+encodeURIComponent(user.id)});
      });
    }
  }
  return [...rows.values()].sort((a,b)=>b.time-a.time).slice(0,item.occurrences);
}

export async function summary(email: string): Promise<Summary> {
  const data = (await mailbox(email).get()).data();
  return {
    counts: data?.counts || {},
    preferences: preferences(data?.preferences),
    version: data?.version || "empty",
    latest: data?.latest,
  };
}

export async function listActivity(
  email: string,
  selection: Selection,
  limit = 25,
): Promise<Page> {
  const field = "keys." + selection.view + (selection.group || "");
  const collection = mailbox(email).collection("items");
  let query = collection.orderBy(field, selection.oldest ? "asc" : "desc");
  if (selection.from) query = query.where(field, ">=", selection.from + "-");
  if (selection.to) query = query.where(field, "<", selection.to + "-");
  if (selection.cursor) query = query.startAfter(selection.cursor);
  const needle = selection.search?.toLowerCase().trim();
  const size = needle ? 150 : limit;
  const snapshot = await query.limit(size + 1).get();
  const items: Activity[] = [];
  let cursor = null;
  for (const doc of snapshot.docs) {
    if (items.length === limit || doc === snapshot.docs[size])
      return { items, cursor };
    cursor = doc.get(field);
    const item = doc.get("item") as Activity;
    if (
      !needle ||
      [item.title, item.preview, item.detail]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    )
      items.push(item);
  }
  return { items, cursor: null };
}

export async function changeActivity(
  email: string,
  ids: string[],
  action: Action,
  cutoff?: number,
) {
  const box = mailbox(email);
  await getAdminDb().runTransaction(async (tx) => {
    const docs = await tx.getAll(
      ...ids.map((id) => box.collection("items").doc(id)),
    );
    const counts: Record<string, number> = {};
    for (const doc of docs) {
      const item = doc.get("item") as Activity | undefined;
      if (!item || (cutoff && item.time > cutoff)) continue;
      const next = transition(item, action);
      tx.set(doc.ref, indexed(next));
      counts[item.group] =
        (counts[item.group] || 0) + Number(next.unread) - Number(item.unread);
    }
    const changes = Object.fromEntries(
      Object.entries(counts).map(([key, n]) => [key, FieldValue.increment(n)]),
    );
    tx.set(
      box,
      {
        version: randomUUID(),
        ...(Object.keys(changes).length ? { counts: changes } : {}),
      },
      { merge: true },
    );
  });
}

export async function markRead(email: string, group?: Group) {
  const cutoff = Date.now();
  for (const category of group ? [group] : groups) {
    let cursor: string | undefined;
    do {
      const page = await listActivity(
        email,
        { view: "Unread", group: category, to: cutoff + 1, cursor },
        100,
      );
      if (page.items.length)
        await changeActivity(
          email,
          page.items.map((i) => i.id),
          "read",
          cutoff,
        );
      cursor = page.cursor || undefined;
    } while (cursor);
  }
}
export async function savePreferences(
  email: string,
  value: ReturnType<typeof preferences>,
) {
  await mailbox(email).set(
    { preferences: preferences(value), version: randomUUID() },
    { merge: true },
  );
}
