import type { Metadata } from "next";
import Link from "next/link";
import { PrintQuickStartButton } from "@/components/PrintQuickStartButton";
import {
  QuickStartFooterLinks,
  QuickStartView,
} from "@/components/QuickStartView";
import {
  QUICK_START_INTRO,
  QUICK_START_STEPS,
  QUICK_START_UPDATED,
} from "@/content/quick-start";
import { getSessionFromCookies, isUserSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Quick Start — Reseller Assistant",
  description:
    "How to sign in, create a listing, take photos, post with the Chrome helper, and confirm Posted.",
};

export const revalidate = 300;

function formatUpdated(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default async function QuickStartPage() {
  const signedIn = await getSessionFromCookies()
    .then((session) => isUserSession(session))
    .catch(() => false);

  return (
    <main className="quick-start-page mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
            Reseller Assistant
          </p>
          <h1 className="mt-1 text-pretty font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
            Quick Start
          </h1>
          <p className="mt-2 text-lg text-[var(--muted)]">{QUICK_START_INTRO}</p>
          <p className="mt-2 text-base text-[var(--muted)]">
            Updated {formatUpdated(QUICK_START_UPDATED)}. Latest changes:{" "}
            <Link
              href="/new-features"
              className="font-semibold text-[var(--accent)] hover:underline"
            >
              New features
            </Link>
            .
          </p>
        </div>
        {signedIn ? (
          <Link
            href="/app"
            className="no-print order-first shrink-0 self-start text-base font-semibold text-[var(--accent)] hover:underline sm:order-none"
          >
            ← All listings
          </Link>
        ) : (
          <Link
            href="/unlock"
            className="no-print order-first shrink-0 self-start text-base font-semibold text-[var(--accent)] hover:underline sm:order-none"
          >
            Sign in
          </Link>
        )}
      </header>

      <div className="no-print">
        <PrintQuickStartButton />
      </div>

      <QuickStartView steps={QUICK_START_STEPS} />

      <QuickStartFooterLinks />
    </main>
  );
}
