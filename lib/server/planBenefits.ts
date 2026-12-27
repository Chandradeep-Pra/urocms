// Keep checkout and payment eligibility in sync.
export function planBenefits(plan: Record<string, unknown>) {
  function ids(source: unknown, key: string): string[] {
    const values = (source as Record<string, unknown> | undefined)?.[key];
    return Array.isArray(values) ? values.filter(id => typeof id === "string" && id.trim()) : [];
  }
  const courses = ids(plan.accessScopes, "courseIds");
  const minutes = Number(plan.vivaMinutes);
  const available = courses.length > 0 || (Number.isFinite(minutes) && minutes > 0)
    || ["chapterGroupIds", "videoSectionIds", "vivaFolderIds"].some(key => ids(plan.accessScopes, key).length)
    || ["chapterIds", "videoIds", "quizIds", "mockIds", "vivaCaseIds"].some(key => ids(plan.selectedContent, key).length);
  return { courses, available };
}
