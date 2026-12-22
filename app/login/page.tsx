"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Gift } from "lucide-react";
import { api, errorMessage, useMe, type SessionUser } from "@/lib/client";
import { ErrorBanner, Field, Spinner } from "@/components/ui";

function safeNext(raw: string | null): string {
  if (!raw) return "";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "";
  // Never allow protocol-relative or backslash tricks.
  if (raw.includes("\\")) return "";
  return raw;
}

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { user, loading, reload } = useMe();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace(next || "/dashboard");
    }
  }, [loading, user, next, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === "signup") {
        await api<{ user: SessionUser }>("/api/auth/signup", {
          method: "POST",
          body: { name: name.trim(), email: email.trim(), password },
        });
      } else {
        await api<{ user: SessionUser }>("/api/auth/login", {
          method: "POST",
          body: { email: email.trim(), password },
        });
      }
      await reload();
      router.replace(next || "/dashboard");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (loading || user) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-mist-500" role="status">
        <Spinner className="h-6 w-6 text-lavender-500" />
        <p className="text-sm">{user ? "Taking you to your letters…" : "Checking your session…"}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md fade-up">
      <div className="mb-6 text-center">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
          <Gift className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="font-display text-3xl text-plum-700">Welcome back</h1>
        <p className="mt-2 text-sm leading-relaxed text-mist-600">
          Sign in with the email you registered with to read and write your letters.
        </p>
      </div>

      <div className="card p-5 sm:p-7">
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-lavender-50 p-1" role="tablist" aria-label="Sign in or create account">
          {(["login", "signup"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={
                mode === m
                  ? "rounded-full bg-warmwhite px-4 py-2 text-sm font-semibold text-plum-700 shadow-sm"
                  : "rounded-full px-4 py-2 text-sm text-mist-500 transition hover:text-plum-700"
              }
            >
              {m === "login" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-4" noValidate>
          {mode === "signup" && (
            <Field label="Your name" htmlFor="name">
              <input
                id="name"
                className="input"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Maya"
                required
                maxLength={120}
              />
            </Field>
          )}
          <Field label="Email address" htmlFor="email">
            <input
              id="email"
              type="email"
              className="input"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              maxLength={254}
            />
          </Field>
          <Field
            label="Password"
            htmlFor="password"
            hint={mode === "signup" ? "At least 8 characters." : undefined}
          >
            <input
              id="password"
              type="password"
              className="input"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={mode === "signup" ? 8 : 1}
              maxLength={200}
            />
          </Field>

          <ErrorBanner message={error} />

          <button type="submit" className="btn-primary w-full" disabled={busy}>
            {busy && <Spinner />}
            {mode === "signup" ? "Create my account" : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs leading-relaxed text-mist-500">
          Joining a friend&rsquo;s event? Use the invitation link they sent you instead —{" "}
          <Link href="/" className="link">
            what&rsquo;s this?
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner className="h-6 w-6 text-lavender-500" />
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
