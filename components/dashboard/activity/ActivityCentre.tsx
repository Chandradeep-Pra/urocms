"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Mail,
  MailOpen,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  groups,
  views,
  transition,
  type Action,
  type Activity,
  type Group,
  type Page,
  type View,
} from "@/lib/adminActivity";
import { Icon, relative, request, useInbox } from "./Inbox";

const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-800 disabled:opacity-40";
const small =
  "rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700 disabled:opacity-40";
function Settings() {
  const { preferences: prefs, save, busy } = useInbox();
  return (
    <Dialog>
      <DialogTrigger className={btn}>
        <SlidersHorizontal size={15} />
        Preferences
      </DialogTrigger>
      <DialogContent className="rounded-2xl bg-white">
        <DialogHeader>
          <DialogTitle>Notification preferences</DialogTitle>
          <DialogDescription>
            Choose which new events appear in your dashboard. Existing activity
            stays in your inbox.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {groups.map((g) => (
            <label
              key={g}
              className="flex items-center gap-2 rounded-xl border p-2 text-sm"
            >
              <Icon group={g} />
              {g}
              <input
                className="ml-auto accent-teal-700"
                type="checkbox"
                disabled={busy}
                checked={!prefs.muted.includes(g)}
                onChange={(e) =>
                  void save({
                    action: "preferences",
                    preferences: {
                      ...prefs,
                      muted: e.target.checked
                        ? prefs.muted.filter((m) => m !== g)
                        : [...prefs.muted, g],
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
        {(
          [
            ["criticalOnly", "Receive critical events only"],
            [
              "summaries",
              "Group registrations, mock submissions and repeated failures by day",
            ],
            ["alerts", "Show a toast for new activity"],
            ["sound", "Play a sound for new activity"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="accent-teal-700"
              disabled={busy}
              checked={prefs[key]}
              onChange={(e) =>
                void save({
                  action: "preferences",
                  preferences: { ...prefs, [key]: e.target.checked },
                })
              }
            />
            {label}
          </label>
        ))}
      </DialogContent>
    </Dialog>
  );
}

function Tools({
  item,
  act,
}: {
  item: Activity;
  act: (action: Action, item: Activity) => void;
}) {
  const { busy } = useInbox();
  return (
    <div className="flex gap-0.5">
      {(
        [
          [
            item.starred ? "unstar" : "star",
            item.starred ? "Remove star" : "Star",
            Star,
          ],
          [
            item.archived ? "restore" : "archive",
            item.archived ? "Restore" : "Archive",
            item.archived ? ArchiveRestore : Archive,
          ],
          ...(!item.archived
            ? [
                [
                  item.unread ? "read" : "unread",
                  item.unread ? "Mark as read" : "Mark as unread",
                  item.unread ? MailOpen : Mail,
                ] as const,
              ]
            : []),
        ] as const
      ).map(([action, label, Glyph]) => (
        <button
          key={action}
          className={small}
          disabled={busy}
          title={label}
          aria-label={label}
          onClick={() => act(action, item)}
        >
          <Glyph
            size={15}
            className={
              action === "unstar" ? "fill-amber-400 text-amber-500" : ""
            }
          />
        </button>
      ))}
    </div>
  );
}

function RegistrationList({item}:{item:Activity}) {
  const [rows,setRows] = useState<import("@/lib/adminActivity").Registration[]>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    request<import("@/lib/adminActivity").Registration[]>("?registrations=1&id="+item.id,undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setRows(data)})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    return ()=>controller.abort();
  },[item.id]);
  if (failed) return <p role="alert">Could not load registrations.</p>;
  if (!rows) return <p role="status">Loading registrations…</p>;
  return <div className="min-w-0 divide-y divide-slate-100">
    {rows.map(row=><Link key={row.url} href={row.url} className="block break-words py-3 hover:text-teal-700">
      <span className="block text-sm font-semibold">{row.name || "View profile"}</span>
      <span className="block text-sm">{row.email}</span>
      <time className="text-xs text-slate-500">{new Date(row.time).toLocaleString()}</time>
    </Link>)}
    {rows.length < item.occurrences && <p className="py-2 text-xs">Recovered {rows.length} of {item.occurrences} registrations.</p>}
  </div>;
}

function grouped(item:Activity) {
  return item.group==="Users" && item.title==="New registration" && item.occurrences>1;
}

function dateLimit(value: string, next = false) {
  const date = new Date(value + "T00:00:00");
  if (next) date.setDate(date.getDate() + 1);
  return String(date.getTime());
}

export default function ActivityCentre() {
  const params = useSearchParams();
  return (
    <Workspace
      key={params.toString()}
      initial={params.get("group")}
      target={params.get("id")}
    />
  );
}
function Workspace({
  initial,
  target,
}: {
  initial: string | null;
  target: string | null;
}) {
  const { total, counts, version, busy, offline, refresh, save } = useInbox();
  const [group, setGroup] = useState<Group | undefined>(
    groups.find((g) => g === initial),
  );
  const [view, setView] = useState<View>("All");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [oldest, setOldest] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [checked, setChecked] = useState<string[]>([]);
  const [collapsed, setCollapsed] = useState<Group[]>([]);
  const [selected, setSelected] = useState<Activity | null>(null);
  const [feed, setFeed] = useState<Page & { key: string }>({
    items: [],
    cursor: null,
    key: "",
  });
  const [failed, setFailed] = useState("");
  const [retry, setRetry] = useState(0);
  const params = new URLSearchParams({ view });
  if (group) params.set("group", group);
  if (query.trim()) params.set("search", query.trim());
  if (from) params.set("from", dateLimit(from));
  if (to) params.set("to", dateLimit(to, true));
  if (oldest) params.set("oldest", "1");
  if (pages.length) params.set("cursor", pages[pages.length - 1]);
  const key = "?" + params.toString();
  const loading = feed.key !== key;
  const items = loading ? [] : feed.items;
  const invalid = !!from && !!to && from > to;
  useEffect(() => {
    if (invalid) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        request<Page>(key, undefined, controller.signal)
          .then((page) => {
            if (controller.signal.aborted) return;
            setFeed({ ...page, key });
            setFailed("");
            setChecked((ids) =>
              ids.filter((id) => page.items.some((i) => i.id === id)),
            );
            setSelected((s) => page.items.find((i) => i.id === s?.id) || s);
          })
          .catch(() => {
            if (!controller.signal.aborted) setFailed(key);
          });
      },
      query ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, version, query, invalid, retry]);
  useEffect(() => {
    if (!target) return;
    const controller = new AbortController();
    request<Activity | null>(
      "?id=" + encodeURIComponent(target),
      undefined,
      controller.signal,
    )
      .then((item) => {
        if (controller.signal.aborted) return;
        if (!item) {
          setFailed("detail");
          return;
        }
        setSelected(item);
        if (item.unread)
          void save({ action: "read", ids: [item.id] }).then((ok) => {
            if (ok)
              setSelected((s) =>
                s?.id === item.id ? transition(s, "read") : s,
              );
          });
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed("detail");
      });
    return () => controller.abort();
  }, [target, save]);
  function reset() {
    setPages([]);
    setChecked([]);
    setSelected(null);
    setCollapsed([]);
  }
  async function act(action: Action, item?: Activity) {
    if (busy) return;
    const ids = item ? [item.id] : checked;
    const before = feed,
      old = selected;
    const update = (i: Activity) =>
      ids.includes(i.id) ? transition(i, action) : i;
    setFeed({ ...feed, items: feed.items.map(update) });
    if (selected) setSelected(update(selected));
    if (await save({ action, ids })) setChecked([]);
    else {
      setFeed(before);
      setSelected(old);
    }
  }
  function readAll(category?: Group) {
    void save({ action: "readAll", group: category }).then((ok) => {
      if (ok)
        setSelected((s) =>
          s && (!category || s.group === category) ? transition(s, "read") : s,
        );
    });
  }
  const shown = groups
    .filter((g) => items.some((i) => i.group === g))
    .sort(
      (a, b) =>
        items.findIndex((i) => i.group === a) -
        items.findIndex((i) => i.group === b),
    );
  return (
    <div className="space-y-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-teal-700 text-white">
            <Bell size={22} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Notifications
            </h1>
            <p className="text-sm text-slate-500" aria-live="polite">
              {total
                ? total + " unread across your dashboard"
                : "No unread notifications"}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button
            title="Refresh"
            aria-label="Refresh"
            className={btn}
            onClick={() => {
              refresh();
              setRetry((r) => r + 1);
            }}
          >
            <RefreshCw size={15} />
          </button>
          <Settings />
          <button
            className={btn}
            disabled={!total || busy}
            onClick={() => readAll()}
          >
            <CheckCheck size={16} />
            Mark all as read
          </button>
        </div>
      </header>
      {(offline || failed) && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800"
        >
          Activity could not be refreshed.{" "}
          <button
            className="underline"
            onClick={() => {
              refresh();
              setRetry((r) => r + 1);
              setFailed("");
            }}
          >
            Retry
          </button>
        </div>
      )}
      <div className="flex min-h-[70vh] items-start rounded-2xl border border-slate-200 bg-white shadow-sm">
        <aside className="sticky top-0 w-48 shrink-0 space-y-1 p-3">
          <p className="px-2 py-3 text-[11px] font-semibold uppercase tracking-widest text-slate-500">
            Groups
          </p>
          {[undefined, ...groups].map((g) => (
            <button
              key={g || "all"}
              aria-pressed={group === g}
              onClick={() => {
                reset();
                setGroup(g);
              }}
              className={
                "flex w-full items-center gap-2 rounded-xl p-2 text-sm font-medium " +
                (group === g
                  ? "bg-teal-50 text-teal-800"
                  : "text-slate-600 hover:bg-slate-50")
              }
            >
              {g ? (
                <Icon group={g} />
              ) : (
                <span className="grid size-8 place-items-center">
                  <Inbox size={17} />
                </span>
              )}
              {g || "All activity"}
              <span className="ml-auto text-xs tabular-nums">
                {(g ? counts[g] : total) || ""}
              </span>
            </button>
          ))}
        </aside>
        <div className="min-w-0 flex-1 self-stretch border-l border-slate-100">
          <div className="space-y-3 border-b border-slate-100 p-4">
            <div className="flex flex-wrap gap-1">
              {views.map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => {
                    reset();
                    setView(v);
                  }}
                  className={
                    "rounded-full px-3 py-1.5 text-sm font-medium " +
                    (view === v
                      ? "bg-teal-700 text-white"
                      : "text-slate-500 hover:bg-slate-100")
                  }
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <label className="flex min-w-40 flex-1 items-center gap-2 rounded-lg border px-3 py-2">
                <Search size={15} />
                <input
                  type="search"
                  aria-label="Search activity"
                  maxLength={120}
                  value={query}
                  onChange={(e) => {
                    reset();
                    setQuery(e.target.value);
                  }}
                  className="min-w-0 flex-1 outline-none"
                  placeholder="Search activity"
                />
              </label>
              <input
                aria-label="From date"
                type="date"
                className="rounded-lg border p-2"
                value={from}
                onChange={(e) => {
                  reset();
                  setFrom(e.target.value);
                }}
              />
              <span>to</span>
              <input
                aria-label="Through date"
                type="date"
                className="rounded-lg border p-2"
                value={to}
                onChange={(e) => {
                  reset();
                  setTo(e.target.value);
                }}
              />
              <select
                aria-label="Date order"
                className="rounded-lg border bg-white p-2"
                value={oldest ? "old" : "new"}
                onChange={(e) => {
                  reset();
                  setOldest(e.target.value === "old");
                }}
              >
                <option value="new">Newest first</option>
                <option value="old">Oldest first</option>
              </select>
            </div>
            {checked.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span>{checked.length} selected</span>
                {(
                  [
                    "read",
                    "unread",
                    "star",
                    "unstar",
                    view === "Archived" ? "restore" : "archive",
                  ] as const
                ).map((a) => (
                  <button
                    key={a}
                    disabled={busy}
                    className={btn + " capitalize"}
                    onClick={() => void act(a)}
                  >
                    {a}
                  </button>
                ))}
                <button onClick={() => setChecked([])}>Clear</button>
              </div>
            )}
          </div>
          {invalid || !items.length ? (
            <div className="grid justify-items-center gap-3 px-5 py-24 text-center text-sm text-slate-500">
              <Inbox size={32} className="text-teal-600" />
              {invalid
                ? "Choose an end date on or after the start date."
                : failed === key
                  ? "Activity unavailable"
                  : loading
                    ? "Loading activity…"
                    : feed.cursor
                      ? "No matches in this batch. Continue to the next page."
                      : view === "Unread"
                        ? "You’re all caught up."
                        : "No notifications to show."}
            </div>
          ) : (
            shown.map((g) => {
              const rows = items.filter((i) => i.group === g),
                fold = collapsed.includes(g);
              return (
                <section key={g}>
                  <div className="flex items-center gap-2 border-y border-slate-100 bg-slate-50/70 px-4 py-2">
                    <button
                      aria-expanded={!fold}
                      onClick={() =>
                        setCollapsed(
                          fold
                            ? collapsed.filter((x) => x !== g)
                            : [...collapsed, g],
                        )
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold"
                    >
                      <ChevronDown
                        size={14}
                        className={fold ? "-rotate-90" : ""}
                      />
                      <Icon group={g} />
                      {g}
                      {!!counts[g] && (
                        <span className="rounded-full bg-teal-100 px-2 text-xs text-teal-800">
                          {counts[g]} unread
                        </span>
                      )}
                    </button>
                    {!!counts[g] && (
                      <button
                        disabled={busy}
                        title="Mark entire group as read"
                        aria-label={"Mark " + g + " as read"}
                        className={small}
                        onClick={() => readAll(g)}
                      >
                        <CheckCheck size={16} />
                      </button>
                    )}
                  </div>
                  {!fold &&
                    rows.map((i) => (
                      <div
                        key={i.id}
                        className={
                          "group flex items-center gap-3 border-b border-slate-100 px-4 py-3 hover:bg-slate-50 " +
                          (selected?.id === i.id
                            ? "bg-teal-50 shadow-[inset_3px_0_0_#0f766e]"
                            : i.unread
                              ? "bg-teal-50/30"
                              : "")
                        }
                      >
                        <input
                          type="checkbox"
                          aria-label={"Select " + i.title}
                          className="accent-teal-700"
                          checked={checked.includes(i.id)}
                          onChange={(e) =>
                            setChecked(
                              e.target.checked
                                ? [...checked, i.id]
                                : checked.filter((id) => id !== i.id),
                            )
                          }
                        />
                        <button
                          className="min-w-0 flex-1 text-left"
                          onClick={() => {
                            setSelected(i);
                            if (i.unread && !busy)
                              void save({ action: "read", ids: [i.id] }).then(
                                (ok) => {
                                  if (ok)
                                    setSelected((s) =>
                                      s?.id === i.id
                                        ? transition(s, "read")
                                        : s,
                                    );
                                },
                              );
                          }}
                        >
                          <div className="flex items-center gap-2">
                            {i.unread && (
                              <span className="size-2 shrink-0 rounded-full bg-teal-600" />
                            )}
                            <span
                              className={
                                "truncate text-sm " +
                                (i.unread ? "font-semibold" : "text-slate-700")
                              }
                            >
                              {grouped(i) ? i.occurrences+" new registrations" : i.title}
                            </span>
                            {!grouped(i) && i.occurrences > 1 && (
                              <span className="text-xs font-semibold text-teal-700">
                                ×{i.occurrences}
                              </span>
                            )}
                            {i.critical && (
                              <span className="text-xs font-semibold text-rose-700">
                                Critical
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-slate-500">
                            {i.preview}
                          </p>
                        </button>
                        <div className="flex flex-col items-end gap-1">
                          <time className="text-xs text-slate-500">
                            {relative(i.time)}
                          </time>
                          <Tools item={i} act={act} />
                        </div>
                      </div>
                    ))}
                </section>
              );
            })
          )}
          <footer className="flex items-center justify-between gap-2 p-4 text-xs text-slate-500">
            <button
              className={btn}
              disabled={!pages.length || loading}
              onClick={() => {
                setPages(pages.slice(0, -1));
                setChecked([]);
              }}
            >
              <ChevronLeft size={14} />
              Previous
            </button>
            Page {pages.length + 1}
            <button
              className={btn}
              disabled={!feed.cursor || loading || invalid}
              onClick={() => {
                setPages([...pages, feed.cursor!]);
                setChecked([]);
              }}
            >
              Next
              <ChevronRight size={14} />
            </button>
          </footer>
        </div>
        {selected && (
          <aside className="sticky top-0 max-h-[90vh] w-[29%] shrink-0 space-y-5 overflow-y-auto border-l border-slate-100 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Icon group={selected.group} />
              {selected.group}
              <button
                className={small + " ml-auto"}
                aria-label="Close details"
                onClick={() => setSelected(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <h2 className="break-words text-lg font-semibold">
                {grouped(selected) ? selected.occurrences+" new registrations" : selected.title}
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                {new Date(selected.time).toLocaleString()}
              </p>
            </div>
            {grouped(selected) ? <>
              <Tools item={selected} act={act} />
              <RegistrationList key={selected.id+selected.time} item={selected} />
            </> : <>
            {selected.occurrences > 1 && (
              <p className="text-xs text-teal-700">
                {selected.occurrences} events · Latest shown
              </p>
            )}
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
              {selected.detail}
            </p>
            <Tools item={selected} act={act} />
            <Link
              className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              href={selected.url}
            >
              Open{" "}
              {selected.group === "Payments" || selected.group === "Purchase Query"
                ? "user"
                : selected.group === "Queries"
                  ? "enquiry"
                  : "source"}
              <ArrowUpRight size={15} />
            </Link>
            </>}
          </aside>
        )}
      </div>
    </div>
  );
}
