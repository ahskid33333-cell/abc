"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Gift, LogOut, PartyPopper } from "lucide-react";
import { api, useMe } from "@/lib/client";
import { cn } from "@/lib/ui";
import { Spinner } from "./ui";

export default function SiteHeader() {
  const { user, loading, reload } = useMe();
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logout() {
    setBusy(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      // Session may already be gone — still send the person home.
    }
    await reload();
    setBusy(false);
    router.push("/");
    router.refresh();
  }

  async function openOrganiser() {
    router.push("/organiser");
  }

  const navLink = (href: string, label: string) => {
    const active = href === "/dashboard" ? pathname.startsWith("/dashboard") : pathname.startsWith(href);
    return (
      <Link
        href={href}
        className={cn(
          "rounded-full px-3 py-2 text-sm transition",
          active ? "bg-lavender-100 font-semibold text-plum-700" : "text-mist-600 hover:bg-lavender-50 hover:text-plum-700"
        )}
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="relative z-20 border-b border-lavender-100/70 bg-cream/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2 text-plum-700" aria-label="Secret Santa: Words Edition home">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lavender-100 text-lavender-600">
            <Gift className="h-4.5 w-4.5 h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] leading-tight sm:text-base">Secret Santa</span>
            <span className="block text-[10px] uppercase tracking-[0.2em] text-lavender-600">Words Edition</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Main navigation">
          {loading ? (
            <Spinner className="text-lavender-500" />
          ) : user ? (
            <>
              {navLink("/dashboard", "My letters")}
              {navLink("/organiser", "Organiser")}
              <button
                type="button"
                onClick={logout}
                disabled={busy}
                className="btn-ghost btn-sm"
                title={`Signed in as ${user.email}`}
              >
                {busy ? <Spinner /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className={cn("btn-ghost btn-sm", pathname === "/login" && "bg-lavender-100 text-plum-700")}>
                Sign in
              </Link>
              <Link href="/organiser" className="btn-primary btn-sm" onClick={() => void openOrganiser()}>
                <PartyPopper className="h-3.5 w-3.5" aria-hidden="true" />
                Host an event
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
