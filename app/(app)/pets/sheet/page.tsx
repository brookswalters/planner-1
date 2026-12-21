import { Suspense } from "react";
import { PetSheet } from "@/components/hank/PetSheet";

export const metadata = { title: "Sitter sheet · Life Hub" };

export default function PetSheetPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl text-stone-500">Loading…</div>}>
      <PetSheet />
    </Suspense>
  );
}
