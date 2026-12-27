"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BookOpenCheck,
  CreditCard,
  MailQuestion,
  MessageCircle,
  Star,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { adminFetch } from "@/lib/client/adminApi";
import {
  defaults,
  groups,
  type Group,
  type Summary,
  type Action,
  type Preferences,
} from "@/lib/adminActivity";

export const style = {
  "Purchase Query": [MailQuestion, "bg-cyan-50 text-cyan-700"],
  Queries: [MessageCircle, "bg-sky-50 text-sky-700"],
  Feedback: [Star, "bg-amber-50 text-amber-700"],
  Users: [Users, "bg-violet-50 text-violet-700"],
  Payments: [CreditCard, "bg-emerald-50 text-emerald-700"],
  Assessments: [BookOpenCheck, "bg-indigo-50 text-indigo-700"],
  System: [AlertTriangle, "bg-rose-50 text-rose-700"],
} as const;
export function Icon({ group }: { group: Group }) {
  const [Glyph, color] = style[group];
  return (
    <span
      className={
        "inline-grid size-8 shrink-0 place-items-center rounded-xl " + color
      }
    >
      <Glyph size={16} />
    </span>
  );
}
export function relative(time: number) {
  const seconds = Math.max(0, (Date.now() - time) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
  return new Date(time).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
}

export async function request<T>(
  query: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await adminFetch("/api/admin/notifications" + query, {
    signal,
    ...(body
      ? {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!res.ok) throw new Error("Activity request failed");
  return res.json();
}
type Command =
  | { action: Action; ids: string[] }
  | { action: "readAll"; group?: Group }
  | { action: "preferences"; preferences: Preferences };
type Inbox = Summary & {
  total: number;
  busy: boolean;
  offline: boolean;
  refresh: () => void;
  save: (cmd: Command) => Promise<boolean>;
};
const Context = createContext<Inbox | null>(null);
export function useInbox() {
  const inbox = useContext(Context);
  if (!inbox) throw new Error("Missing inbox provider");
  return inbox;
}
function chime() {
  const audio = new AudioContext();
  const tone = audio.createOscillator(),
    gain = audio.createGain();
  tone.frequency.value = 740;
  gain.gain.value = 0.04;
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25);
  tone.connect(gain).connect(audio.destination);
  tone.onended = () => void audio.close();
  tone.start();
  tone.stop(audio.currentTime + 0.26);
}
export function InboxProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Summary>({
    counts: {},
    preferences: defaults,
    version: "",
  });
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const previous = useRef<Summary["latest"] | null>(undefined);
  const sequence = useRef(0);
  const writing = useRef(false);
  const active = usePathname() === "/dashboard/activity";
  const refresh = useCallback(async () => {
    if (document.hidden || writing.current) return;
    const current = ++sequence.current;
    try {
      const result = await request<Summary>("?summary");
      if (current !== sequence.current) return;
      setOffline(false);
      setData(result);
      const latest = result.latest;
      if (
        previous.current !== undefined &&
        latest &&
        latest.time > (previous.current?.time || 0)
      ) {
        if (result.preferences.alerts)
          toast(latest.title, {
            description: latest.group + " · Open Activity to review",
          });
        if (result.preferences.sound) {
          try {
            chime();
          } catch {
            /* Browser audio may be unavailable. */
          }
        }
      }
      previous.current = latest || null;
    } catch {
      if (current === sequence.current) setOffline(true);
    }
  }, []);
  const invalidate = useCallback(() => {
    sequence.current++;
  }, []);
  useEffect(() => {
    const timer = window.setInterval(refresh, active ? 15000 : 30000);
    const first = window.setTimeout(refresh, 0);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      invalidate();
      window.clearInterval(timer);
      window.clearTimeout(first);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh, active, invalidate]);
  const save = useCallback(async (command: Command) => {
    if (writing.current) return false;
    sequence.current++;
    writing.current = true;
    setBusy(true);
    try {
      setData(await request<Summary>("", command));
      setOffline(false);
      return true;
    } catch {
      toast.error("Could not save changes. Please try again.");
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }, []);
  const total = groups.reduce((sum, g) => sum + (data.counts[g] || 0), 0);
  return (
    <Context.Provider value={{ ...data, total, busy, offline, refresh, save }}>
      {children}
    </Context.Provider>
  );
}
