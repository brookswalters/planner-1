"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";

// Email + password, or a 6-digit email code. Codes (not magic links) work inside
// the installed iOS app, where a link would open Safari instead.
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"password" | "code">("password");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const router = useRouter();
  const done = () => {
    router.replace("/");
    router.refresh();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const auth = supabaseBrowser().auth;
    try {
      if (mode === "password") {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
        done();
      } else if (!codeSent) {
        const { error } = await auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
        if (error) throw error;
        setCodeSent(true);
        setMsg("Check your email for a 6-digit code.");
      } else {
        const { error } = await auth.verifyOtp({ email, token: code.trim(), type: "email" });
        if (error) throw error;
        done();
      }
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Life Hub</h1>
          <p className="text-stone-500">Sign in to plan your day.</p>
        </div>
        <input
          className="input"
          type="email"
          autoComplete="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {mode === "password" ? (
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        ) : (
          codeSent && (
            <input
              className="input tnum tracking-widest"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          )
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? "…" : mode === "password" ? "Sign in" : codeSent ? "Verify code" : "Email me a code"}
        </button>
        {msg && <p className="text-sm text-stone-600 dark:text-stone-400">{msg}</p>}
        <button
          type="button"
          className="btn-ghost w-full text-sm"
          onClick={() => {
            setMode(mode === "password" ? "code" : "password");
            setCodeSent(false);
            setMsg(null);
          }}
        >
          {mode === "password" ? "Use an email code instead" : "Use a password instead"}
        </button>
      </form>
    </main>
  );
}
