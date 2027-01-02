type Option = { id: string; title: string };

export const courseBanners = [
  { id: "kidneys", label: "Kidneys" },
  { id: "surgery", label: "Surgery" },
  { id: "study", label: "Study" },
] as const;
export type Banner = typeof courseBanners[number]["id"] | `https://res.cloudinary.com/${string}`;
export function parseBanner(value: unknown): Banner | undefined {
  if (typeof value === "string" && value.length <= 500 &&
      /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/v\d+\/course-banners\/[\w-]+\.(?:jpg|jpeg|png|webp)$/i.test(value)
      && value.split("/")[3] === process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME) return value as Banner;
  return courseBanners.find(b => b.id === value)?.id;
}

export const pointIconGroups = {
  "Course highlights": ["Bullet", "Check", "Course", "Certificate", "Progress", "Leaderboard"],
  "Study resources": ["Video", "Notes", "Textbook", "Bookmarks", "Downloads", "Revision"],
  "Tests and viva": ["Quiz", "Exam", "Timed mock", "AI Viva", "Oral practice", "Results"],
  "Live learning": ["Live", "Calendar", "Discussion", "Mentorship", "Presentation", "Mobile access"],
  "Clinical urology": ["Kidneys", "Consultation", "Diagnostics", "Surgery", "Imaging", "Case review"],
} as const;
export const pointIcons = Object.values(pointIconGroups).flat();
export type Point = { text: string; icon: typeof pointIcons[number] };

export function parsePoints(value: unknown): Point[] | null {
  if (!Array.isArray(value) || value.length > 40) return null;
  const points: Point[] = [];
  for (const item of value) {
    if (typeof item?.text !== "string" || item.text.length > 250) return null;
    const text = item.text.trim();
    if (text) points.push({text, icon: pointIcons.includes(item.icon) ? item.icon : "Bullet"});
  }
  return points;
}

export type CourseOptions = {
  plans: (Option & { active: boolean; includesCourse: boolean })[];
  testimonials: (Option & { quote: string; active: boolean })[];
  videos: (Option & { folder: string })[];
  tests: Option[];
};

export type PlanLink = {id:string; note:string};

function planLinks(details?: Partial<CourseDetails>): PlanLink[] | null {
  const rows=details?.plans === undefined
    ? (details?.planId ? [{id:details.planId,note:""}] : []) : details.plans;
  if (!Array.isArray(rows)) return null;
  const seen=new Set<string>();
  const result:PlanLink[]=[];
  for(const row of rows){
    if(!row || typeof row.id!=="string" || !row.id.trim() || row.id.includes("/") || seen.has(row.id) ||
       typeof row.note!=="string" || row.note.length>120) return null;
    seen.add(row.id);
    result.push({id:row.id,note:row.note.trim()});
  }
  return result;
}

export function eligiblePlans(links:PlanLink[],docs:{id:string;get:(field:string)=>unknown}[]){
  const byId=new Map(docs.map(doc=>[doc.id,doc]));
  return links.flatMap(({id,note})=>{
    const doc=byId.get(id);
    if(doc?.get("isActive")!==true)return [];
    return [{id,note,name:String(doc.get("name") || ""),description:String(doc.get("description") || "")}];
  });
}

export type CourseDetails = {
  banner: Banner;
  included: Point[];
  description: string;
  planId: string;
  plans: PlanLink[];
  testimonialIds: string[];
  // Test keys include their collection because assessment IDs are not global.
  videoTests: { videoId: string; testKey: string }[];
};

export function readDetails(course: { description?: string; courseDetails?: Partial<CourseDetails> }): CourseDetails {
  const plans=planLinks(course.courseDetails) ?? [];
  return {
    banner: parseBanner(course.courseDetails?.banner) ?? "kidneys",
    included: parsePoints(course.courseDetails?.included) ?? [],
    description: course.description ?? "",
    plans, planId: plans[0]?.id ?? "",
    testimonialIds: course.courseDetails?.testimonialIds ?? [],
    videoTests: course.courseDetails?.videoTests ?? [],
  };
}

export function validateDetails(input: CourseDetails, options: CourseOptions): CourseDetails | null {
  const included = parsePoints(input?.included);
  const banner = parseBanner(input?.banner);
  const plans=planLinks(input);
  if (!included || !banner || !plans) return null;
  if (typeof input?.description !== "string" || input.description.length > 10000 ||
      plans.some(row=>!options.plans.some(p=>p.id===row.id)) ||
      !Array.isArray(input.testimonialIds) || !Array.isArray(input.videoTests)) return null;

  const testimonials = new Set(options.testimonials.map(t => t.id));
  const videos = new Set(options.videos.map(v => v.id));
  const tests = new Set(options.tests.map(t => t.id));
  if (!input.testimonialIds.every(id => testimonials.delete(id)) ||
      !input.videoTests.every(pair => pair && videos.delete(pair.videoId) && tests.has(pair.testKey))) return null;

  return {
    banner, included,
    description: input.description.trim(),
    plans, planId: plans[0]?.id ?? "",
    testimonialIds: input.testimonialIds,
    videoTests: input.videoTests.map(({videoId, testKey}) => ({videoId, testKey})),
  };
}
