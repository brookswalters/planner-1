"use client";
import { useData } from "@/components/DataProvider";
import { ListsView } from "@/components/lists/ListsView";
import { TodayView } from "@/components/today/TodayView";

// "/" opens whichever screen this person picked as home in Settings.
export default function HomePage() {
  const { profile } = useData();
  return profile?.home === "lists" ? <ListsView /> : <TodayView />;
}
