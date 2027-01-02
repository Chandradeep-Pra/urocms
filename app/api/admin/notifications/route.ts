import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/server/adminAccess";
import {
  changeActivity,
  getItem,
  registrations,
  listActivity,
  markRead,
  savePreferences,
  summary,
} from "@/lib/server/adminActivity";
import {
  actions,
  groups,
  views,
  type Group,
  type View,
} from "@/lib/adminActivity";

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const invalid = () => json({ error: "Invalid activity request." }, 400);

export async function GET(req: NextRequest) {
  const { session, response } = await requireAdminSession(req);
  if (!session) return response || json({}, 401);
  const params = req.nextUrl.searchParams;
  try {
    if (params.has("summary")) return json(await summary(session.email));
    const id = params.get("id");
    if (id && params.has("registrations")) return /^[a-f0-9]{64}$/.test(id) ? json(await registrations(session.email,id)) : invalid();
    if (id)
      return /^[a-f0-9]{64}$/.test(id)
        ? json(await getItem(session.email, id))
        : invalid();
    if (params.has("preview")) {
      const pages = await Promise.all(
        groups.map((group) =>
          listActivity(session.email, { group, view: "All" }, 3),
        ),
      );
      return json(pages.flatMap((page) => page.items));
    }
    const group = params.get("group") as Group | null;
    const view = (params.get("view") || "All") as View;
    const cursor = params.get("cursor") || undefined;
    const from = Number(params.get("from")),
      to = Number(params.get("to"));
    const search = params.get("search") || "";
    if (
      (group && !groups.includes(group)) ||
      !views.includes(view) ||
      search.length > 120 ||
      (cursor && !/^\d{13}-[a-f0-9]{64}$/.test(cursor)) ||
      ![from, to].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      return invalid();
    return json(
      await listActivity(session.email, {
        group: group || undefined,
        view,
        from,
        to,
        search,
        cursor,
        oldest: params.has("oldest"),
      }),
    );
  } catch {
    return json({ error: "Could not load activity." }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const { session, response } = await requireAdminSession(req);
  if (!session) return response || json({}, 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return invalid();
  try {
    if (
      body.action === "preferences" &&
      Array.isArray(body.preferences?.muted)
    ) {
      await savePreferences(session.email, body.preferences);
    } else if (
      body.action === "readAll" &&
      (!body.group || groups.includes(body.group))
    ) {
      await markRead(session.email, body.group || undefined);
    } else if (
      actions.includes(body.action) &&
      Array.isArray(body.ids) &&
      body.ids.length &&
      body.ids.length <= 100 &&
      body.ids.every(
        (id: unknown) => typeof id === "string" && /^[a-f0-9]{64}$/.test(id),
      )
    ) {
      await changeActivity(
        session.email,
        [...new Set<string>(body.ids)],
        body.action,
      );
    } else return invalid();
    return json(await summary(session.email));
  } catch {
    return json({ error: "Could not save notification changes." }, 500);
  }
}
