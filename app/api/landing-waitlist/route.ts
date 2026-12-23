import { NextRequest, NextResponse } from "next/server";
import { FieldPath } from "firebase-admin/firestore";
import { requireAdminSession } from "@/lib/server/adminAccess";
import { getAdminDb } from "@/lib/firebaseAdmin";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { response } = await requireAdminSession(req);
  if (response) return response;

  const cursor = req.nextUrl.searchParams.get("cursor");
  const country = req.nextUrl.searchParams.get("country") || "";
  const sort = req.nextUrl.searchParams.get("sort") || "desc";
  if (country.length > 200 || (sort !== "asc" && sort !== "desc")) {
    return NextResponse.json({ error: "Invalid waitlist filter or sort." }, { status: 400 });
  }
  let position: { time: string; id: string } | null = null;
  if (cursor) {
    try {
      if (cursor.length > 1024) throw new Error();
      const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      if (typeof value.time !== "string" || !Number.isFinite(Date.parse(value.time)) ||
          typeof value.id !== "string" || !/^[^/]{1,150}$/.test(value.id)) throw new Error();
      position = value;
    } catch {
      return NextResponse.json({ error: "Invalid waitlist cursor." }, { status: 400 });
    }
  }

  try {
    const collection = getAdminDb().collection("joinlist");
    const entry = req.nextUrl.searchParams.get("entry");
    if (entry && /^[a-zA-Z0-9]{20}$/.test(entry)) {
      const doc = await collection.doc(entry).get();
      const data = doc.data();
      const items = data ? [{ id: doc.id, name: data.name, phone: data.phone, country: data.country, title: data.title,
        currentInstitute: data.currentInstitute, note: data.note, createdAt: data.createdAt, email: data.email }] : [];
      return NextResponse.json({ items, total: items.length, nextCursor: null, countries: [] }, { headers: { "Cache-Control": "private, no-store" } });
    }
    let query = collection.orderBy("createdAt", sort).orderBy(FieldPath.documentId(), sort);
    if (position) query = query.startAfter(position.time, position.id);
    const [pageSnapshot, countryMatches, count, countrySnapshot] = await Promise.all([
      country ? Promise.resolve(null) : query.limit(26).get(),
      country ? collection.where("country", "==", country).get() : Promise.resolve(null),
      country ? Promise.resolve(null) : collection.count().get(),
      req.nextUrl.searchParams.get("countries") === "1" ? collection.select("country").get() : Promise.resolve(null),
    ]);
    // A single-field country query works without a composite Firestore index.
    const compare = (a: { time: string; id: string }, b: { time: string; id: string }) =>
      a.time < b.time ? -1 : a.time > b.time ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    const direction = sort === "asc" ? 1 : -1;
    const key = (doc: { id: string; get: (field: string) => unknown }) => ({
      id: doc.id, time: String(doc.get("createdAt") || ""),
    });
    const matchingDocs = countryMatches?.docs.sort((a, b) => direction * compare(key(a), key(b)));
    const docs = matchingDocs
      ? matchingDocs.filter(doc => !position || direction * compare(key(doc), position) > 0).slice(0, 26)
      : pageSnapshot?.docs ?? [];
    const countries = countrySnapshot ? [...new Set(countrySnapshot.docs
      .map(doc => doc.get("country"))
      .filter((value): value is string => typeof value === "string" && Boolean(value.trim())))].sort((a, b) => a.localeCompare(b)) : undefined;
    const items = docs.slice(0, 25).map(doc => {
      const data = doc.data();
      const text = (key: string) => typeof data[key] === "string" ? data[key] : "";
      return { id: doc.id, name: text("name"), email: text("email"), phone: text("phone"),
        country: text("country"), title: text("title"), currentInstitute: text("currentInstitute"),
        note: text("note"), createdAt: text("createdAt") };
    });
    const last = items.at(-1);
    const nextCursor = docs.length > 25 && last
      ? Buffer.from(JSON.stringify({ time: last.createdAt, id: last.id })).toString("base64url") : null;
    return NextResponse.json({ items, total: countryMatches?.size ?? count?.data().count ?? 0, nextCursor, countries },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    console.error("Landing waitlist could not be loaded.");
    return NextResponse.json({ error: "Unable to load waitlist. Please try again." }, { status: 500 });
  }
}
