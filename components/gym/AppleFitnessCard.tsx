"use client";
import { useEffect, useState } from "react";
import { Copy } from "@/components/settings/SiriCard";
import { prettyDate, todayCT } from "@/lib/time";
import type { GymApi } from "./useGym";

/** Apple Fitness → Gym: a token of its own and the steps to send workouts from the iPhone. */
export function AppleFitnessCard({ g }: { g: GymApi }) {
  const [state, setState] = useState<"loading" | "none" | "on">("loading");
  const [token, setToken] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    // Browser-only: the site's address for the iPhone, and whether a token exists.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOrigin(window.location.origin);
    g.supabase
      .from("api_tokens")
      .select("id")
      .eq("label", "Apple Fitness")
      .limit(1)
      .then(({ data }) => setState(data?.length ? "on" : "none"));
  }, [g.supabase]);

  const make = async () => {
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/capture/token?for=fitness", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setErr(/scope/.test(j.error ?? "") ? "Run the Apple Fitness database update first (supabase/migrations/20270107000000_gym_apple.sql)." : (j.error ?? "Couldn't make a token."));
    setToken(j.token);
    setSteps(true);
    setState("on");
  };
  const revoke = async () => {
    if (!window.confirm("Stop Apple Fitness sending workouts? Workouts already here stay.")) return;
    setBusy(true);
    await fetch("/api/capture/token?for=fitness", { method: "DELETE" });
    setBusy(false);
    setToken(null);
    setState("none");
  };

  const fromApple = g.workouts.filter((w) => w.ext_id?.startsWith("apple:")).length;
  return (
    <section id="apple" className="card min-w-0 scroll-mt-20 space-y-2 p-4 md:col-span-2" aria-label="Apple Fitness">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="whitespace-nowrap text-sm font-semibold uppercase tracking-wide text-stone-500">⌚ Apple Fitness</h2>
        {state === "on" && !token && (
          <div className="-mr-2 flex gap-1 whitespace-nowrap">
            <button className="btn-ghost min-h-9 px-2 text-sm" onClick={() => setSteps(!steps)}>
              {steps ? "Hide steps" : "Steps"}
            </button>
            <button className="btn-ghost min-h-9 px-2 text-sm" disabled={busy} onClick={make}>
              New token
            </button>
            <button className="btn-ghost min-h-9 px-2 text-sm text-red-600" disabled={busy} onClick={revoke}>
              Turn off
            </button>
          </div>
        )}
      </div>
      {state === "on" ? (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Connected
          {g.appleLast ? ` · last workout came in ${prettyDate(todayCT(new Date(g.appleLast)), g.today)}` : " · waiting for the first workout"}
          {fromApple ? ` · ${fromApple} from Apple` : ""}
        </p>
      ) : (
        <p className="text-sm text-stone-600 dark:text-stone-400">
          Workouts you track on your Apple Watch or iPhone show up here by themselves: runs with miles, lifts on your routine days, classes, with minutes, calories and heart rate. If you
          already logged it here, Apple&apos;s numbers are added to it instead of making a second one.
        </p>
      )}
      {state === "none" && (
        <button className="btn-primary w-full" disabled={busy} onClick={make}>
          Connect Apple Fitness
        </button>
      )}
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err}
        </p>
      )}
      {token && (
        <div className="space-y-1 text-sm">
          <p className="font-medium">Your token (shown once; it works like a password, so keep it to yourself):</p>
          <Copy value={token} label="token" />
        </div>
      )}
      {steps && (
        <div className="space-y-3 rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-950">
          <p>
            Apple doesn&apos;t let websites read Fitness, so your iPhone sends each workout here. The easy way is the <strong>Health Auto Export</strong> app (App Store; its
            automatic sync is a paid upgrade). It sends straight from your phone to Life Hub, nowhere else.
          </p>
          <ol className="list-decimal space-y-2 pl-5 text-stone-700 dark:text-stone-300">
            <li>Install Health Auto Export and allow it to read Workouts in the Health prompt.</li>
            <li>
              Open <strong>Automations</strong> → <strong>+</strong> → <strong>REST API</strong>. URL:
              <div className="mt-1">
                <Copy value={`${origin}/api/gym/apple`} label="URL" />
              </div>
            </li>
            <li>
              Headers: add <strong>Authorization</strong> = <code>Bearer</code> + a space + your token{token ? "" : " (tap New token if you didn't save it)"}.
            </li>
            <li>
              Data type <strong>Workouts</strong>, format <strong>JSON</strong>. Turn it on. Workouts arrive after they finish (iPhone may wait until it&apos;s unlocked).
            </li>
            <li>To bring in older workouts, use the app&apos;s Manual Export with the same settings and a date range. Sending one twice doesn&apos;t double it.</li>
            <li>
              Sleep &amp; steps too? Add a second automation the same way with data type <strong>Health Metrics</strong> (Step Count, Sleep Analysis,
              Resting Heart Rate). They show in <strong>Health → Sleep &amp; steps</strong>.
            </li>
          </ol>
          <p className="text-stone-500">
            Or from a Shortcut: <strong>Get Contents of URL</strong>, POST, the same header, JSON body with <code>type</code> (Run, Strength, Yoga…), <code>minutes</code>,{" "}
            <code>miles</code> and <code>calories</code>.
          </p>
          {token && (
            <button className="btn-outline w-full" onClick={() => setToken(null)}>
              I&apos;ve saved it
            </button>
          )}
        </div>
      )}
    </section>
  );
}
