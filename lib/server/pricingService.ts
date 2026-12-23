import { notifyAdmin } from "@/lib/server/adminActivity";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { frcsPricingPresets } from "@/lib/pricingPresets";
import { parseApplePlanPricing, validateApplePlanPricing, type ApplePlanPricing } from "@/lib/apple-plans";

export type PlanSelection = {
  chapterIds: string[];
  videoIds: string[];
  quizIds: string[];
  mockIds: string[];
  vivaCaseIds: string[];
};

export type PlanAccessScopes = {
  courseIds: string[];
  chapterGroupIds: string[];
  videoSectionIds: string[];
  vivaFolderIds: string[];
};

export type PricingPlanVersionInput = {
  payLaterEnabled?: boolean;
  apple?: ApplePlanPricing;
  id: string;
  months: number;
  price: number;
  couponId: string;
  embeddedLink: string;
  durationLabel: string;
  billingLabel: string;
};

export type PricingPlanInput = {
  name: string;
  description: string;
  tag: string;
  availabilityNote: string;
  category: string;
  categorySortOrder: number;
  sortOrder: number;
  vivaMinutes: number;
  featureBullets: string[];
  isActive: boolean;
  selectedContent: PlanSelection;
  accessScopes: PlanAccessScopes;
  eligibleCouponIds: string[];
  marketingCouponId: string;
  versions: PricingPlanVersionInput[];
};

export type PricingCouponInput = {
  code: string;
  description: string;
  discountType: "percent" | "amount";
  discountValue: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  isSecret: boolean;
  allowedPlanIds: string[];
};

export type PricingPlanWaitlistInput = {
  planId: string;
  name: string;
  email: string;
  institution: string;
};

export function normalizePlanSelection(selection: Partial<PlanSelection> | undefined): PlanSelection {
  return {
    chapterIds: Array.isArray(selection?.chapterIds) ? selection.chapterIds : [],
    videoIds: Array.isArray(selection?.videoIds) ? selection.videoIds : [],
    quizIds: Array.isArray(selection?.quizIds) ? selection.quizIds : [],
    mockIds: Array.isArray(selection?.mockIds) ? selection.mockIds : [],
    vivaCaseIds: Array.isArray(selection?.vivaCaseIds) ? selection.vivaCaseIds : [],
  };
}

export function normalizePlanAccessScopes(
  scopes: Partial<PlanAccessScopes> | undefined
): PlanAccessScopes {
  return {
    courseIds: Array.isArray(scopes?.courseIds) ? scopes.courseIds : [],
    chapterGroupIds: Array.isArray(scopes?.chapterGroupIds) ? scopes.chapterGroupIds : [],
    videoSectionIds: Array.isArray(scopes?.videoSectionIds) ? scopes.videoSectionIds : [],
    vivaFolderIds: Array.isArray(scopes?.vivaFolderIds) ? scopes.vivaFolderIds : [],
  };
}

export function countPlanSelection(selection: PlanSelection) {
  return {
    chapters: selection.chapterIds.length,
    videos: selection.videoIds.length,
    quizzes: selection.quizIds.length,
    mocks: selection.mockIds.length,
    vivaCases: selection.vivaCaseIds.length,
    total:
      selection.chapterIds.length +
      selection.videoIds.length +
      selection.quizIds.length +
      selection.mockIds.length +
      selection.vivaCaseIds.length,
  };
}

function toCaseTitle(data: Record<string, any>) {
  return data?.case?.title || data?.title || "Untitled Viva Case";
}

function sanitizeFeatureBullets(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter(Boolean)
    : [];
}

function parsePricingPlanVersions(body: any): PricingPlanVersionInput[] {
  const rawVersions = Array.isArray(body?.versions) ? body.versions : [];

  return rawVersions.map((version: any, index: number) => ({
    payLaterEnabled: version?.payLaterEnabled !== false,
    apple: parseApplePlanPricing(version?.apple),
    id: String(version?.id ?? `version-${index + 1}`).trim() || `version-${index + 1}`,
    months: Number(version?.months ?? 0),
    price: Number(version?.price ?? 0),
    couponId: String(version?.couponId ?? "").trim(),
    embeddedLink: String(version?.embeddedLink ?? "").trim(),
    durationLabel: String(version?.durationLabel ?? "").trim(),
    billingLabel: String(version?.billingLabel ?? "").trim(),
  }));
}

export function parsePricingPlanInput(body: any): PricingPlanInput {
  const parsedVersions = parsePricingPlanVersions(body);
  const fallbackVersion =
    parsedVersions.length > 0
      ? parsedVersions
      : [
          {
            id: "legacy-default",
            months: Number(body?.expiryMonths ?? 0),
            price: Number(body?.price ?? 0),
            couponId: String(body?.couponId ?? "").trim(),
            embeddedLink: String(body?.embeddedLink ?? "").trim(),
            durationLabel: String(body?.durationLabel ?? "").trim(),
            billingLabel: String(body?.billingLabel ?? "").trim(),
          },
        ];

  return {
    name: String(body?.name ?? "").trim(),
    description: String(body?.description ?? "").trim(),
    tag: String(body?.tag ?? "").trim(),
    availabilityNote: String(body?.availabilityNote ?? "").trim(),
    category: String(body?.category ?? "").trim(),
    categorySortOrder: Number(body?.categorySortOrder ?? 0),
    sortOrder: Number(body?.sortOrder ?? 0),
    vivaMinutes: Number(body?.vivaMinutes ?? 0),
    featureBullets: sanitizeFeatureBullets(body?.featureBullets),
    isActive: body?.isActive !== false,
    selectedContent: normalizePlanSelection(body?.selectedContent),
    accessScopes: normalizePlanAccessScopes(body?.accessScopes),
    eligibleCouponIds: Array.from(
      new Set(
        (Array.isArray(body?.eligibleCouponIds) ? body.eligibleCouponIds : [])
          .map((id: unknown) => String(id || "").trim())
          .filter(Boolean),
      ),
    ),
    marketingCouponId: String(body?.marketingCouponId ?? "").trim(),
    versions: fallbackVersion,
  };
}

function applyCouponToPrice(
  originalPrice: number,
  coupon: Record<string, unknown> | null,
  couponId = "",
) {
  if (!coupon) {
    return {
      originalPrice,
      discountedPrice: originalPrice,
      couponId: "",
      couponCode: "",
      couponDiscountType: null,
      couponDiscountValue: null,
    };
  }

  const discountType = coupon.discountType === "amount" ? "amount" : "percent";
  const discountValue = Number(coupon.discountValue ?? 0);
  const discountedPrice =
    discountType === "percent"
      ? Math.max(0, Math.round((originalPrice - (originalPrice * discountValue) / 100) * 100) / 100)
      : Math.max(0, Math.round((originalPrice - discountValue) * 100) / 100);

  return {
    originalPrice,
    discountedPrice,
    couponId,
    couponCode: String(coupon.code || ""),
    couponDiscountType: discountType,
    couponDiscountValue: discountValue,
  };
}

async function resolvePlanVersionPricing(
  version: PricingPlanVersionInput,
  marketingCoupon: { id: string; data: Record<string, unknown> } | null,
) {
  const originalPrice = version.price;
  const discount = applyCouponToPrice(
    originalPrice,
    marketingCoupon?.data ?? null,
    marketingCoupon?.id,
  );

  return {
    id: version.id,
    payLaterEnabled: version.payLaterEnabled !== false,
    apple: parseApplePlanPricing(version.apple),
    months: version.months,
    price: originalPrice,
    ...discount,
    embeddedLink: version.embeddedLink,
    durationLabel: version.durationLabel,
    billingLabel: version.billingLabel,
  };
}

async function resolvePlanPricing(input: PricingPlanInput) {
  const legacyCouponIds = input.versions.map((version) => version.couponId).filter(Boolean);
  const eligibleCouponIds = Array.from(new Set([...input.eligibleCouponIds, ...legacyCouponIds]));

  const couponDocs = await Promise.all(
    eligibleCouponIds.map((id) => getAdminDb().collection("pricingCoupons").doc(id).get()),
  );
  const existingDocs = couponDocs.filter((doc) => doc.exists);
  const existingDocMap = new Map(existingDocs.map((doc) => [doc.id, doc]));
  const validEligibleCouponIds = eligibleCouponIds.filter((id) => existingDocMap.has(id));

  let marketingCouponId = input.marketingCouponId || legacyCouponIds[0] || "";
  if (!validEligibleCouponIds.includes(marketingCouponId)) {
    marketingCouponId = "";
  }

  const marketingDoc = marketingCouponId ? existingDocMap.get(marketingCouponId) ?? null : null;
  const isMarketingActive = marketingDoc?.data()?.isActive !== false;
  const activeMarketingDoc = isMarketingActive ? marketingDoc : null;
  const effectiveMarketingCouponId = activeMarketingDoc ? marketingCouponId : "";

  const marketingCoupon = activeMarketingDoc
    ? { id: activeMarketingDoc.id, data: activeMarketingDoc.data() ?? {} }
    : null;
  const versions = await Promise.all(
    input.versions.map((version) => {
      const cleanedVersion = {
        ...version,
        couponId: version.couponId && existingDocMap.has(version.couponId) ? version.couponId : "",
      };
      return resolvePlanVersionPricing(cleanedVersion, marketingCoupon);
    }),
  );
  return {
    versions,
    primaryVersion: versions[0],
    eligibleCouponIds: validEligibleCouponIds,
    marketingCouponId: effectiveMarketingCouponId,
  };
}

export function validatePricingPlanInput(input: PricingPlanInput) {
  if (!input.name) {
    return "Plan name is required";
  }

  if (!Number.isInteger(input.categorySortOrder) || input.categorySortOrder < 0) {
    return "Category sort order must be a non-negative integer";
  }

  if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0) {
    return "Plan sort order must be a non-negative integer";
  }

  if (!Array.isArray(input.versions) || input.versions.length === 0) {
    return "Add at least one plan version";
  }

  for (const version of input.versions) {
    const appleError = validateApplePlanPricing(parseApplePlanPricing(version.apple));
    if (appleError) return appleError;
    if (!Number.isFinite(version.price) || version.price < 0) {
      return "Each version must have a valid price";
    }

    if (!Number.isFinite(version.months) || version.months <= 0) {
      return "Each version must have a valid duration in months";
    }
  }

  const productIds = input.versions.map(version => version.apple?.productId).filter(Boolean);
  if (new Set(productIds).size !== productIds.length) return "Each iOS duration must have a distinct App Store product ID";

  return null;
}

export function parsePricingCouponInput(body: any): PricingCouponInput {
  return {
    code: String(body?.code ?? "").trim().toUpperCase(),
    description: String(body?.description ?? "").trim(),
    discountType: body?.discountType === "amount" ? "amount" : "percent",
    discountValue: Number(body?.discountValue ?? 0),
    startsAt: body?.startsAt ? String(body.startsAt) : null,
    endsAt: body?.endsAt ? String(body.endsAt) : null,
    isActive: body?.isActive !== false,
    isSecret: body?.isSecret !== false,
    allowedPlanIds: Array.from(
      new Set(
        (Array.isArray(body?.allowedPlanIds) ? body.allowedPlanIds : [])
          .map((id: unknown) => String(id || "").trim())
          .filter(Boolean)
      )
    ),
  };
}

export function validatePricingCouponInput(input: PricingCouponInput) {
  if (!input.code) {
    return "Coupon code is required";
  }

  if (!Number.isFinite(input.discountValue) || input.discountValue <= 0) {
    return "Discount value must be greater than 0";
  }

  if (input.isSecret && input.allowedPlanIds.length === 0) {
    return "Select at least one plan for a secret coupon";
  }

  return null;
}

export function parsePricingPlanWaitlistInput(body: any): PricingPlanWaitlistInput {
  return {
    planId: String(body?.planId ?? "").trim(),
    name: String(body?.name ?? "").trim(),
    email: String(body?.email ?? "").trim().toLowerCase(),
    institution: String(body?.institution ?? "").trim(),
  };
}

export function validatePricingPlanWaitlistInput(input: PricingPlanWaitlistInput) {
  if (!input.planId) {
    return "Plan is required";
  }

  if (!input.name || !input.email || !input.institution) {
    return "Name, email, and institution are required";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    return "Enter a valid email address";
  }

  return null;
}

function serializeDate(value: any) {
  if (value?.toDate) {
    return value.toDate().toISOString();
  }

  return typeof value === "string" ? value : null;
}

/** Public catalog deliberately excludes waitlist PII, private coupons and content catalog data. */
export async function loadPublicPricingData() {
  const db = getAdminDb();
  const [plansSnap, couponsSnap] = await Promise.all([db.collection("pricingPlans").get(), db.collection("pricingCoupons").get()]);
  const now = Date.now();
  const coupons = couponsSnap.docs.filter(doc => {
    const data = doc.data(), start = serializeDate(data.startsAt), end = serializeDate(data.endsAt);
    return data.isSecret === false && data.isActive !== false && (!start || Date.parse(start) <= now) && (!end || Date.parse(end) >= now);
  }).map(doc => {
    const data = doc.data();
    return { id: doc.id, code: String(data.code || ""), description: String(data.description || ""), discountType: data.discountType === "amount" ? "amount" : "percent",
      discountValue: Number(data.discountValue || 0), startsAt: serializeDate(data.startsAt), endsAt: serializeDate(data.endsAt), isActive: true, isSecret: false };
  });
  const publicIds = new Set(coupons.map(coupon => coupon.id));
  const plans = plansSnap.docs.map(doc => {
    const data = doc.data();
    const rawVersions: Record<string, unknown>[] = Array.isArray(data.versions) && data.versions.length ? data.versions
      : [{ id: "legacy-default", months: data.expiryMonths, price: data.price, durationLabel: data.durationLabel, billingLabel: data.billingLabel }];
    const versions = rawVersions.map(version => ({ id: String(version.id || ""), months: Number(version.months || 0), price: Number(version.price ?? version.originalPrice ?? 0),
      originalPrice: Number(version.price ?? version.originalPrice ?? 0), discountedPrice: Number(version.price ?? version.originalPrice ?? 0),
      durationLabel: String(version.durationLabel || ""), billingLabel: String(version.billingLabel || ""), embeddedLink: "", payLaterEnabled: version.payLaterEnabled !== false,
      couponId: "", couponCode: "" }));
    const selectedContent = normalizePlanSelection(data.selectedContent), accessScopes = normalizePlanAccessScopes(data.accessScopes);
    return { id: doc.id, name: String(data.name || ""), description: String(data.description || ""), tag: String(data.tag || ""), category: String(data.category || ""),
      categorySortOrder: Number(data.categorySortOrder || 0), sortOrder: Number(data.sortOrder || 0), currency: "GBP", price: versions[0].price,
      originalPrice: versions[0].price, discountedPrice: versions[0].price, expiryMonths: versions[0].months, versions,
      isActive: data.isActive !== false, durationLabel: String(data.durationLabel || ""), billingLabel: String(data.billingLabel || ""),
      availabilityNote: String(data.availabilityNote || ""), featureBullets: sanitizeFeatureBullets(data.featureBullets), vivaMinutes: Number(data.vivaMinutes || 0),
      embeddedLink: "", couponId: "", couponCode: "", marketingCouponId: "", selectedContent, accessScopes,
      eligibleCouponIds: [...new Set([...(Array.isArray(data.eligibleCouponIds) ? data.eligibleCouponIds : []), ...rawVersions.map(version => version.couponId), data.couponId])]
        .filter((id: unknown) => typeof id === "string" && publicIds.has(id)),
      contentCounts: countPlanSelection(normalizePlanSelection(data.selectedContent)) };
  }).sort((a, b) => a.categorySortOrder - b.categorySortOrder || a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  return { plans, coupons, waitlistResponses: [], catalog: { courses: [], chapters: [], chapterGroups: [], videoSections: [], videos: [], quizzes: [], mocks: [], vivaCases: [], vivaFolders: [] } };
}

export async function loadPricingAdminData() {
  const [
    plansSnap,
    couponsSnap,
    waitlistSnap,
    coursesSnap,
    chaptersSnap,
    videoSectionsSnap,
    videosSnap,
    quizzesSnap,
    mocksSnap,
    vivaSnap,
    vivaFoldersSnap,
  ] = await Promise.all([
    getAdminDb().collection("pricingPlans").orderBy("updatedAt", "desc").get(),
    getAdminDb().collection("pricingCoupons").orderBy("updatedAt", "desc").get(),
    getAdminDb().collection("pricingPlanWaitlist").orderBy("createdAt", "desc").limit(100).get(),
    getAdminDb().collection("courses").orderBy("createdAt", "asc").get(),
    getAdminDb().collection("chapters").where("isActive", "==", true).get(),
    getAdminDb().collection("videoSections").get(),
    getAdminDb().collection("videoItems").get(),
    getAdminDb().collection("quizzes").where("isActive", "==", true).get(),
    getAdminDb().collection("mocks").get(),
    getAdminDb().collection("vivaCases").where("isActive", "==", true).get(),
    getAdminDb().collection("vivaFolders").get(),
  ]);

  const coupons = couponsSnap.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
  const existingCouponIdSet = new Set(couponsSnap.docs.map((doc) => doc.id));

  const plans = plansSnap.docs.map((doc) => {
    const data = doc.data();
    const selectedContent = normalizePlanSelection(data.selectedContent);
    const accessScopes = normalizePlanAccessScopes(data.accessScopes);
    const rawEligible = Array.isArray(data.eligibleCouponIds)
      ? data.eligibleCouponIds.map((id: unknown) => String(id || "")).filter(Boolean)
      : Array.from(
          new Set(
            (Array.isArray(data.versions) ? data.versions : [])
              .map((rawVersion: unknown) => {
                const version =
                  rawVersion && typeof rawVersion === "object"
                    ? (rawVersion as Record<string, unknown>)
                    : {};
                return String(version.couponId || "");
              })
              .filter(Boolean),
          ),
        );
    const eligibleCouponIds = rawEligible.filter((id) => existingCouponIdSet.has(id));
    const rawMarketingCouponId = String(data.marketingCouponId ?? data.couponId ?? "");
    const marketingCouponId = existingCouponIdSet.has(rawMarketingCouponId) ? rawMarketingCouponId : "";

    return {
      id: doc.id,
      ...data,
      selectedContent,
      accessScopes,
      eligibleCouponIds,
      marketingCouponId,
      contentCounts: data.contentCounts ?? countPlanSelection(selectedContent),
      category: data.category ?? "",
      categorySortOrder: Number(data.categorySortOrder ?? 0),
      durationLabel: data.durationLabel ?? "",
      billingLabel: data.billingLabel ?? "",
      availabilityNote: data.availabilityNote ?? "",
      featureBullets: sanitizeFeatureBullets(data.featureBullets),
      sortOrder: Number(data.sortOrder ?? 0),
      vivaMinutes: Number(data.vivaMinutes ?? 0),
      embeddedLink: String(data.embeddedLink ?? ""),
      couponId: String(data.couponId ?? ""),
      couponCode: String(data.couponCode ?? ""),
      originalPrice: Number(data.originalPrice ?? data.price ?? 0),
      discountedPrice: Number(data.discountedPrice ?? data.price ?? 0),
      versions: Array.isArray(data.versions)
        ? data.versions.map((version: any, index: number) => ({
            payLaterEnabled: version?.payLaterEnabled !== false,
            apple: parseApplePlanPricing(version?.apple),
            id: String(version?.id ?? `version-${index + 1}`),
            months: Number(version?.months ?? 0),
            price: Number(version?.price ?? version?.originalPrice ?? 0),
            originalPrice: Number(
              version?.originalPrice ?? version?.price ?? data.originalPrice ?? data.price ?? 0
            ),
            discountedPrice: Number(
              version?.discountedPrice ?? version?.price ?? data.discountedPrice ?? data.price ?? 0
            ),
            couponId: String(version?.couponId ?? ""),
            couponCode: String(version?.couponCode ?? ""),
            embeddedLink: String(version?.embeddedLink ?? ""),
            durationLabel: String(version?.durationLabel ?? ""),
            billingLabel: String(version?.billingLabel ?? ""),
          }))
        : [
            {
              id: "legacy-default",
              months: Number(data.expiryMonths ?? 0),
              price: Number(data.price ?? 0),
              originalPrice: Number(data.originalPrice ?? data.price ?? 0),
              discountedPrice: Number(data.discountedPrice ?? data.price ?? 0),
              couponId: String(data.couponId ?? ""),
              couponCode: String(data.couponCode ?? ""),
              embeddedLink: String(data.embeddedLink ?? ""),
              durationLabel: String(data.durationLabel ?? ""),
              billingLabel: String(data.billingLabel ?? ""),
            },
          ],
    };
  });

  const waitlistResponses = waitlistSnap.docs.map((doc) => {
    const data = doc.data();

    return {
      id: doc.id,
      planId: String(data.planId ?? ""),
      planName: String(data.planName ?? "Unknown plan"),
      name: String(data.name ?? ""),
      email: String(data.email ?? ""),
      institution: String(data.institution ?? ""),
      requestedCourseMaterial: String(data.requestedCourseMaterial ?? ""),
      requestType: String(data.requestType ?? "waitlist"),
      createdAt: serializeDate(data.createdAt),
    };
  });

  const catalog = {
    courses: coursesSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title || "Untitled Course"),
        accessTier: data.accessTier || "free",
        showOnApp: Boolean(data.showOnApp),
        sectionsCount: Array.isArray(data.sections) ? data.sections.length : 0,
      };
    }),
    chapters: chaptersSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title || doc.id,
        nodeType: data.nodeType || "TEST",
        isPremium: Boolean(data.isPremium),
      };
    }),
    chapterGroups: chaptersSnap.docs
      .map((doc) => ({
        id: doc.id,
        title: String(doc.data().title || doc.id),
        nodeType: String(doc.data().nodeType || "TEST"),
        parentId: doc.data().parentId || null,
      }))
      .filter((item) => item.nodeType === "GROUP"),
    videoSections: videoSectionsSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title || "Untitled Section",
        accessTier: data.accessTier || "free",
      };
    }),
    videos: videosSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title || "Untitled Video",
        sectionId: data.sectionId || null,
        accessTier: data.accessTier || "free",
        provider: data.provider || "youtube",
      };
    }),
    quizzes: quizzesSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title || doc.id,
        type: data.type || "chapter",
        durationMinutes: data.durationMinutes || 0,
      };
    }),
    mocks: mocksSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: data.title || "Untitled Mock",
        type: data.type || "mock",
        attemptsCount: Array.isArray(data.attempts)
          ? data.attempts.length
          : data.attemptsCount ?? 0,
      };
    }),
    vivaCases: vivaSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: toCaseTitle(data),
        attemptsCount: data.attemptsCount ?? 0,
      };
    }),
    vivaFolders: vivaFoldersSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title || "Untitled Folder"),
        description: String(data.description || ""),
      };
    }),
  };

  return { plans, coupons, catalog, waitlistResponses };
}

export async function createPricingPlanWaitlistEntry(input: PricingPlanWaitlistInput) {
  const planDoc = await getAdminDb().collection("pricingPlans").doc(input.planId).get();

  if (!planDoc.exists) {
    throw new Error("Plan not found");
  }

  const plan = planDoc.data() ?? {};

  if (plan.isActive !== false) {
    throw new Error("Waitlist is only available for coming soon plans");
  }

  const docRef = await getAdminDb().collection("pricingPlanWaitlist").add({
    planId: planDoc.id,
    planName: String(plan.name ?? "Untitled Plan"),
    name: input.name,
    email: input.email,
    institution: input.institution,
    source: "pricing-page",
    createdAt: FieldValue.serverTimestamp(),
  });

  await notifyAdmin({ group: "Queries", key: "plan:" + docRef.id, title: "Plan waitlist - " + input.name,
    preview: String(plan.name || "Pricing enquiry"), detail: [plan.name, input.email, input.institution].join("\n"),
    url: "/dashboard/system/plan-creator?tab=waitlist&entry=" + docRef.id });
  return docRef.id;
}

export async function createPricingPlan(input: PricingPlanInput) {
  const pricing = await resolvePlanPricing(input);
  const primaryVersion = pricing.primaryVersion;

  const docRef = await getAdminDb().collection("pricingPlans").add({
    name: input.name,
    description: input.description,
    tag: input.tag,
    price: primaryVersion.price,
    originalPrice: primaryVersion.originalPrice,
    discountedPrice: primaryVersion.discountedPrice,
    embeddedLink: primaryVersion.embeddedLink,
    couponId: primaryVersion.couponId,
    couponCode: primaryVersion.couponCode,
    couponDiscountType: primaryVersion.couponDiscountType,
    couponDiscountValue: primaryVersion.couponDiscountValue,
    expiryMonths:
      Number.isFinite(primaryVersion.months) && primaryVersion.months > 0
        ? primaryVersion.months
        : 0,
    durationLabel: primaryVersion.durationLabel,
    billingLabel: primaryVersion.billingLabel,
    availabilityNote: input.availabilityNote,
    category: input.category,
    categorySortOrder: input.categorySortOrder,
    sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
    vivaMinutes: Number.isFinite(input.vivaMinutes) && input.vivaMinutes > 0 ? input.vivaMinutes : 0,
    featureBullets: input.featureBullets,
    versions: pricing.versions,
    currency: "GBP",
    isActive: input.isActive,
    selectedContent: input.selectedContent,
    accessScopes: input.accessScopes,
    eligibleCouponIds: pricing.eligibleCouponIds,
    marketingCouponId: pricing.marketingCouponId,
    contentCounts: countPlanSelection(input.selectedContent),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await syncCategorySortOrder(input.category, input.categorySortOrder);

  return docRef.id;
}

export async function updatePricingPlan(id: string, input: PricingPlanInput) {
  const pricing = await resolvePlanPricing(input);
  const primaryVersion = pricing.primaryVersion;

  await getAdminDb().collection("pricingPlans").doc(id).update({
    name: input.name,
    description: input.description,
    tag: input.tag,
    price: primaryVersion.price,
    originalPrice: primaryVersion.originalPrice,
    discountedPrice: primaryVersion.discountedPrice,
    embeddedLink: primaryVersion.embeddedLink,
    couponId: primaryVersion.couponId,
    couponCode: primaryVersion.couponCode,
    couponDiscountType: primaryVersion.couponDiscountType,
    couponDiscountValue: primaryVersion.couponDiscountValue,
    expiryMonths:
      Number.isFinite(primaryVersion.months) && primaryVersion.months > 0
        ? primaryVersion.months
        : 0,
    durationLabel: primaryVersion.durationLabel,
    billingLabel: primaryVersion.billingLabel,
    availabilityNote: input.availabilityNote,
    category: input.category,
    categorySortOrder: input.categorySortOrder,
    sortOrder: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
    vivaMinutes: Number.isFinite(input.vivaMinutes) && input.vivaMinutes > 0 ? input.vivaMinutes : 0,
    featureBullets: input.featureBullets,
    versions: pricing.versions,
    currency: "GBP",
    isActive: input.isActive,
    selectedContent: input.selectedContent,
    accessScopes: input.accessScopes,
    eligibleCouponIds: pricing.eligibleCouponIds,
    marketingCouponId: pricing.marketingCouponId,
    contentCounts: countPlanSelection(input.selectedContent),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await syncCategorySortOrder(input.category, input.categorySortOrder);
}

export async function createPlanMaterialRequest(input: {
  planId: string;
  userId: string;
  name: string;
  email: string;
  requestedCourseMaterial: string;
}) {
  const planDoc = await getAdminDb().collection("pricingPlans").doc(input.planId).get();
  if (!planDoc.exists) throw new Error("Plan not found");
  const plan = planDoc.data() ?? {};
  const docRef = await getAdminDb().collection("pricingPlanWaitlist").add({
    planId: planDoc.id,
    planName: String(plan.name ?? "Untitled plan"),
    userId: input.userId,
    name: input.name,
    email: input.email,
    institution: "",
    requestedCourseMaterial: input.requestedCourseMaterial,
    requestType: "course-material",
    source: "checkout-unavailable",
    createdAt: FieldValue.serverTimestamp(),
  });
  await notifyAdmin({ group: "Queries", key: "material:" + docRef.id, title: "Course enquiry - " + input.name,
    preview: String(input.requestedCourseMaterial), detail: [plan.name, input.email, input.requestedCourseMaterial].join("\n"),
    url: "/dashboard/system/plan-creator?tab=waitlist&entry=" + docRef.id });
  return { id: docRef.id, planName: String(plan.name ?? "Untitled plan") };
}

function normalizeCategoryName(value: unknown) {
  return String(value ?? "").trim().toLocaleLowerCase();
}

export async function updatePricingCategorySortOrder(category: string, categorySortOrder: number) {
  const normalizedCategory = String(category ?? "").trim();
  if (!normalizedCategory) throw new Error("Category is required");
  if (!Number.isInteger(categorySortOrder) || categorySortOrder < 0) {
    throw new Error("Category sort order must be a non-negative integer");
  }
  await syncCategorySortOrder(normalizedCategory, categorySortOrder);
}

async function syncCategorySortOrder(category: string, categorySortOrder: number) {
  const db = getAdminDb();
  const target = normalizeCategoryName(category);
  if (!target) return;
  const snapshot = await db.collection("pricingPlans").get();
  const matching = snapshot.docs.filter(
    (doc) => normalizeCategoryName(doc.data().category) === target,
  );
  for (let offset = 0; offset < matching.length; offset += 450) {
    const batch = db.batch();
    matching.slice(offset, offset + 450).forEach((doc) => {
      batch.update(doc.ref, { categorySortOrder, updatedAt: FieldValue.serverTimestamp() });
    });
    await batch.commit();
  }
}

export async function deletePricingPlan(id: string) {
  await getAdminDb().collection("pricingPlans").doc(id).delete();
}

export async function importPricingPresets() {
  const batch = getAdminDb().batch();

  for (const preset of frcsPricingPresets) {
    const existing = await getAdminDb()
      .collection("pricingPlans")
      .where("presetKey", "==", preset.presetKey)
      .limit(1)
      .get();

    const ref = existing.empty ? getAdminDb().collection("pricingPlans").doc() : existing.docs[0].ref;

    batch.set(
      ref,
      {
        presetKey: preset.presetKey,
        name: preset.name,
        category: preset.category,
        categorySortOrder: 0,
        description: preset.description,
        tag: preset.tag ?? "",
        price: preset.price,
        expiryMonths: preset.expiryMonths,
        durationLabel: preset.durationLabel ?? "",
        billingLabel: preset.billingLabel ?? "",
        versions: [
          {
            id: `${preset.presetKey}-default`,
            months: preset.expiryMonths,
            price: preset.price,
            originalPrice: preset.price,
            discountedPrice: preset.price,
            couponId: "",
            couponCode: "",
            embeddedLink: "",
            durationLabel: preset.durationLabel ?? "",
            billingLabel: preset.billingLabel ?? "",
          },
        ],
        availabilityNote: preset.availabilityNote ?? "",
        featureBullets: preset.featureBullets,
        sortOrder: preset.sortOrder,
        currency: "GBP",
        isActive: true,
        selectedContent: normalizePlanSelection(undefined),
        accessScopes: normalizePlanAccessScopes(undefined),
        contentCounts: countPlanSelection(normalizePlanSelection(undefined)),
        vivaMinutes: preset.vivaMinutes ?? 0,
        updatedAt: FieldValue.serverTimestamp(),
        ...(existing.empty ? { createdAt: FieldValue.serverTimestamp() } : {}),
      },
      { merge: true }
    );
  }

  await batch.commit();

  return { imported: frcsPricingPresets.length };
}

export async function createPricingCoupon(input: PricingCouponInput) {
  const existing = await getAdminDb()
    .collection("pricingCoupons")
    .where("code", "==", input.code)
    .limit(1)
    .get();

  if (!existing.empty) {
    throw new Error("Coupon code already exists");
  }

  const docRef = await getAdminDb().collection("pricingCoupons").add({
    code: input.code,
    description: input.description,
    discountType: input.discountType,
    discountValue: input.discountValue,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    isActive: input.isActive,
    isSecret: input.isSecret,
    allowedPlanIds: input.allowedPlanIds,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return docRef.id;
}

export async function updatePricingCouponStatus(id: string, isActive: boolean) {
  await getAdminDb().collection("pricingCoupons").doc(id).update({
    isActive,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function deletePricingCoupon(id: string) {
  const db = getAdminDb();
  await db.collection("pricingCoupons").doc(id).delete();

  try {
    const plansWithCoupon = await db
      .collection("pricingPlans")
      .where("eligibleCouponIds", "array-contains", id)
      .get();

    const batch = db.batch();
    for (const doc of plansWithCoupon.docs) {
      const data = doc.data() ?? {};
      const updatedEligible = (
        Array.isArray(data.eligibleCouponIds) ? data.eligibleCouponIds : []
      ).filter((cId: unknown) => cId !== id);

      const updates: Record<string, unknown> = {
        eligibleCouponIds: updatedEligible,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (data.marketingCouponId === id) {
        updates.marketingCouponId = "";
      }
      if (data.couponId === id) {
        updates.couponId = "";
        updates.couponCode = "";
        updates.couponDiscountType = null;
        updates.couponDiscountValue = null;
      }
      if (Array.isArray(data.versions)) {
        updates.versions = data.versions.map((v: any) => {
          if (v && v.couponId === id) {
            return {
              ...v,
              couponId: "",
              couponCode: "",
              couponDiscountType: null,
              couponDiscountValue: null,
              discountedPrice: v.originalPrice ?? v.price,
            };
          }
          return v;
        });
      }
      batch.update(doc.ref, updates);
    }

    const plansWithMarketing = await db
      .collection("pricingPlans")
      .where("marketingCouponId", "==", id)
      .get();
    for (const doc of plansWithMarketing.docs) {
      if (!plansWithCoupon.docs.some((d) => d.id === doc.id)) {
        batch.update(doc.ref, {
          marketingCouponId: "",
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    console.error("Failed to clean up pricingPlans references on coupon deletion:", error);
  }
}
