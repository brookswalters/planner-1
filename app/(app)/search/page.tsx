import { Suspense } from "react";
import { SearchView } from "@/components/search/SearchView";

export const metadata = { title: "Search · Life Hub" };

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchView />
    </Suspense>
  );
}
