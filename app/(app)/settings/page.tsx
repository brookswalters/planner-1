"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
    setStandalone(matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  const signOut = async () => {
    await supabaseBrowser().auth.signOut();
    localStorage.removeItem("lifehub:snapshot:v1");
    router.replace("/login");
    router.refresh();
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Settings</h1>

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
