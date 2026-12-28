export type DirectMember = {
  id: string;
  name?: string;
  email?: string;
  startsAt?: string | null;
  expiresOn?: string | null;
  endsAt?: string | null;
  completedPeriod?: { startsAt: string; endsAt: string } | null;
};

export class MembershipError extends Error {}

export function ukDay(now = new Date()) {
  return now.toLocaleDateString("sv-SE", { timeZone: "Europe/London" });
}

// Store the exclusive boundary. London is on GMT or BST at the next midnight.
export function expiryBoundary(day: string, now = new Date()) {
  const ms = Date.parse(day + "T00:00:00Z");
  if (!/^20\d\d-\d\d-\d\d$/.test(day) || !Number.isFinite(ms) ||
      new Date(ms).toISOString().slice(0, 10) !== day || day < ukDay(now)) {
    throw new MembershipError("Choose today or a later date in UK time.");
  }
  const next = ms + 86400000;
  return new Date(ukDay(new Date(next - 3600000)) === day ? next : next - 3600000).toISOString();
}

// Accept a verified historic calendar date only for an undated direct assignment.
export function historicStart(day: string, now = new Date()) {
  if (!/^20\d\d-\d\d-\d\d$/.test(day) || day > ukDay(now)) {
    throw new MembershipError("Choose a valid start date no later than today.");
  }
  const start = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== day) {
    throw new MembershipError("Invalid course start date.");
  }
  const earlier = new Date(start - 3600000);
  return ukDay(earlier) === day ? earlier.toISOString() : new Date(start).toISOString();
}

export function expiredMembers(members: DirectMember[] = [], now = Date.now()) {
  return new Set(members.filter(m => m?.endsAt && Date.parse(m.endsAt) <= now).map(m => m.id));
}

export function directPeriod(previous: DirectMember | undefined, change: string | null | undefined,
  existing: boolean, now = new Date()) {
  const renewing = !!previous?.endsAt && Date.parse(previous.endsAt) <= now.getTime() && change !== undefined;
  const completedPeriod = renewing && previous?.startsAt && previous.endsAt
    ? { startsAt: previous.startsAt, endsAt: previous.endsAt }
    : previous?.completedPeriod ?? null;
  return {
    startsAt: !existing || renewing ? now.toISOString() : previous?.startsAt ?? null,
    expiresOn: change === undefined ? previous?.expiresOn ?? null : change,
    endsAt: change === undefined ? previous?.endsAt ?? null : change ? expiryBoundary(change, now) : null,
    completedPeriod,
  };
}
