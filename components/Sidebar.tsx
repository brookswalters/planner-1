"use client";
import Link from "next/link";
import type { SVGProps } from "react";
import {
  IconCalendar,
  IconGoals,
  IconHealth,
  IconHome,
  IconList,
  IconMeals,
  IconMemories,
  IconMoney,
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

type Icon = (p: SVGProps<SVGSVGElement>) => React.ReactNode;
type Sub = { href: string; label: string };
type Item = { href: string; label: string; Icon: Icon; subs?: Sub[] };

const TODAY: Item = { href: "/today", label: "Today", Icon: IconToday };
const LISTS: Item = { href: "/lists", label: "Lists", Icon: IconList };
const PLAN: Item[] = [
  {
    href: "/week",
    label: "Week",
    Icon: IconWeek,
    subs: [
      { href: "/plan", label: "Plan the week" },
      { href: "/review", label: "Weekly review" },
      { href: "/recap", label: "Recap" },
    ],
  },
  { href: "/calendar", label: "Calendar", Icon: IconCalendar },
  { href: "/goals", label: "Goals", Icon: IconGoals },
];
const LIFE: Item[] = [
  { href: "/work", label: "Work", Icon: IconWork },
  {
    href: "/journal",
    label: "Personal",
    Icon: IconPersonal,
    subs: [
      { href: "/media", label: "Watch & read" },
      { href: "/trips", label: "Trips" },
      { href: "/pencil", label: "Pencil page" },
    ],
  },
  {
    href: "/money",
    label: "Money",
    Icon: IconMoney,
    subs: [{ href: "/radar", label: "Bills & renewals" }],
  },
  {
    href: "/home",
    label: "Home",
    Icon: IconHome,
    subs: [
      { href: "/house", label: "House hunting" },
      { href: "/apartments", label: "Apartment search" },
      { href: "/moving", label: "Moving plan" },
      { href: "/car", label: "Car" },
      { href: "/documents", label: "Documents" },
    ],
  },
  { href: "/meals", label: "Meals", Icon: IconMeals },
  {
    href: "/health",
    label: "Health",
    Icon: IconHealth,
    subs: [
      { href: "/gym", label: "Gym" },
      { href: "/habits", label: "Habits & routines" },
    ],
  },
  {
    href: "/pets",
    label: "Pets",
    Icon: IconPaw,
    subs: [{ href: "/hank", label: "Vet costs" }],
  },
  { href: "/play", label: "Play", Icon: IconPlay, subs: [{ href: "/sports", label: "Sports" }] },
];
const PEOPLE: Item[] = [
  {
    href: "/people",
    label: "People",
    Icon: IconPeople,
    subs: [{ href: "/us", label: "Us" }],
  },
  { href: "/memories", label: "Memories", Icon: IconMemories },
];

const on = (path: string, h: string) => path === h || path.startsWith(h + "/");
const ROW = "flex min-h-9 items-center gap-3 rounded-lg px-3 text-sm";
const IDLE =
  "text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-900 dark:hover:text-white";
const ACTIVE =
  "bg-stone-200 font-medium text-stone-900 dark:bg-stone-800 dark:text-white";

function Row({ item, path }: { item: Item; path: string }) {
  const subs = item.subs ?? [];
  const here = on(path, item.href);
  const open = here || subs.some((s) => on(path, s.href));
  return (
    <li>
      <Link
        href={item.href}
        aria-current={here ? "page" : undefined}
        className={`${ROW} ${here ? ACTIVE : open ? "font-medium text-stone-900 dark:text-white" : IDLE}`}
      >
        <item.Icon width={18} height={18} aria-hidden />
        {item.label}
      </Link>
      {open && subs.length > 0 && (
        <ul className="mb-1 ml-[1.15rem] mt-0.5 space-y-0.5 border-l border-stone-200 pl-3 dark:border-stone-800">
          {subs.map((s) => {
            const sHere = on(path, s.href);
            return (
              <li key={s.href}>
                <Link
                  href={s.href}
                  aria-current={sHere ? "page" : undefined}
                  className={`flex min-h-8 items-center rounded-lg px-3 text-sm ${sHere ? ACTIVE : IDLE}`}
                >
                  {s.label}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

function Group({
  title,
  items,
  path,
}: {
  title?: string;
  items: Item[];
  path: string;
}) {
  return (
    <div>
      {title && (
        <h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-stone-400">
          {title}
        </h2>
      )}
      <ul className="space-y-0.5">
        {items.map((i) => (
          <Row key={i.href} item={i} path={path} />
        ))}
      </ul>
    </div>
  );
}

/** Mac / wide screens: everything in a left column instead of a top bar that runs off the screen. */
export function Sidebar({
  path,
  name,
  listsHome,
}: {
  path: string;
  name: string;
  listsHome: boolean;
}) {
  const homes = listsHome ? [LISTS, TODAY] : [TODAY, LISTS];
  return (
    <aside
      aria-label="Sections"
      className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-stone-200 bg-stone-50 pt-safe xl:flex dark:border-stone-800 dark:bg-stone-950"
    >
      <div className="flex items-center justify-between gap-2 px-5 pb-2 pt-4">
        <span className="truncate font-semibold tracking-tight">{name}</span>
      </div>
      <div className="px-3 pb-2">
        <Link
          href="/search"
          className={`${ROW} border border-stone-200 dark:border-stone-800 ${on(path, "/search") ? ACTIVE : IDLE}`}
        >
          <IconSearch width={16} height={16} aria-hidden />
          <span className="flex-1">Search</span>
          <kbd className="text-xs text-stone-400">⌘K</kbd>
        </Link>
      </div>
      <nav aria-label="All sections" className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
        <Group items={[...homes, ...PLAN]} path={path} />
        <Group title="Life" items={LIFE} path={path} />
        <Group title="People" items={PEOPLE} path={path} />
      </nav>
      <div className="space-y-0.5 border-t border-stone-200 px-3 py-2 dark:border-stone-800">
        <Link
          href="/settings"
          aria-current={on(path, "/settings") ? "page" : undefined}
          className={`${ROW} ${on(path, "/settings") ? ACTIVE : IDLE}`}
        >
          <IconSettings width={18} height={18} aria-hidden />
          Settings
        </Link>
        <Link
          href="/more"
          aria-current={on(path, "/more") ? "page" : undefined}
          className={`${ROW} ${on(path, "/more") ? ACTIVE : IDLE}`}
        >
          <span className="w-[18px] text-center" aria-hidden>
            ⋯
          </span>
          Everything else
        </Link>
      </div>
    </aside>
  );
}
