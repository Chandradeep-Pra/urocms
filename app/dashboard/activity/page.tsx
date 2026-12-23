import { Suspense } from "react";
import ActivityCentre from "@/components/dashboard/activity/ActivityCentre";

export default function ActivityPage() {
  return (
    <Suspense fallback={<p>Loading notifications…</p>}>
      <ActivityCentre />
    </Suspense>
  );
}
