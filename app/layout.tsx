import type { Metadata, Viewport } from "next";
import Ambient from "@/components/Ambient";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Secret Santa: Words Edition",
    template: "%s · Secret Santa: Words Edition",
  },
  description: "A little kindness, secretly delivered. Exchange handwritten-feeling letters anonymously with your favourite people.",
  applicationName: "Secret Santa: Words Edition",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fdfaf5",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <Ambient />
        <SiteHeader />
        <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-6 sm:px-6 sm:pt-10">{children}</main>
        <footer className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-8 text-center text-xs text-mist-500 sm:px-6">
          Secret Santa: Words Edition — a little kindness, secretly delivered.
        </footer>
      </body>
    </html>
  );
}
