export function courseIsEligible(input: {startsAt: string; endsAt: string | null; required: number; remaining: number}, now = Date.now()) {
  if (Date.parse(input.startsAt) > now || !Number.isFinite(Date.parse(input.startsAt))) return false;
  const expired = !!input.endsAt && Date.parse(input.endsAt) <= now;
  const watched = input.required > 0 && input.remaining === 0;
  return expired || watched;
}
