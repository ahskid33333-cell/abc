import Link from "next/link";
import { ArrowRight, Feather, Lock, Mail, Moon, Sparkles, Users } from "lucide-react";
import { EnvelopeIllustration } from "@/components/LetterPaper";

export default function LandingPage() {
  return (
    <div className="fade-up">
      <section className="grid items-center gap-8 py-4 sm:py-10 md:grid-cols-[1.05fr_0.95fr] md:gap-10">
        <div>
          <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-lavender-100 px-3 py-1 text-xs font-medium text-plum-600">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            A little kindness, secretly delivered.
          </p>
          <h1 className="font-display text-4xl leading-[1.1] text-plum-700 sm:text-5xl">
            Secret Santa,
            <br />
            <span className="text-lavender-600">in words.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-mist-600">
            Instead of wrapping presents, your group exchanges hand-written-feeling letters. Everyone is secretly given one
            person to write for. On the day you choose, each letter arrives — anonymous, personal, and just for them.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/organiser" className="btn-primary">
              Host an event
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/login" className="btn-secondary">
              Sign in to my letters
            </Link>
          </div>
          <p className="mt-4 text-xs text-mist-500">
            Invited to an event? Open the personal invitation link your organiser sent you.
          </p>
        </div>
        <div className="order-first md:order-none">
          <EnvelopeIllustration className="mx-auto w-full max-w-sm drop-shadow-sm" />
        </div>
      </section>

      <section className="mt-12 grid gap-4 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: <Users className="h-5 w-5" aria-hidden="true" />,
            title: "Gather your people",
            body: "Create a private event, share one personal invitation link per friend, and watch the list fill up.",
          },
          {
            icon: <Feather className="h-5 w-5" aria-hidden="true" />,
            title: "Draw names fairly",
            body: "Names are drawn on the server with secure randomness. Nobody gets themselves, and every name is drawn once.",
          },
          {
            icon: <Lock className="h-5 w-5" aria-hidden="true" />,
            title: "Write in secret",
            body: "Draft, refine and submit your letter before the deadline. Only the recipient ever reads it.",
          },
          {
            icon: <Mail className="h-5 w-5" aria-hidden="true" />,
            title: "Delivered on the day",
            body: "Letters arrive in each person's private dashboard on your chosen date, styled like opening an envelope.",
          },
        ].map((f) => (
          <div key={f.title} className="card p-5">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
              {f.icon}
            </span>
            <h2 className="font-display text-lg text-plum-700">{f.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-mist-600">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="card mt-10 overflow-hidden p-6 sm:mt-14 sm:p-8">
        <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
          <div>
            <h2 className="font-display text-2xl text-plum-700">How it works</h2>
            <ol className="mt-4 space-y-4">
              {[
                { n: "1", t: "The organiser sets the dates", d: "Registration, writing deadline and delivery day — in your group's timezone." },
                { n: "2", t: "Friends register with their invitation", d: "Each invitation is a private link. Duplicate registrations are rejected." },
                { n: "3", t: "Names are drawn and locked", d: "Once registration closes, the organiser draws names. The mapping stays private on the server." },
                { n: "4", t: "Everyone writes their letter", d: "A calm writing space with drafts and preview. Letters lock at the deadline." },
                { n: "5", t: "Delivery day", d: "Recipients open their letter in private. Sender identities are never shown unless the organiser enables the optional reveal after the event." },
              ].map((s) => (
                <li key={s.n} className="flex gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lavender-100 font-display text-base text-plum-700">
                    {s.n}
                  </span>
                  <div>
                    <h3 className="font-medium text-plum-700">{s.t}</h3>
                    <p className="mt-0.5 text-sm leading-relaxed text-mist-600">{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex flex-col justify-between gap-6 rounded-xl2 bg-lavender-50 p-6">
            <div>
              <Moon className="mb-3 h-5 w-5 text-lavender-600" aria-hidden="true" />
              <h3 className="font-display text-xl text-plum-700">Private by design</h3>
              <p className="mt-2 text-sm leading-relaxed text-mist-600">
                Recipients never see who wrote their letter — not in the letter, not in the page, not in metadata. Organisers
                see progress like &ldquo;submitted&rdquo; or &ldquo;not started&rdquo; without ever reading letters or seeing who writes to whom.
              </p>
            </div>
            <div className="rounded-2xl border border-lavender-200 bg-warmwhite p-4 text-sm leading-relaxed text-mist-600">
              <p className="font-medium text-plum-700">One small honesty</p>
              <p className="mt-1">
                Anonymity protects you from other participants and from the organiser&rsquo;s normal screens. It is not a guarantee
                against someone with full administrative access to the server itself. See the README for the full threat model.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-10 flex flex-col items-center gap-4 rounded-xl2 border border-lavender-200 bg-lavender-50/70 px-6 py-10 text-center sm:mt-14">
        <h2 className="font-display text-2xl text-plum-700 sm:text-3xl">Ready to write something kind?</h2>
        <p className="max-w-lg text-sm leading-relaxed text-mist-600">
          It takes a couple of minutes to set up an event for your friends, family or team.
        </p>
        <Link href="/organiser" className="btn-primary">
          Create your first event
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
