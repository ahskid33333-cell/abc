"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, CheckCircle2, Clock, Mail, Sparkles, Users } from "lucide-react";
import { api, apiSafe, errorCode, errorMessage, type SessionUser } from "@/lib/client";
import { Badge, Card, ErrorBanner, Field, Notice, Spinner } from "@/components/ui";
import { maskEmail, when } from "@/lib/ui";
import { EnvelopeIllustration } from "@/components/LetterPaper";
import type { InvitationDTO } from "@/lib/types";

interface InvitationInfo {
  valid: boolean;
  state: "ACTIVE" | "EXPIRED" | "REVOKED" | "INVALID";
  reason: string | null;
  invited_email: string | null;
  registration_open: boolean;
  event: {
    id: string;
    name: string;
    description: string;
    welcome_message: string;
    timezone: string;
    registration_open_at: string;
    registration_close_at: string;
    submission_deadline: string;
    delivery_at: string;
    organiser_name: string;
  } | null;
}

const REASON_COPY: Record<string, string> = {
  INVITE_INVALID: "This invitation link isn't valid. Ask your organiser to send you a fresh link.",
  INVITE_EXPIRED: "This invitation link has expired. Ask your organiser for a new one.",
  INVITE_REVOKED: "This invitation link is no longer active. Ask your organiser for a new one.",
  EVENT_CANCELLED: "The organiser cancelled this event.",
  REGISTRATION_CLOSED: "Registration for this event is closed.",
  REGISTRATION_NOT_OPEN: "Registration for this event hasn't opened yet. Check back soon.",
};

export default function JoinPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === "string" ? params.token : "";
  const router = useRouter();

  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ event_name: string; event_id: string } | null>(null);

  const reservedEmail = info?.invited_email || null;
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await apiSafe<InvitationInfo>(`/api/invitations/${encodeURIComponent(token)}`);
      if (!alive) return;
      if (res.ok && res.data) {
        setInfo(res.data);
        if (res.data.invited_email) setEmail(res.data.invited_email);
        if (!res.data.valid && res.data.reason) setloadErrorFallback(res.data.reason);
      } else {
        setLoadError(res.error?.message || "We couldn't check this invitation.");
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
    function setloadErrorFallback(_reason: string) {
      /* handled by rendering info.valid + reason */
    }
  }, [token]);

  const invalidReason = useMemo(() => {
    if (!info) return null;
    if (info.valid) return null;
    return info.reason ? REASON_COPY[info.reason] || "This invitation can't be used right now." : "This invitation can't be used right now.";
  }, [info]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setErrorKind(null);
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        email: email.trim(),
        password,
        mode: needsLogin ? "login" : "register",
      };
      const res = await api<{ user: SessionUser; event_id: string; event_name: string }>(
        `/api/invitations/${encodeURIComponent(token)}/join`,
        { method: "POST", body }
      );
      setDone({ event_id: res.event_id, event_name: res.event_name });
    } catch (err) {
      const code = errorCode(err);
      const msg = errorMessage(err);
      setError(msg);
      setErrorKind(code);
      if (code === "EMAIL_TAKEN" || code === "INVALID_CREDENTIALS") setNeedsLogin(true);
      if (code === "INVITE_INVALID" || code === "INVITE_EXPIRED" || code === "INVITE_REVOKED" || code === "REGISTRATION_CLOSED" || code === "INVITE_EVENT_CLOSED" || code === "INVITE_EVENT_NOT_OPEN" || code === "EVENT_CANCELLED") {
        setError(msg);
      }
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-20 text-mist-500" role="status">
        <Spinner className="h-6 w-6 text-lavender-500" />
        <p className="text-sm">Opening your invitation…</p>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mx-auto max-w-lg fade-up">
        <Card className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl text-plum-700">You&rsquo;re in!</h1>
          <p className="mt-2 text-sm leading-relaxed text-mist-600">
            You&rsquo;ve registered for <span className="font-semibold text-plum-700">{done.event_name}</span>. When the organiser draws
            names you&rsquo;ll see who you&rsquo;re writing for in your dashboard. We&rsquo;ll keep the deadlines in one place for you.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={`/dashboard/${done.event_id}`} className="btn-primary">
              Go to my event
            </Link>
            <Link href="/dashboard" className="btn-secondary">
              All my events
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  if (loadError && !info) {
    return (
      <div className="mx-auto max-w-lg fade-up">
        <Card className="text-center">
          <h1 className="font-display text-2xl text-plum-700">Invitation unavailable</h1>
          <div className="mt-4">
            <ErrorBanner message={loadError} />
          </div>
          <Link href="/" className="btn-secondary mt-6">
            Back to the start
          </Link>
        </Card>
      </div>
    );
  }

  if (!info || !info.event) {
    return (
      <div className="mx-auto max-w-lg fade-up">
        <Card className="text-center">
          <h1 className="font-display text-2xl text-plum-700">Invitation unavailable</h1>
          <p className="mt-2 text-sm text-mist-600">{REASON_COPY.INVITE_INVALID}</p>
          <Link href="/" className="btn-secondary mt-6">
            Back to the start
          </Link>
        </Card>
      </div>
    );
  }

  const ev = info.event;

  return (
    <div className="mx-auto grid max-w-4xl gap-6 fade-up md:grid-cols-[1.05fr_0.95fr]">
      <div>
        <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-lavender-100 px-3 py-1 text-xs font-medium text-plum-600">
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          You&rsquo;ve been invited
        </p>
        <h1 className="font-display text-3xl leading-tight text-plum-700 sm:text-4xl">{ev.name}</h1>
        {ev.description && <p className="mt-3 text-sm leading-relaxed text-mist-600">{ev.description}</p>}

        <div className="mt-5 space-y-3">
          <div className="card flex items-start gap-3 p-4">
            <Users className="mt-0.5 h-4 w-4 text-lavender-600" aria-hidden="true" />
            <div className="text-sm">
              <p className="text-mist-500">Organised by</p>
              <p className="font-medium text-plum-700">{ev.organiser_name}</p>
            </div>
          </div>
          <div className="card flex items-start gap-3 p-4">
            <CalendarDays className="mt-0.5 h-4 w-4 text-lavender-600" aria-hidden="true" />
            <div className="space-y-2 text-sm">
              <div>
                <p className="text-mist-500">Registration closes</p>
                <p className="font-medium text-plum-700">{when(ev.registration_close_at, ev.timezone)}</p>
              </div>
              <div>
                <p className="text-mist-500">Letters are written by</p>
                <p className="font-medium text-plum-700">{when(ev.submission_deadline, ev.timezone)}</p>
              </div>
              <div>
                <p className="text-mist-500">Letters arrive on</p>
                <p className="font-medium text-plum-700">{when(ev.delivery_at, ev.timezone)}</p>
              </div>
              <p className="flex items-center gap-1.5 pt-1 text-xs text-mist-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                Times shown in {ev.timezone}
              </p>
            </div>
          </div>
          {ev.welcome_message && (
            <div className="rounded-xl2 border border-lavender-200 bg-lavender-50 p-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-lavender-600">A note from your organiser</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-plum-700">{ev.welcome_message}</p>
            </div>
          )}
          <EnvelopeIllustration className="hidden w-56 sm:block" />
        </div>
      </div>

      <Card>
        {!info.valid ? (
          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="font-display text-xl text-plum-700">This link can&rsquo;t be used</h2>
              <Badge tone={info.state === "EXPIRED" || info.state === "REVOKED" ? "amber" : "rose"}>{info.state}</Badge>
            </div>
            <Notice tone="amber" title="What to do next">
              {invalidReason}
            </Notice>
            <p className="mt-5 text-sm leading-relaxed text-mist-600">
              Already registered? You can{" "}
              <Link href="/login" className="link">
                sign in
              </Link>{" "}
              to see the events you&rsquo;ve joined.
            </p>
          </div>
        ) : (
          <>
            <h2 className="font-display text-xl text-plum-700">{needsLogin ? "Sign in to join" : "Join this event"}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-mist-600">
              {needsLogin
                ? "Looks like you already have an account with this email. Enter your password to join the event."
                : "Register with your name and email so the organiser can include you in the draw."}
            </p>
            {reservedEmail && (
              <p className="mt-3 rounded-2xl bg-lavender-50 px-4 py-3 text-xs leading-relaxed text-plum-600">
                <Sparkles className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                This invitation is reserved for <span className="font-semibold">{maskEmail(reservedEmail)}</span>. Please register with
                that address.
              </p>
            )}

            <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
              {!needsLogin && (
                <Field label="Your name" htmlFor="join-name">
                  <input
                    id="join-name"
                    className="input"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="The name friends know you by"
                    required
                    maxLength={120}
                  />
                </Field>
              )}
              <Field label="Email address" htmlFor="join-email">
                <input
                  id="join-email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={Boolean(reservedEmail) && !needsLogin}
                  required
                  maxLength={254}
                />
              </Field>
              <Field
                label="Password"
                htmlFor="join-password"
                hint={needsLogin ? "Your existing password." : "Choose something with at least 8 characters. You'll use it to sign in and read your letter."}
              >
                <input
                  id="join-password"
                  type="password"
                  className="input"
                  autoComplete={needsLogin ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={needsLogin ? 1 : 8}
                  maxLength={200}
                />
              </Field>

              <ErrorBanner message={error} />

              <button type="submit" className="btn-primary w-full" disabled={busy}>
                {busy && <Spinner />}
                {needsLogin ? "Sign in & join" : "Join the event"}
              </button>
              {needsLogin && (
                <button
                  type="button"
                  onClick={() => {
                    setNeedsLogin(false);
                    setError(null);
                    setErrorKind(null);
                  }}
                  className="btn-ghost w-full text-xs"
                >
                  I&rsquo;m new here — use a different email
                </button>
              )}
              {errorKind === "INVALID_CREDENTIALS" && (
                <p className="text-center text-xs text-mist-500">
                  Forgot your password? Ask your organiser — accounts can&rsquo;t be recovered by email yet.
                </p>
              )}
            </form>
            <p className="mt-5 text-center text-xs leading-relaxed text-mist-500">
              Already registered for this event?{" "}
              <Link href="/login" className="link">
                Sign in
              </Link>{" "}
              to open your dashboard.
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
