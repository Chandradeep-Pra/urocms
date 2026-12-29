import type { DirectMember } from "@/lib/courseExpiry";
export type ContentType =
  | "videos"
  | "chapter-quizzes"
  | "mocks"
  | "grand-mocks"
  | "ai-vivas";

export type IconKey =
  | "book-open"
  | "video"
  | "brain"
  | "clipboard-list"
  | "sparkles"
  | "file-question";

export type CourseAccessTier = "free" | "members";

export type CourseSection = {
  id: string;
  iconKey: IconKey;
  title: string;
  contentType: ContentType;
  linkedContentIds: string[];
};

export type CourseSectionGrant = {
  sectionId: string;
  accessMode: "full" | "partial";
  contentIds: string[];
  vivaMinutes: number;
};

export type CourseMemberAccessGrant = {
  userId: string;
  name?: string;
  email?: string;
  sectionGrants: CourseSectionGrant[];
};

export type Course = {
  id: string;
  title: string;
  description?: string;
  slug?: string;
  sortOrder?: number | null;
  accessTier?: CourseAccessTier;
  showOnApp?: boolean;
  enrolledOnly?: boolean;
  membershipRevision?: number;
  memberUserIds?: string[];
  memberUsers?: DirectMember[];
  memberAccessGrants?: CourseMemberAccessGrant[];
  sections?: CourseSection[];
};

export type CatalogItem = {
  id: string;
  title: string;
  subtitle?: string;
};

export type CourseMemberUser = {
  period?: { startsAt: string | null; endsAt: string | null };
  id: string;
  name: string;
  email: string;
  tier: "guest" | "free" | "paid";
  activeCourseIds: string[];
};

export type SectionCatalog = Record<ContentType, CatalogItem[]>;

export const contentTypeLabels: Record<ContentType, string> = {
  videos: "Videos",
  "chapter-quizzes": "Chapter Quizzes",
  mocks: "Mocks",
  "grand-mocks": "Grand Mocks",
  "ai-vivas": "AI Vivas",
};

export const emptySection: CourseSection = {
  id: "",
  iconKey: "book-open",
  title: "",
  contentType: "videos",
  linkedContentIds: [],
};

export const emptyCourseForm = {
  title: "",
  description: "",
  sortOrder: "" as number | "",
  accessTier: "free" as CourseAccessTier,
  showOnApp: false,
};
