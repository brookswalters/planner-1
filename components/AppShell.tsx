"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useData } from "./DataProvider";
import { MoneyPaidToast } from "./money/MoneyPaidToast";
import { QuickAdd } from "@/components/QuickAdd";
import { FocusPill } from "@/components/focus/FocusTimer";
import { Sidebar } from "./Sidebar";
import { UndoToast } from "./UndoToast";
import { HelpFooter } from "./help/HelpFooter";
import { NewsBanner } from "./help/NewsBanner";
import { TAB_EVENT, TAB_KEY, TAB_OPTIONS, phoneTabs, readTabs } from "./phoneTabs";
import {
  IconCalendar,
  IconGoals,
  IconHealth,
  IconHome,
  IconMeals,
  IconList,
  IconMemories,
  IconMoney,
  IconMore,
  IconPaw,
  IconPeople,
  IconPersonal,
  IconPlay,
  IconSearch,
  IconSettings,
  IconToday,
  IconWeek,
  IconWork,
} from "./icons";

const TODAY = { href: "/today", label: "Today", Icon: IconToday };
const LISTS = { href: "/lists", label: "Lists", Icon: IconList };
const WEEK = { href: "/week", label: "Week", Icon: IconWeek, also: ["/review", "/plan", "/recap"] };
const GOALS = { href: "/goals", label: "Goals", Icon: IconGoals };
// iPad / desktop top bar has room for everything.
const WIDE_REST = [
  WEEK,
  { href: "/calendar", label: "Calendar", Icon: IconCalendar },
  GOALS,
  { href: "/work", label: "Work", Icon: IconWork },
  { href: "/journal", label: "Personal", Icon: IconPersonal, also: ["/media", "/trips"] },
  { href: "/money", label: "Money", Icon: IconMoney, also: ["/radar"] },
  { href: "/home", label: "Home", Icon: IconHome, also: ["/house", "/apartments", "/moving", "/car", "/documents"] },
  { href: "/meals", label: "Meals", Icon: IconMeals },
  { href: "/play", label: "Play", Icon: IconPlay, also: ["/sports"] },
  { href: "/memories", label: "Memories", Icon: IconMemories, roomy: true },
  { href: "/people", label: "People", Icon: IconPeople, also: ["/us"], roomy: true },
  { href: "/pets", label: "Pets", Icon: IconPaw, also: ["/hank"], roomy: true },
  { href: "/health", label: "Health", Icon: IconHealth, also: ["/gym", "/habits"], roomy: true },
  { href: "/settings", label: "Settings", Icon: IconSettings, roomy: true },
];
// Below lg (iPad portrait) the "roomy" links fold into More so the bar fits.
const ROOMY = WIDE_REST.filter((n) => "roomy" in n).flatMap((n) => [n.href, ...("also" in n ? (n.also ?? []) : [])]);
// Phone tab bar: five slots, the rest live under More.
const MORE = { href: "/more", label: "More", Icon: IconMore };
const SEARCH = { href: "/search", label: "Search", Icon: IconSearch };
const UNDER_MORE = [
  "/more",
  "/calendar",
  "/work",
  "/journal",
  "/media",
  "/trips",
  "/money",
  "/home",
  "/house",
  "/apartments",
  "/moving",
  "/car",
  "/meals",
  "/play",
  "/sports",
  "/pencil",
  "/review",
  "/plan",
  "/radar",
  "/habits",
  "/recap",
  "/documents",
  "/memories",
  "/people",
  "/us",
  "/hank",
  "/pets",
  "/health",
  "/gym",
  "/settings",
  "/help",
  "/whats-new",
  "/search",
];

export function AppShell({ children }: { children: ReactNode }) {
  const raw = usePathname();
  const { profile } = useData();
  const listsHome = profile?.home === "lists";
  // Home screen goes first; "/" counts as the home tab.
  const homes = listsHome ? [LISTS, TODAY] : [TODAY, LISTS];
  const NAV = [...homes, ...WIDE_REST];
  // Phone tabs: home first, three the person picked (Settings → Phone tabs), then More.
  const [saved, setSaved] = useState<string[] | null>(null);
  useEffect(() => {
    const load = () => setSaved(readTabs());
    const t = setTimeout(load, 0);
    const onStorage = (e: StorageEvent) => e.key === TAB_KEY && load();
    window.addEventListener(TAB_EVENT, load);
    window.addEventListener("storage", onStorage);
    return () => {
      clearTimeout(t);
      window.removeEventListener(TAB_EVENT, load);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const byHref = new Map([TODAY, LISTS, ...WIDE_REST, SEARCH].map((n) => [n.href, n]));
  // ⌘K / Ctrl+K, or / when not typing, opens Search from anywhere.
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault();
        router.push("/search");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  const picks = phoneTabs(homes[0].href, saved);
  const TABS = [homes[0], ...picks.map((h) => byHref.get(h)!).filter(Boolean), MORE];
  const path = raw === "/" ? (listsHome ? "/lists" : "/today") : raw;
  const under = (h: string) => path === h || path.startsWith(h + "/");
  const tabPaths = (href: string) => [href, ...(TAB_OPTIONS.find((o) => o.href === href)?.also ?? [])];
  const inTabs = new Set(TABS.flatMap((t) => (t.href === "/more" ? [] : tabPaths(t.href))));
  const tabActive = (href: string) =>
    href === "/more"
      ? UNDER_MORE.filter((h) => !inTabs.has(h)).some(under) ||
        ["/lists", "/today", "/week", "/goals", "/review", "/plan", "/recap"].filter((h) => !inTabs.has(h)).some(under)
      : tabPaths(href).some(under);
  return (
    <div className="min-h-dvh pt-safe">
      {/* Top nav: iPad (wide screens get the sidebar) */}
      <nav className="sticky top-0 z-30 hidden border-b border-stone-200 bg-stone-50/90 backdrop-blur md:block xl:hidden dark:border-stone-800 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-7xl items-center gap-1 px-4 py-2">
          {[...NAV, { ...MORE, narrow: true }].map(
            ({
              href,
              label,
              Icon,
              also,
              roomy,
              narrow,
            }: {
              href: string;
              label: string;
              Icon: typeof IconToday;
              also?: string[];
              roomy?: boolean;
              narrow?: boolean;
            }) => {
              const active = narrow
                ? ["/more", ...ROOMY].some((h) => path === h || path.startsWith(h + "/"))
                : [href, ...(also ?? [])].some((h) => path === h || path.startsWith(h + "/"));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`${roomy ? "max-lg:hidden" : narrow ? "lg:hidden" : ""} btn flex-col gap-0 px-2 text-xs ${active ? "bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-white" : "text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900"}`}
                >
                  <Icon width={18} height={18} />
                  {label}
                </Link>
              );
            },
          )}
          <Link
            href="/search"
            aria-label="Search (⌘K)"
            title="Search (⌘K)"
            className={`btn ml-auto shrink-0 px-2 ${path === "/search" ? "bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-white" : "text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900"}`}
          >
            <IconSearch width={20} height={20} />
          </Link>
        </div>
      </nav>

      {/* Mac / wide screens: a left column */}
      <Sidebar path={path} name={profile?.display_name ? `${profile.display_name}'s Hub` : "Life Hub"} listsHome={listsHome} />
      <div className="xl:pl-60">
        <main className="mx-auto max-w-7xl px-4 pb-28 pt-4 md:pb-24 xl:px-8 xl:pt-6">
          <NewsBanner />
          {children}
          <HelpFooter home={listsHome ? "/lists" : "/today"} />
        </main>
      </div>
      <MoneyPaidToast />
      <UndoToast />
      <QuickAdd />
      <FocusPill />

      {/* Bottom tabs: phone */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 pb-safe backdrop-blur md:hidden dark:border-stone-800 dark:bg-stone-900/95">
        <div className="grid grid-cols-5">
          {TABS.map(({ href, label, Icon }) => {
            const active = tabActive(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? "text-stone-900 dark:text-white" : "text-stone-500"}`}
              >
                <Icon />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
