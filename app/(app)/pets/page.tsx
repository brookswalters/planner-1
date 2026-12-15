import { Suspense } from "react";
import { HankView } from "@/components/hank/HankView";

export const metadata = { title: "Pets · Life Hub" };

export default function PetsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl text-stone-500">Loading…</div>}>
      <HankView />
    </Suspense>
  );
}
