import Link from "next/link";

export const metadata = { title: "More · Life Hub" };

const LINKS = [
  { href: "/review", emoji: "📈", label: "Weekly review", sub: "How the week went, and next week's 3" },
  { href: "/money", emoji: "💵", label: "Money", sub: "Forecast, spending, bills, accounts" },
  { href: "/pencil", emoji: "✏️", label: "Pencil page", sub: "Write by hand, then turn it into tasks" },
  { href: "/memories", emoji: "🏟️", label: "Memories", sub: "Games, concerts, golf, trips" },
  { href: "/people", emoji: "💞", label: "People", sub: "Ken's favorites, gifts, dates to remember" },
  { href: "/hank", emoji: "🐕", label: "Hank", sub: "Checklist, meds, vet, weight" },
  { href: "/settings", emoji: "⚙️", label: "Settings", sub: "Notifications, calendars, Siri, weather" },
];

export default function MorePage() {
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <h1 className="text-2xl font-bold tracking-tight">More</h1>
      <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-16 items-center gap-3 px-4 py-3">
              <span className="text-2xl" aria-hidden>
                {l.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{l.label}</span>
                <span className="block text-sm text-stone-500">{l.sub}</span>
              </span>
              <span className="text-stone-400" aria-hidden>
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
