"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";

type State = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";

const DIGEST_TIMES = [null, "07:00", "07:30", "08:00", "08:30", "09:00"] as const;
const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]; // index = weekly_day
const WEEKLY_TIMES = ["09:00", "10:00", "12:00", "17:00", "19:00"] as const;
const QUIET = [
  { label: "Off", start: null, end: null },
  { label: "9p–7a", start: "21:00", end: "07:00" },
  { label: "10p–7a", start: "22:00", end: "07:00" },
  { label: "10p–8a", start: "22:00", end: "08:00" },
  { label: "11p–8a", start: "23:00", end: "08:00" },
] as const;

function b64ToBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function isStandalone() {
  return matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Remove this device's subscription (used on sign-out so someone else's reminders don't land here). */
export async function unsubscribeDevice() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await fetch("/api/push/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
    await sub.unsubscribe();
  } catch {
    // best effort
  }
}

export function NotificationsCard() {
  const { profile } = useData();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
        setState(ios && !isStandalone() ? "needs-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })();
  }, []);

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) throw new Error("Notifications aren't set up on the server yet (VAPID keys missing).");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setState(perm === "denied" ? "denied" : "off");
        return;
      }
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save this device.");
      setState("on");
      setMsg("Notifications are on for this device.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Couldn't turn on notifications.");
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    await unsubscribeDevice();
    setState("off");
    setMsg(null);
    setBusy(false);
  };

  const test = async () => {
    setMsg(null);
    const res = await fetch("/api/push/test", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setMsg(res.ok ? "Sent. It should pop up in a few seconds." : (j.error ?? "Test failed."));
  };


  return (
    <section className="card p-4">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Notifications</h2>
      {state === "needs-install" && (
        <p className="text-stone-600 dark:text-stone-400">
          On iPhone, notifications only work from the installed app. In Safari tap <strong>Share</strong> → <strong>Add to Home Screen</strong>, open
          the app from your Home Screen, then come back here.
        </p>
      )}
      {state === "unsupported" && <p className="text-stone-600 dark:text-stone-400">This browser can&apos;t do notifications.</p>}
      {state === "denied" && (
        <p className="text-stone-600 dark:text-stone-400">
          Notifications are blocked. On iPhone: <strong>Settings → Notifications → {profile?.display_name ? `${profile.display_name}'s Hub` : "Life Hub"}</strong>, turn on Allow Notifications.
        </p>
      )}
      {state === "off" && (
        <>
          <p className="mb-3 text-stone-600 dark:text-stone-400">Get item reminders and a morning summary on this device.</p>
          <button className="btn-primary w-full" disabled={busy} onClick={turnOn}>
            {busy ? "Turning on…" : "Turn on notifications"}
          </button>
        </>
      )}
      {state === "on" && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <button className="btn-outline flex-1" onClick={test}>
              Send a test
            </button>
            <button className="btn-ghost text-stone-500" disabled={busy} onClick={turnOff}>
              Turn off
            </button>
          </div>
          <NotificationPrefs />
          <p className="text-xs text-stone-400">Set a reminder on any list item: tap ⋯ next to it.</p>
        </div>
      )}
      {msg && <p className="mt-3 text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
    </section>
  );
}

function fmt(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")}${h >= 12 ? "p" : "a"}`;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`tnum min-h-10 rounded-full px-3 text-sm ${on ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
    >
      {children}
    </button>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-stone-100 pt-3 dark:border-stone-800">
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="mt-1.5 text-xs text-stone-400">{hint}</p>}
    </div>
  );
}

function NotificationPrefs() {
  const { profile, saveProfile } = useData();
  if (!profile) return null;
  const hm = (t: string | null) => t?.slice(0, 5) ?? null;
  const digest = hm(profile.digest_time);
  const qs = hm(profile.quiet_start);
  const qe = hm(profile.quiet_end);
  const cap = profile.daily_cap ?? 4;
  const remindersOn = profile.reminders_on !== false;

  return (
    <div className="space-y-3">
      <Row title="Item reminders" hint="The ones you set on list items.">
        <Chip on={remindersOn} onClick={() => saveProfile({ reminders_on: true })}>On</Chip>
        <Chip on={!remindersOn} onClick={() => saveProfile({ reminders_on: false })}>Off</Chip>
      </Row>
      {profile.home !== "lists" && (
        <Row title="Before timed tasks" hint="A heads-up before anything with a time or a deadline on your planner.">
          {[null, 5, 10, 15, 30].map((m) => (
            <Chip key={m ?? "off"} on={(profile.task_remind_min ?? null) === m} onClick={() => saveProfile({ task_remind_min: m })}>
              {m ? `${m} min` : "Off"}
            </Chip>
          ))}
        </Row>
      )}
      {profile.home !== "lists" && (
        <Row title="Before meetings" hint="A heads-up before a meeting starts. Counts toward your daily limit.">
          {[null, 5, 10, 15, 30].map((m) => (
            <Chip key={m ?? "off"} on={(profile.meeting_remind_min ?? null) === m} onClick={() => saveProfile({ meeting_remind_min: m })}>
              {m ? `${m} min` : "Off"}
            </Chip>
          ))}
          {profile.meeting_remind_min != null && (
            <span className="flex basis-full flex-wrap gap-2" role="group" aria-label="Which meetings">
              <Chip on={(profile.meeting_remind_scope ?? "work") === "work"} onClick={() => saveProfile({ meeting_remind_scope: "work" })}>
                Work meetings
              </Chip>
              <Chip on={profile.meeting_remind_scope === "all"} onClick={() => saveProfile({ meeting_remind_scope: "all" })}>
                All meetings
              </Chip>
            </span>
          )}
        </Row>
      )}
      <Row title="Morning summary" hint={profile.home === "lists" ? "What's on your lists, once each morning." : "Meetings, tasks and your Top 3, once each morning."}>
        {DIGEST_TIMES.map((t) => (
          <Chip key={t ?? "off"} on={digest === t} onClick={() => saveProfile({ digest_time: t })}>
            {t ? fmt(t) : "Off"}
          </Chip>
        ))}
      </Row>
      {profile.home !== "lists" && (
        <Row title="Shutdown nudge (weekdays)" hint="A reminder to wrap up the day. Skipped if you've already done Shutdown.">
          {[null, "16:30", "16:45", "17:00", "17:30"].map((t) => (
            <Chip key={t ?? "off"} on={hm(profile.shutdown_time ?? null) === t} onClick={() => saveProfile({ shutdown_time: t })}>
              {t ? fmt(t) : "Off"}
            </Chip>
          ))}
        </Row>
      )}
      <Row title="Weekly planning nudge" hint={profile.weekly_day === null ? "A once-a-week reminder to update your lists, e.g. Sunday morning." : undefined}>
        <Chip on={profile.weekly_day === null} onClick={() => saveProfile({ weekly_day: null })}>Off</Chip>
        {[6, 0, 1, 2, 3, 4, 5].map((d) => (
          <Chip key={d} on={profile.weekly_day === d} onClick={() => saveProfile({ weekly_day: d, weekly_time: profile.weekly_time ?? "10:00" })}>
            {WEEK_DAYS[d]}
          </Chip>
        ))}
      </Row>
      {profile.weekly_day !== null && (
        <div className="-mt-1 flex flex-wrap gap-2">
          {WEEKLY_TIMES.map((t) => (
            <Chip key={t} on={(hm(profile.weekly_time) ?? "10:00") === t} onClick={() => saveProfile({ weekly_time: t })}>
              {fmt(t)}
            </Chip>
          ))}
        </div>
      )}
      <Row title="Quiet hours" hint={qs ? "Nothing buzzes then. Reminders that come due wait until quiet hours end." : "No quiet hours."}>
        {QUIET.map((q) => (
          <Chip key={q.label} on={qs === q.start && qe === q.end} onClick={() => saveProfile({ quiet_start: q.start, quiet_end: q.end })}>
            {q.label}
          </Chip>
        ))}
      </Row>
      <Row title="Daily limit" hint={`At most ${cap} notification${cap === 1 ? "" : "s"} a day. Extra reminders are skipped.`}>
        {[1, 2, 3, 4].map((n) => (
          <Chip key={n} on={cap === n} onClick={() => saveProfile({ daily_cap: n })}>
            {n}
          </Chip>
        ))}
      </Row>
    </div>
  );
}
