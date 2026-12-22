"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarHeart, Settings2, Sparkles, Users } from "lucide-react";
import { cn } from "@/lib/ui";

export default function OrganiserTabs({ eventId }: { eventId: string }) {
  const pathname = usePathname();
  const base = `/organiser/${eventId}`;
  const tabs = [
    { href: base, label: "Overview", icon: CalendarHeart, exact: true },
    { href: `${base}/participants`, label: "People", icon: Users },
    { href: `${base}/settings`, label: "Settings", icon: Settings2 },
    { href: `${base}/complete`, label: "Finish", icon: Sparkles },
  ];
  return (
    <nav
      aria-label="Event sections"
      className="mb-6 flex gap-1 overflow-x-auto rounded-2xl border border-lavender-100 bg-white/70 p-1.5 backdrop-blur [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + "/");
        const Icon = t.icon;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-medium transition",
              active ? "bg-lavender-100 text-plum-900 shadow-sm" : "text-mist-600 hover:bg-lavender-50 hover:text-plum-800"
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
