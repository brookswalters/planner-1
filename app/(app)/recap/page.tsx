import { RecapView } from "@/components/recap/RecapView";

export const metadata = { title: "Recap · Life Hub" };

export default async function RecapPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  return <RecapView initial={view === "year" ? "year" : "month"} />;
}
