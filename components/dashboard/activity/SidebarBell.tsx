"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowUpRight, Bell, ChevronRight } from "lucide-react";
import { groups, type Activity } from "@/lib/adminActivity";
import { Icon, relative, request, useInbox } from "./Inbox";

function Preview() {
  const { version, total, counts } = useInbox();
  const [items, setItems] = useState<Activity[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    request<Activity[]>("?preview", undefined, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setItems(rows);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [version]);
  return (
    <>
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <strong className="text-base">Notifications</strong>
        <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
          {total} unread
        </span>
      </div>
      <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
        {failed || !items?.length ? (
          <p className="p-7 text-center text-sm text-slate-500">
            {failed
              ? "Preview unavailable"
              : items
                ? "No notifications yet"
                : "Loading activity…"}
          </p>
        ) : (
          [...groups]
            .sort((a, b) => Number(!!counts[b]) - Number(!!counts[a]))
            .map((group) => {
              const rows = items.filter((i) => i.group === group);
              if (!rows.length) return null;
              return (
                <section key={group} className="px-3 py-2">
                  <Link
                    href={"/dashboard/activity?group=" + group}
                    className="flex items-center gap-2 px-1 py-1 text-sm font-semibold hover:text-teal-700"
                  >
                    <Icon group={group} />
                    {group}
                    {!!counts[group] && (
                      <span className="rounded-full bg-teal-50 px-2 text-xs text-teal-700">
                        {counts[group]}
                      </span>
                    )}
                    <ChevronRight
                      size={14}
                      className="ml-auto text-slate-400"
                    />
                  </Link>
                  {rows.map((item) => (
                    <Link
                      key={item.id}
                      href={"/dashboard/activity?id=" + item.id}
                      className="flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-slate-50"
                    >
                      <span
                        className={
                          "mt-1.5 size-1.5 shrink-0 rounded-full " +
                          (item.unread ? "bg-teal-600" : "bg-slate-200")
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {item.title}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {item.preview}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {relative(item.time)}
                      </span>
                    </Link>
                  ))}
                </section>
              );
            })
        )}
      </div>
      <Link
        href="/dashboard/activity"
        className="flex items-center justify-center gap-2 border-t border-slate-100 p-4 text-sm font-semibold text-teal-700 hover:bg-teal-50"
      >
        View all activity <ArrowUpRight size={15} />
      </Link>
    </>
  );
}

export function SidebarBell({ collapsed }: { collapsed: boolean }) {
  const { total, offline, refresh, latest } = useInbox();
  const [position, setPosition] = useState<{ left: number; top: number }>();
  const timer = useRef<number>(0);
  const anchor = useRef<HTMLAnchorElement>(null);
  function hide() {
    window.clearTimeout(timer.current);
    setPosition(undefined);
  }
  function leave() {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(hide, 180);
  }
  function show() {
    window.clearTimeout(timer.current);
    if (position) return;
    timer.current = window.setTimeout(() => {
      const rect = anchor.current?.getBoundingClientRect();
      if (rect) {
        setPosition({
          left: rect.right + 14,
          top: Math.max(12, Math.min(rect.top, window.innerHeight - 590)),
        });
        refresh();
      }
    }, 140);
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", hide);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", hide);
    };
  }, []);
  return (
    <div
      onMouseEnter={show}
      onMouseLeave={leave}
      onFocus={show}
      onBlur={leave}
      onClick={hide}
    >
      <Link
        ref={anchor}
        href="/dashboard/activity"
        aria-label={"Notifications, " + total + " unread"}
        className="relative mb-3 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:border-teal-300 hover:text-teal-700"
      >
        <Bell
          key={latest?.time}
          className="shrink-0 text-teal-700 motion-safe:animate-in motion-safe:zoom-in"
          size={19}
        />
        {!collapsed && "Notifications"}
        {(total > 0 || offline) && (
          <span
            className={
              "rounded-full bg-teal-700 px-1.5 py-0.5 text-center text-[11px] font-bold text-white " +
              (collapsed ? "absolute -right-1 -top-1" : "ml-auto")
            }
          >
            {offline ? "!" : total > 99 ? "99+" : total}
          </span>
        )}
      </Link>
      {position &&
        createPortal(
          <div
            style={position}
            className="fixed z-[90] flex max-h-[min(575px,calc(100vh_-_24px))] w-[374px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
            onMouseEnter={() => window.clearTimeout(timer.current)}
            onMouseLeave={leave}
            onFocus={() => window.clearTimeout(timer.current)}
          >
            <Preview />
          </div>,
          document.body,
        )}
    </div>
  );
}
