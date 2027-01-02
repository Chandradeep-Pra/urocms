export const groups = [
  "Queries",
  "Purchase Query",
  "Feedback",
  "Users",
  "Payments",
  "Assessments",
  "System",
] as const;
export type Group = (typeof groups)[number];
export const views = ["All", "Unread", "Starred", "Archived"] as const;
export type View = (typeof views)[number];
export const actions = [
  "read",
  "unread",
  "star",
  "unstar",
  "archive",
  "restore",
] as const;
export type Action = (typeof actions)[number];
export type Preferences = {
  muted: Group[];
  sound: boolean;
  alerts: boolean;
  criticalOnly: boolean;
  summaries: boolean;
};
export const defaults: Preferences = {
  muted: [],
  sound: false,
  alerts: true,
  criticalOnly: false,
  summaries: true,
};
export type Registration = { name:string; email:string; time:number; url:string };
export type Activity = {
  id: string;
  group: Group;
  title: string;
  preview: string;
  detail: string;
  url: string;
  time: number;
  unread: boolean;
  starred: boolean;
  archived: boolean;
  critical: boolean;
  occurrences: number;
};
export type Summary = {
  counts: Partial<Record<Group, number>>;
  preferences: Preferences;
  version: string;
  latest?: Pick<Activity, "title" | "time" | "group">;
};
export type Page = { items: Activity[]; cursor: string | null };
export type Selection = {
  view: View;
  group?: Group;
  search?: string;
  from?: number;
  to?: number;
  oldest?: boolean;
  cursor?: string;
};

export function transition(item: Activity, action: Action): Activity {
  const next = { ...item };
  switch (action) {
    case "read":
      next.unread = false;
      break;
    case "unread":
      next.unread = true;
      next.archived = false;
      break;
    case "star":
      next.starred = true;
      break;
    case "unstar":
      next.starred = false;
      break;
    case "archive":
      next.archived = true;
      next.unread = false;
      break;
    case "restore":
      next.archived = false;
      break;
  }
  return next;
}

export function matches(item: Activity, view: View) {
  if (item.archived) return view === "Archived";
  return (
    view === "All" ||
    (view === "Unread" && item.unread) ||
    (view === "Starred" && item.starred)
  );
}

// Sparse, sortable single-field indexes avoid compound index setup for each view.
export function indexed(item: Activity) {
  const keys: Record<string, string> = {};
  for (const view of views) {
    if (!matches(item, view)) continue;
    keys[view] = keys[view + item.group] = item.time + "-" + item.id;
  }
  return { item, keys };
}
export function preferences(value: Partial<Preferences> = {}): Preferences {
  return {
    muted: groups.filter(
      (g) => Array.isArray(value.muted) && value.muted.includes(g),
    ),
    sound: value.sound === true,
    alerts: value.alerts !== false,
    criticalOnly: value.criticalOnly === true,
    summaries: value.summaries !== false,
  };
}
