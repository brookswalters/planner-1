import Link from "next/link";
import { MissingTabs } from "@/components/more/MissingTabs";

export const metadata = { title: "More · Life Hub" };

const LINKS = [
  { href: "/calendar", emoji: "🗓️", label: "Calendar", sub: "Month or week: tasks, your events, trips, birthdays, bills" },
  { href: "/plan", emoji: "🧭", label: "Plan the week", sub: "The week's 3, each day at a glance, a day for loose tasks" },
  { href: "/review", emoji: "📈", label: "Weekly review", sub: "How the week went, and next week's 3" },
  { href: "/radar", emoji: "📡", label: "Bills & renewals", sub: "Bills, subscriptions, car dates and refills in the next 30 days" },
  { href: "/habits", emoji: "✅", label: "Habits & routines", sub: "Daily habits with streaks, morning and bedtime checklists" },
  { href: "/reset", emoji: "🧹", label: "New-year reset", sub: "Clear slipping tasks and old Someday items, bills, budgets and habits" },
  { href: "/recap", emoji: "📊", label: "Recap", sub: "Your month or year in numbers: tasks, habits, gym, memories, highlights" },
  { href: "/work", emoji: "💼", label: "Work", sub: "Wins for your 1:1, on-call runbook, BA project, learning" },
  { href: "/journal", emoji: "📝", label: "Journal", sub: "One line a night, plus on this day in past years" },
  { href: "/media", emoji: "🎬", label: "Watch & read", sub: "Movies, shows and books, with your Letterboxd diary" },
  { href: "/trips", emoji: "🧳", label: "Trips", sub: "Dates, budget, packing list and to-dos" },
  { href: "/money", emoji: "💵", label: "Money", sub: "Forecast, spending, bills, accounts" },
  { href: "/home", emoji: "🏠", label: "Home", sub: "Cleaning schedule, upkeep, 15-minute reset" },
  { href: "/house", emoji: "🏡", label: "House hunting", sub: "Buying checklist, homes you're watching, monthly cost" },
  { href: "/apartments", emoji: "🏢", label: "Apartment search", sub: "Places you like, each of your pros and cons, side by side" },
  { href: "/moving", emoji: "🚚", label: "Moving plan", sub: "Countdown checklist, new-address list, packing by room, moving budget" },
  { href: "/documents", emoji: "🗂️", label: "Warranties & documents", sub: "Receipts, warranties, manuals, IDs, with expiry reminders" },
  { href: "/inventory", emoji: "📦", label: "Home inventory", sub: "What you own, room by room, with photos and values for insurance" },
  { href: "/car", emoji: "🚗", label: "Car", sub: "Oil changes and upkeep, registration and insurance, repair costs" },
  { href: "/meals", emoji: "🍽️", label: "Meals", sub: "Recipes, the week's plan, groceries, what to make" },
  { href: "/play", emoji: "🎮", label: "Play", sub: "Daily games and streaks, video games, Minecraft city" },
  { href: "/sports", emoji: "🏈", label: "Sports", sub: "Fantasy leagues, contests and pools" },
  { href: "/pencil", emoji: "✏️", label: "Pencil page", sub: "Write by hand, then turn it into tasks" },
  { href: "/memories", emoji: "🏟️", label: "Memories", sub: "Games, concerts, golf, trips" },
  { href: "/people", emoji: "💞", label: "People", sub: "Your person's favorites, gifts, dates to remember" },
  { href: "/us", emoji: "🫶", label: "Us", sub: "Shared with your person: plans, date ideas, who's handling what" },
  { href: "/pets", emoji: "🐾", label: "Pets", sub: "Each pet's checklist, meds, vet, weight" },
  { href: "/health", emoji: "🩺", label: "Health", sub: "Doctors and visits, meds, a symptom log, your info card" },
  { href: "/gym", emoji: "🏋️", label: "Gym", sub: "Log workouts, routines, personal bests, your weekly goal" },
  { href: "/settings", emoji: "⚙️", label: "Settings", sub: "Notifications, calendars, Siri, weather" },
  { href: "/help", emoji: "❓", label: "Help", sub: "How to use each screen" },
  { href: "/whats-new", emoji: "✨", label: "What's new", sub: "Every update, newest first" },
];

// Card Vault is its own app: More links out to it when its address is set.
const CARD_VAULT = process.env.NEXT_PUBLIC_CARD_VAULT_URL;

export default function MorePage() {
  const links = CARD_VAULT
    ? [
        ...LINKS.slice(0, 3),
        { href: CARD_VAULT, emoji: "🃏", label: "Sports cards", sub: "Opens Card Vault: collection, selling, shipping" },
        ...LINKS.slice(3),
      ]
    : LINKS;
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <h1 className="text-2xl font-bold tracking-tight">More</h1>
      <form action="/search" role="search">
        <input type="search" name="q" className="input" placeholder="🔍 Search everything" aria-label="Search everything" enterKeyHint="search" autoComplete="off" />
      </form>
      <MissingTabs />
      <ul className="card divide-y divide-stone-100 dark:divide-stone-800">
        {links.map((l) => (
          <li key={l.href}>
            {l.href.startsWith("https://") ? (
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="flex min-h-16 items-center gap-3 px-4 py-3">
                <span className="text-2xl" aria-hidden>
                  {l.emoji}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{l.label}</span>
                  <span className="block text-sm text-stone-500">{l.sub}</span>
                </span>
                <span className="text-stone-400" aria-hidden>
                  ↗
                </span>
              </a>
            ) : (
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
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
