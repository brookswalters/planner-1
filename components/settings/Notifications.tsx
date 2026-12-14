"use client";
import { useEffect, useState } from "react";
import { useData } from "@/components/DataProvider";

type State = "loading" | "unsupported" | "needs-install" | "denied" | "off" | "on";

const DIGEST_TIMES = [null, "07:00", "07:30", "08:00", "08:30", "09:00"] as const;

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
  const { profile, saveProfile } = useData();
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

  const digest = profile?.digest_time?.slice(0, 5) ?? null;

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
          <div>
            <div className="mb-2 text-sm text-stone-500">Morning summary</div>
            <div className="flex flex-wrap gap-2">
              {DIGEST_TIMES.map((t) => (
                <button
                  key={t ?? "off"}
                  onClick={() => saveProfile({ digest_time: t })}
                  className={`tnum min-h-10 rounded-full px-3 text-sm ${digest === t ? "bg-stone-900 text-white dark:bg-white dark:text-stone-900" : "bg-stone-100 dark:bg-stone-800"}`}
                >
                  {t ? fmt(t) : "Off"}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-stone-400">Set reminders on any list item (tap ⋯). At most 4 notifications a day.</p>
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
