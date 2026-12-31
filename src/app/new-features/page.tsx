import type { Metadata } from "next";
import Link from "next/link";
import { NewFeaturesView } from "@/components/NewFeaturesView";
import { NEW_FEATURE_SETS } from "@/content/new-features";
import { getSessionFromCookies, isUserSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "New features — Reseller Assistant",
  description:
    "A short introduction to the latest Reseller Assistant changes for sellers.",
};

export const revalidate = 300;

export default async function NewFeaturesPage() {
  const signedIn = await getSessionFromCookies()
    .then((session) => isUserSession(session))
    .catch(() => false);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10">
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
            Reseller Assistant
          </p>
          <h1 className="mt-1 text-pretty font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
            New features
          </h1>
          <p className="mt-2 text-lg text-[var(--muted)]">
            A short look at what just changed.
          </p>
        </div>
        {signedIn ? (
          <Link
            href="/app"
            className="shrink-0 text-base font-semibold text-[var(--accent)] hover:underline"
          >
            ← All listings
          </Link>
        ) : (
          <Link
            href="/unlock"
            className="shrink-0 text-base font-semibold text-[var(--accent)] hover:underline"
          >
            Sign in
          </Link>
        )}
      </header>

      {NEW_FEATURE_SETS.length > 0 ? (
        <NewFeaturesView sets={NEW_FEATURE_SETS} />
      ) : (
        <p className="text-base text-[var(--muted)]">
          {signedIn
            ? "No new features yet. Use ← All listings."
            : "No new features yet. Use Sign in."}
        </p>
      )}

      <p className="flex flex-wrap gap-x-4 gap-y-2 text-base text-[var(--muted)]">
        <Link
          href="/quick-start"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Quick Start
        </Link>
        <Link
          href="/whats-new"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          What’s new
        </Link>
        <Link
          href="/privacy"
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          Privacy
        </Link>
      </p>
    </main>
  );
}
