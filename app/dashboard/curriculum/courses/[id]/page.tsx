"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, BookOpen, CalendarDays, Layers, Users } from "lucide-react";
import { CourseDetailsEditor } from "@/components/dashboard/courses/CourseDetailsEditor";
import { toast } from "sonner";
import { CourseAccessTierSwitch } from "@/components/dashboard/courses/CourseAccessTierSwitch";
import { CourseMemberAccessGrantManager } from "@/components/dashboard/courses/CourseMemberAccessGrantManager";
import { LiveSchedule } from "@/components/dashboard/courses/LiveSchedule";
import { CourseMemberPicker } from "@/components/dashboard/courses/CourseMemberPicker";
import { CourseSectionBuilder } from "@/components/dashboard/courses/CourseSectionBuilder";
import { CourseSectionList } from "@/components/dashboard/courses/CourseSectionList";
import {
  CourseAccessBadge,
  CourseVisibilityBadge,
} from "@/components/dashboard/courses/CourseStatusBadges";
import {
  emptySection,
  type Course,
  type CourseAccessTier,
  type CourseMemberAccessGrant,
  type CourseMemberUser,
  type CourseSection,
  type CourseSectionGrant,
  type SectionCatalog,
} from "@/components/dashboard/courses/types";
import { EmptyState } from "@/components/dashboard/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { adminFetch } from "@/lib/client/adminApi";

export default function CourseDetailPage() {
  const params = useParams<{ id: string }>();
  const courseId = String(params?.id || "");

  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [detailsOpened, setDetailsOpened] = useState(false);
  const [newSection, setNewSection] = useState<CourseSection>(emptySection);
  const [catalog, setCatalog] = useState<SectionCatalog>({
    videos: [],
    "chapter-quizzes": [],
    mocks: [],
    "grand-mocks": [],
    "ai-vivas": [],
  });
  const [memberCatalog, setMemberCatalog] = useState<CourseMemberUser[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [grantSearch, setGrantSearch] = useState("");
  const [expandedSections, setExpandedSections] = useState<string[]>([]);

  const sectionCount = useMemo(() => course?.sections?.length ?? 0, [course]);

  const fetchCourse = async () => {
    try {
      setLoading(true);
      const res = await adminFetch(`/api/courses/${courseId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch course");
      const nextCourse = data.course
        ? {
            ...data.course,
            accessTier: data.course.accessTier === "members" ? "members" : "free",
            showOnApp: Boolean(data.course.showOnApp),
            memberUserIds: Array.isArray(data.course.memberUserIds) ? data.course.memberUserIds : [],
            memberUsers: Array.isArray(data.course.memberUsers) ? data.course.memberUsers : [],
            memberAccessGrants: Array.isArray(data.course.memberAccessGrants)
              ? data.course.memberAccessGrants.map((grant: CourseMemberAccessGrant) => ({
                  ...grant,
                  sectionGrants: Array.isArray(grant.sectionGrants)
                    ? grant.sectionGrants.map((sectionGrant) => ({
                        ...sectionGrant,
                        contentIds: Array.isArray(sectionGrant.contentIds)
                          ? sectionGrant.contentIds
                          : [],
                        vivaMinutes: Number.isFinite(Number(sectionGrant.vivaMinutes))
                          ? Math.max(0, Number(sectionGrant.vivaMinutes))
                          : 0,
                      }))
                    : [],
                }))
              : [],
            sections: Array.isArray(data.course.sections)
              ? data.course.sections.map((section: CourseSection) => ({
                  ...section,
                  linkedContentIds: Array.isArray(section.linkedContentIds)
                    ? section.linkedContentIds
                    : [],
                }))
              : [],
          }
        : null;
      setCourse(nextCourse);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to fetch course");
    } finally {
      setLoading(false);
    }
  };

  const fetchCatalog = async () => {
    try {
      const res = await adminFetch("/api/courses/content-catalog");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch content catalog");
      setCatalog(data.catalog);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to fetch content catalog");
    }
  };

  const fetchMemberCatalog = async () => {
    try {
      const res = await adminFetch("/api/courses/members-catalog?courseId=" + encodeURIComponent(courseId));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch members");
      setMemberCatalog(data.users || []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to fetch members");
    }
  };

  useEffect(() => {
    if (courseId) {
      fetchCourse();
      fetchCatalog();
      fetchMemberCatalog();
    }
  }, [courseId]);

  const persistCourse = async (
    nextCourse: Course,
    notice?: { pending: string; success: string; failure: string },
    expiryChange?: { userId: string; date: string | null; start?: string }
  ) => {
    const id = notice ? toast.loading(notice.pending) : undefined;
    try {
      setSaving(true);
      const res = await adminFetch(`/api/courses/${courseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...nextCourse, expiryChange }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update course");
      setCourse({ ...nextCourse, membershipRevision: data.membershipRevision, memberUsers: data.memberUsers ?? nextCourse.memberUsers });
      const report = data.assignmentEmailReport;
      if (notice) {
        const message = notice.success;
        if (report?.failed || report?.skipped) {
          toast.warning(message, {
            id,
            description: report.failed ? "The assignment email failed to send." : "No email address was available.",
          });
        } else {
          toast.success(message, { id, description: report?.sent ? "Assignment email sent." : undefined });
        }
      } else if (report?.sent > 0 && report?.failed > 0) {
        toast.warning(`Course updated. Sent ${report.sent} assignment email(s), ${report.failed} failed.`);
      } else if (report?.sent > 0) {
        toast.success(`Course updated. Sent ${report.sent} assignment email(s).`);
      } else if (report?.failed > 0) {
        toast.warning(`Course updated, but ${report.failed} assignment email(s) failed.`);
      } else if (report?.skipped > 0) {
        toast.warning("Course updated, but assignment email was skipped because the user has no email.");
      } else {
        toast.success("Course updated");
      }
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Failed to update course";
      if (notice) {
        toast.error(notice.failure, { id, description: reason });
      } else {
        toast.error(reason);
      }
    } finally {
      setSaving(false);
    }
  };

  const addSection = async () => {
    if (!course) return;
    if (!newSection.title.trim()) {
      toast.error("Section title is required");
      return;
    }

    const section: CourseSection = {
      ...newSection,
      id: crypto.randomUUID(),
      title: newSection.title.trim(),
      linkedContentIds: [...newSection.linkedContentIds],
    };

    await persistCourse({
      ...course,
      sections: [...(course.sections || []), section],
    });

    setExpandedSections((prev) => [...new Set([...prev, section.id])]);
    setNewSection(emptySection);
  };

  const deleteSection = async (sectionId: string) => {
    if (!course) return;
    await persistCourse({
      ...course,
      sections: (course.sections || []).filter((section) => section.id !== sectionId),
    });
  };

  const updateSectionContent = async (sectionId: string, contentId: string) => {
    if (!course) return;

    const nextSections = (course.sections || []).map((section) => {
      if (section.id !== sectionId) return section;

      const nextIds = section.linkedContentIds.includes(contentId)
        ? section.linkedContentIds.filter((id) => id !== contentId)
        : [...section.linkedContentIds, contentId];

      return {
        ...section,
        linkedContentIds: nextIds,
      };
    });

    await persistCourse({
      ...course,
      sections: nextSections,
    });
  };

  const updateCourseVisibility = async (visibility: string) => {
    if (!course) return;
    await persistCourse({
      ...course,
      showOnApp: visibility === "listed",
      enrolledOnly: visibility === "enrolled",
    });
  };

  const updateCourseAccessTier = async (nextTier: CourseAccessTier) => {
    if (!course) return;
    await persistCourse({
      ...course,
      accessTier: nextTier,
    });
  };

  const toggleCourseMember = async (userId: string, date?: string) => {
    if (!course || saving) return;

    const user = memberCatalog.find(item => item.id === userId)
      ?? course.memberUsers?.find(item => item.id === userId);
    const removing = (course.memberUserIds || []).includes(userId);
    const nextMemberUserIds = removing
      ? (course.memberUserIds || []).filter((id) => id !== userId)
      : [...(course.memberUserIds || []), userId];

    const nextMemberUsers = memberCatalog
      .filter((user) => nextMemberUserIds.includes(user.id))
      .map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
      }));

    const name = user?.name?.trim() || user?.email || "member";
    const saved = await persistCourse({
      ...course,
      memberUserIds: nextMemberUserIds,
      memberAccessGrants: (course.memberAccessGrants || []).filter(
        (grant) => grant.userId !== userId || nextMemberUserIds.includes(userId)
      ),
      memberUsers: nextMemberUsers,
    }, {
      pending: removing ? "Removing " + name + "..." : "Adding " + name + "...",
      success: removing ? "Direct access removed for " + name : name + " added to the course",
      failure: (removing ? "Could not remove " : "Could not add ") + name,
    }, !removing && date ? { userId, date } : undefined);
    if (saved) setMemberSearch("");
  };

  const saveExpiry = async (userId: string, date: string | null, start?: string) => {
    if (!course || saving) return false;
    const name = course.memberUsers?.find(m => m.id === userId)?.name || "member";
    return !!(await persistCourse(course, {
      pending: "Saving expiry for " + name + "...",
      success: "Membership dates saved for " + name,
      failure: "Could not update expiry for " + name,
    }, { userId, date, start }));
  };

  const grantNotice = (userId: string, action: string, done: string) => {
    const user = memberCatalog.find(item => item.id === userId);
    const name = user?.name || user?.email || "member";
    return {
      pending: action + " for " + name + "...",
      success: done + " for " + name,
      failure: "Could not update grants for " + name,
    };
  };

  const addGrantUser = async (userId: string) => {
    if (!course) return;

    const user = memberCatalog.find((item) => item.id === userId);
    if (!user) {
      toast.error("User not found");
      return;
    }

    if ((course.memberAccessGrants || []).some((grant) => grant.userId === userId)) {
      return;
    }

    await persistCourse({
      ...course,
      memberAccessGrants: [
        ...(course.memberAccessGrants || []),
        {
          userId: user.id,
          name: user.name,
          email: user.email,
          sectionGrants: [],
        },
      ],
    }, grantNotice(userId, "Setting up section grants", "Section grants ready"));
  };

  const removeGrantUser = async (userId: string) => {
    if (!course) return;

    await persistCourse({
      ...course,
      memberAccessGrants: (course.memberAccessGrants || []).filter(
        (grant) => grant.userId !== userId
      ),
    }, grantNotice(userId, "Restoring full access", "Full access restored"));
  };

  const setGrantSectionMode = async (
    userId: string,
    sectionId: string,
    mode: "none" | "full" | "partial"
  ) => {
    if (!course) return;

    const nextGrants = (course.memberAccessGrants || []).map((grant) => {
      if (grant.userId !== userId) return grant;

      const existingGrant =
        grant.sectionGrants.find((sectionGrant) => sectionGrant.sectionId === sectionId) ?? null;

      if (mode === "none") {
        return {
          ...grant,
          sectionGrants: grant.sectionGrants.filter(
            (sectionGrant) => sectionGrant.sectionId !== sectionId
          ),
        };
      }

      const nextSectionGrant = {
        sectionId,
        accessMode: mode === "partial" ? "partial" : "full",
        contentIds:
          mode === "partial"
            ? existingGrant?.contentIds || []
            : [],
        vivaMinutes: existingGrant?.vivaMinutes || 0,
      } satisfies CourseSectionGrant;

      const withoutCurrent = grant.sectionGrants.filter(
        (sectionGrant) => sectionGrant.sectionId !== sectionId
      );

      return {
        ...grant,
        sectionGrants: [...withoutCurrent, nextSectionGrant],
      };
    });

    await persistCourse({
      ...course,
      memberAccessGrants: nextGrants,
    }, grantNotice(userId, "Updating section access", "Section access updated"));
  };

  const toggleGrantSectionContent = async (
    userId: string,
    sectionId: string,
    contentId: string
  ) => {
    if (!course) return;

    const nextGrants = (course.memberAccessGrants || []).map((grant) => {
      if (grant.userId !== userId) return grant;

      const existingGrant =
        grant.sectionGrants.find((sectionGrant) => sectionGrant.sectionId === sectionId) ?? {
          sectionId,
          accessMode: "partial" as const,
          contentIds: [],
          vivaMinutes: 0,
        };

      const nextContentIds = existingGrant.contentIds.includes(contentId)
        ? existingGrant.contentIds.filter((id) => id !== contentId)
        : [...existingGrant.contentIds, contentId];

      const withoutCurrent = grant.sectionGrants.filter(
        (sectionGrant) => sectionGrant.sectionId !== sectionId
      );

      return {
        ...grant,
        sectionGrants: [
          ...withoutCurrent,
          {
            ...existingGrant,
            accessMode: "partial" as const,
            contentIds: nextContentIds,
          },
        ],
      };
    });

    await persistCourse({
      ...course,
      memberAccessGrants: nextGrants,
    }, grantNotice(userId, "Saving content access", "Content access saved"));
  };

  const setGrantVivaMinutes = async (
    userId: string,
    sectionId: string,
    minutes: number
  ) => {
    if (!course) return;

    const nextGrants = (course.memberAccessGrants || []).map((grant) => {
      if (grant.userId !== userId) return grant;

      const existingGrant =
        grant.sectionGrants.find((sectionGrant) => sectionGrant.sectionId === sectionId) ?? {
          sectionId,
          accessMode: "full" as const,
          contentIds: [],
          vivaMinutes: 0,
        };

      const withoutCurrent = grant.sectionGrants.filter(
        (sectionGrant) => sectionGrant.sectionId !== sectionId
      );

      return {
        ...grant,
        sectionGrants: [
          ...withoutCurrent,
          {
            ...existingGrant,
            vivaMinutes:
              Math.max(0, Number(existingGrant.vivaMinutes || 0)) +
              Math.max(0, Number(minutes || 0)),
          },
        ],
      };
    });

    await persistCourse({
      ...course,
      memberAccessGrants: nextGrants,
    }, grantNotice(userId, "Adding AI Viva minutes", "AI Viva minutes added"));
  };

  const toggleSectionExpanded = (sectionId: string) => {
    setExpandedSections((prev) =>
      prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId]
    );
  };

  if (loading) {
    return (
      <div className="min-w-0 w-full">
        <div className="w-full min-w-0">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-6 text-sm text-slate-500">Loading course...</CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="min-w-0 w-full">
        <div className="w-full min-w-0">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-10 text-center">
              <EmptyState
                icon={ArrowLeft}
                title="Course not found"
                description="The course could not be loaded. Head back to the course list."
              />
              <Button asChild variant="outline" className="mt-4 border-slate-200">
                <Link href="/dashboard/curriculum/courses">Back to courses</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 w-full">
      <div className="w-full min-w-0 space-y-4">
        <div className="flex flex-col gap-4">
          <Button asChild variant="outline" className="w-fit border-slate-200">
            <Link href="/dashboard/curriculum/courses">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Courses
            </Link>
          </Button>

          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
              <div className="min-w-0 flex-1 basis-72">
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-cyan-600">
                  Course Builder
                </p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
                  {course.title}
                </h1>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CourseAccessBadge accessTier={course.accessTier} />
                  <CourseVisibilityBadge showOnApp={course.showOnApp} enrolledOnly={course.enrolledOnly} />
                </div>
                <p className="mt-2 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-500">
                  {course.description || "No description added for this course yet."}
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                  Sections
                </p>
                <p className="mt-2 text-2xl font-semibold text-slate-900">{sectionCount}</p>
              </div>
              <div className="min-w-[240px] rounded-2xl bg-slate-50 px-4 py-4">
                <CourseAccessTierSwitch
                  value={course.accessTier === "members" ? "members" : "free"}
                  onChange={updateCourseAccessTier}
                  compact
                />
              </div>
              <div className="min-w-[220px] rounded-2xl bg-slate-50 px-4 py-4">
                <label className="block text-xs font-semibold text-slate-500">
                  Courses tab visibility
                  <select className="mt-1 block w-full rounded-lg border bg-white p-2 text-sm text-slate-900"
                    value={course.showOnApp ? "listed" : course.enrolledOnly ? "enrolled" : "hidden"}
                    disabled={saving} onChange={event => updateCourseVisibility(event.target.value)}>
                    <option value="listed">Listed in app</option>
                    <option value="enrolled">Enrolled students only</option>
                    <option value="hidden">Hidden from app</option>
                  </select>
                  {!course.showOnApp && !course.enrolledOnly && (
                    <span className="mt-1 block max-w-60 font-normal">
                      Hides the course card. Enrolled students keep access to videos in the app and Testing Zone, and tests in Mocks.
                    </span>
                  )}
                </label>
              </div>
            </div>
          </div>
        </div>

        <Tabs defaultValue="schedule" className="gap-5" onValueChange={tab => { if (tab === "details") setDetailsOpened(true); }}>
          <TabsList aria-label="Course management" className="h-auto max-w-full flex-wrap gap-2 rounded-full bg-transparent p-0 group-data-[orientation=horizontal]/tabs:h-auto">
            {[
              { value: "details", label: "Course Details", icon: BookOpen },
              { value: "schedule", label: "Live Class Schedule", icon: CalendarDays },
              { value: "members", label: "Course Members", icon: Users, count: new Set([...(course.memberUserIds || []), ...memberCatalog.filter(user => user.period).map(user => user.id)]).size },
              { value: "sections", label: "Manage Sections", icon: Layers, count: sectionCount },
            ].map(({ value, label, icon: Icon, count }) => (
              <TabsTrigger key={value} value={value}
                className="group/pill h-11 flex-none gap-2 rounded-full border-slate-200 bg-white px-5 font-semibold text-slate-600 hover:border-teal-300 hover:text-teal-800 data-[state=active]:border-teal-700 data-[state=active]:bg-teal-700 data-[state=active]:text-white">
                <Icon />{label}
                {count !== undefined && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs tabular-nums group-data-[state=active]/pill:bg-white/20">{count}</span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
            {detailsOpened && <CourseDetailsEditor key={course.id} course={course} saving={saving}
              setSaving={setSaving} onSaved={(description, membershipRevision) =>
                setCourse(prev => prev && { ...prev, description, membershipRevision })} />}
          </TabsContent>
          <TabsContent value="schedule" forceMount className="data-[state=inactive]:hidden">
            <LiveSchedule key={course.id} id={course.id} title={course.title} />
          </TabsContent>
          <TabsContent value="members" forceMount className="data-[state=inactive]:hidden">
            <fieldset disabled={saving} className="min-w-0 space-y-5">
              <CourseMemberPicker
                saving={saving}
                course={course}
                memberCatalog={memberCatalog}
                memberSearch={memberSearch}
                onSearchChange={setMemberSearch}
                onToggleMember={toggleCourseMember}
                onSaveExpiry={saveExpiry}
              />

              <CourseMemberAccessGrantManager
                course={course}
                memberCatalog={memberCatalog}
                catalog={catalog}
                search={grantSearch}
                onSearchChange={setGrantSearch}
                onAddGrantUser={addGrantUser}
                onRemoveGrantUser={removeGrantUser}
                onSetSectionMode={setGrantSectionMode}
                onToggleSectionContent={toggleGrantSectionContent}
                onSetVivaMinutes={setGrantVivaMinutes}
              />
            </fieldset>
          </TabsContent>
          <TabsContent value="sections">
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(320px,0.75fr)_minmax(0,1.25fr)]">
              <CourseSectionBuilder
                section={newSection}
                catalog={catalog}
                saving={saving}
                onChange={setNewSection}
                onToggleContent={(contentId) =>
                  setNewSection((prev) => ({
                    ...prev,
                    linkedContentIds: prev.linkedContentIds.includes(contentId)
                      ? prev.linkedContentIds.filter((id) => id !== contentId)
                      : [...prev.linkedContentIds, contentId],
                  }))
                }
                onAdd={addSection}
              />

              <CourseSectionList
                saving={saving}
                onReorder={(sections) => persistCourse({ ...course, sections })}
                sections={course.sections || []}
                catalog={catalog}
                expandedSections={expandedSections}
                onToggleExpanded={toggleSectionExpanded}
                onToggleContent={updateSectionContent}
                onDelete={deleteSection}
              />
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
