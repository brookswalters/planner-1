import { Suspense } from "react";
import { WrapView } from "@/components/sports/Wrap";

export const metadata = { title: "Season wrap-up · Life Hub" };

export default function WrapPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl text-stone-500">Loading…</div>}>
      <WrapView />
    </Suspense>
  );
}
