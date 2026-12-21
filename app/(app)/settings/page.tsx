"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useData } from "@/components/DataProvider";
import { isStandalone, NotificationsCard, unsubscribeDevice } from "@/components/settings/Notifications";
import { SiriCard } from "@/components/settings/SiriCard";
import { CalendarsCard } from "@/components/settings/CalendarsCard";
import { WeatherCard } from "@/components/settings/WeatherCard";
import { NotionCard } from "@/components/settings/NotionCard";
import { PhoneTabsCard } from "@/components/settings/PhoneTabsCard";
import { BackupCard } from "@/components/backup/BackupCard";
import { ClaudeUsageCard } from "@/components/settings/ClaudeUsageCard";
import { supabaseBrowser } from "@/lib/supabase/client";
import { applyTheme, type Theme } from "@/lib/theme";

export default function SettingsPage() {
  const router = useRouter();
  const [theme, setTheme] = useState<Theme>("system");
  const [email, setEmail] = useState<string | null>(null);
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    // Browser-only state (localStorage, display mode), read once on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme((localStorage.getItem("theme") as Theme) ?? "system");
    setStandalone(isStandalone());
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  const signOut = async () => {
    await unsubscribeDevice(); // this device stops getting this person's reminders
    await supabaseBrowser().auth.signOut();
    (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
    for (const k of Object.keys(localStorage)) if (k.startsWith("lifehub:")) localStorage.removeItem(k);
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Settings</h1>

      <ProfileCard />
      <PhoneTabsCard />
      <NotificationsCard />
      <CalendarsCard />
      <NotionCard />
      <SiriCard />
      <WeatherCard />
      <ClaudeUsageCard />
      <BackupCard />

      <section className="card p-4" aria-label="Help and updates">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Help & updates</h2>
        <div className="grid grid-cols-2 gap-2">
          <Link href="/help" className="btn-outline">
            ❓ Help
          </Link>
          <Link href="/whats-new" className="btn-outline">
            ✨ What&apos;s new
          </Link>
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Appearance</h2>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
          {(["system", "light", "dark"] as Theme[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTheme(t);
                applyTheme(t);
              }}
              className={`min-h-11 rounded-lg text-sm font-medium capitalize ${theme === t ? "bg-white shadow dark:bg-stone-600" : "text-stone-500"}`}
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Install</h2>
        {standalone ? (
          <p>Running as an installed app. ✓</p>
        ) : (
          <p className="text-stone-600 dark:text-stone-400">
            On iPhone or iPad: open this site in Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
          </p>
        )}
        <p className="mt-2 text-sm text-stone-500">Days run on Chicago time (America/Chicago).</p>
      </section>

      <section className="card p-4">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Account</h2>
        <p className="mb-3 text-stone-600 dark:text-stone-400">{email ?? "…"}</p>
        <button className="btn-outline w-full" onClick={signOut}>
          Sign out
        </button>
      </section>
    </div>
  );
}

function ProfileCard() {
  const { profile } = useData();
  if (!profile) return null;
  // Keyed so the form starts from the loaded profile.
  return <ProfileForm key={profile.user_id} />;
}

function ProfileForm() {
  const { profile, saveProfile } = useData();
  const [name, setName] = useState(profile?.display_name ?? "");
  const [hints, setHints] = useState(profile?.parse_hints ?? "");
  const [saved, setSaved] = useState(false);
  const home = profile?.home === "lists" ? "lists" : "today";

  const save = async () => {
    const err = await saveProfile({ display_name: name.trim() || null, parse_hints: hints.trim() || null });
    if (!err) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    }
  };

  return (
    <section className="card space-y-4 p-4">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">You</h2>
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">Your name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={save} placeholder="First name" />
      </label>
      <div>
        <span className="mb-1 block text-sm text-stone-500">Open the app to</span>
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
          {(["lists", "today"] as const).map((h) => (
            <button
              key={h}
              onClick={() => saveProfile({ home: h })}
              className={`min-h-11 rounded-lg text-sm font-medium ${home === h ? "bg-white shadow dark:bg-stone-600" : "text-stone-500"}`}
            >
              {h === "lists" ? "Lists" : "Today planner"}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-stone-500">About you (helps the brain dump sort tasks)</span>
        <textarea
          className="input min-h-24 text-sm"
          value={hints}
          onChange={(e) => setHints(e.target.value)}
          onBlur={save}
          placeholder="Work: what you do, names of coworkers, systems. Pets. Hobbies."
        />
        <span className="mt-1 block text-xs text-stone-400">Sent to Claude only when you use the brain dump on Today.</span>
      </label>
      {saved && <p className="text-sm text-emerald-600">Saved.</p>}
    </section>
  );
}
