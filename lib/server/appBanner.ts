import type { Banner } from "@/lib/courseDetails";

// Existing apps append ".webp" to the banner key.
export function appBanner(banner: Banner) {
  return banner.startsWith("https://") ? "custom-" + Buffer.from(banner).toString("base64url") : banner;
}
