import type { Area } from "./types";

// Work blue, Personal green, Pet care orange, Money teal, Cards purple, Home rose, Meals amber, Health sky.
// Full class strings so Tailwind can see them.
export const AREA_META: Record<Area, { label: string; dot: string; block: string; chip: string; bar: string }> = {
  work: {
    label: "Work",
    dot: "bg-blue-600",
    block: "bg-blue-600 text-white border-blue-700",
    chip: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
    bar: "bg-blue-600",
  },
  personal: {
    label: "Personal",
    dot: "bg-green-600",
    block: "bg-green-600 text-white border-green-700",
    chip: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
    bar: "bg-green-600",
  },
  dog_care: {
    label: "Pet care",
    dot: "bg-orange-500",
    block: "bg-orange-500 text-white border-orange-600",
    chip: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
    bar: "bg-orange-500",
  },
  money: {
    label: "Money",
    dot: "bg-teal-600",
    block: "bg-teal-600 text-white border-teal-700",
    chip: "bg-teal-100 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
    bar: "bg-teal-600",
  },
  cards: {
    label: "Cards",
    dot: "bg-violet-600",
    block: "bg-violet-600 text-white border-violet-700",
    chip: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
    bar: "bg-violet-600",
  },
  home: {
    label: "Home",
    dot: "bg-rose-600",
    block: "bg-rose-600 text-white border-rose-700",
    chip: "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
    bar: "bg-rose-600",
  },
  meals: {
    label: "Meals",
    dot: "bg-amber-500",
    block: "bg-amber-700 text-white border-amber-800",
    chip: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
    bar: "bg-amber-500",
  },
  health: {
    label: "Health",
    dot: "bg-sky-600",
    block: "bg-sky-700 text-white border-sky-800",
    chip: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
    bar: "bg-sky-600",
  },
};
