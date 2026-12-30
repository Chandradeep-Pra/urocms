import { getAdminDb } from "@/lib/firebaseAdmin";
import { assessmentCategory } from "@/lib/assessmentCategory";
import type { CourseOptions } from "@/lib/courseDetails";
import type { CourseSection } from "@/components/dashboard/courses/types";

async function courseVideos(ids: string[]) {
  const db = getAdminDb();
  const items = db.collection("videoItems");
  const groups = await Promise.all(ids.map(async id => {
    const [folder, videos] = await Promise.all([
      db.collection("videoSections").doc(id).get(),
      items.where("sectionId", "==", id).select("title", "sortOrder").get(),
    ]);
    const docs = videos.empty && !folder.exists ? [await items.doc(id).get()] : videos.docs;
    return docs.filter(d => d.exists).map(d => ({
      id: d.id, title: String(d.get("title") || d.id),
      folder: String(folder.get("title") || "Course videos"),
      order: Number(d.get("sortOrder") ?? Number.MAX_SAFE_INTEGER),
    })).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  }));
  return [...new Map(groups.flat().map(v => [v.id, v])).values()];
}

async function chapterTests() {
  const db = getAdminDb();
  const groups = await Promise.all(["chapters", "quizzes", "mocks"].map(async source => {
    const snapshot = await db.collection(source).select("title", "type", "category", "nodeType", "isActive").get();
    return snapshot.docs.flatMap(doc => {
      const data = doc.data();
      if (data.isActive === false) return [];
      const chapter = source === "chapters" ? (data.nodeType ?? "TEST") === "TEST"
        : assessmentCategory({ ...data, type: data.type ?? (source === "quizzes" ? "chapter" : "mock") }) === "chapter";
      if (!chapter) return [];
      const label = source === "chapters" ? "Chapter" : source === "quizzes" ? "Quiz" : "Assessment";
      return [{ id: source + "/" + doc.id, title: (data.title || doc.id) + " · " + label }];
    });
  }));
  return groups.flat().sort((a, b) => a.title.localeCompare(b.title));
}

export async function courseOptions(id: string, sections: CourseSection[]): Promise<CourseOptions> {
  const db = getAdminDb();
  const videoIds = [...new Set(sections.filter(s => s.contentType === "videos").flatMap(s => s.linkedContentIds || []))];
  const [plans, testimonials, videos] = await Promise.all([
    db.collection("pricingPlans").select("name", "isActive", "accessScopes.courseIds").get(),
    db.collection("testimonials").select("candidateName", "title", "quote", "isActive", "sortOrder").get(),
    courseVideos(videoIds),
  ]);
  return {
    plans: plans.docs.map(d => ({
      id: d.id, title: String(d.get("name") || d.id), active: d.get("isActive") !== false,
      includesCourse: d.get("accessScopes.courseIds")?.includes(id) === true,
    })).sort((a,b) => Number(b.includesCourse) - Number(a.includesCourse) || a.title.localeCompare(b.title)),
    testimonials: testimonials.docs.sort((a,b) => (a.get("sortOrder") || 0) - (b.get("sortOrder") || 0)).map(d => ({
      id: d.id, title: String(d.get("candidateName") || d.get("title") || d.id),
      quote: String(d.get("quote") || d.get("title") || ""), active: d.get("isActive") !== false,
    })),
    videos,
    tests: videos.length ? await chapterTests() : [],
  };
}
