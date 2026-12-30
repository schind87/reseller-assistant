import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/api-auth";
import { PLATFORM_LABELS } from "@/lib/platforms";
import type { Platform } from "@/lib/types";
import { StartNewListingForm } from "./start-new-listing-form";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

type PageProps = {
  searchParams: Promise<{ platform?: string | string[] }>;
};

function parsePlatform(raw: string | string[] | undefined): Platform {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "poshmark" ? "poshmark" : "mercari";
}

export default async function NewListingPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const platform = parsePlatform(params.platform);
  const user = await getAuthUser();
  if (!user) {
    redirect(
      `/unlock?next=${encodeURIComponent(`/app/listings/new?platform=${platform}`)}`
    );
  }

  const label = PLATFORM_LABELS[platform];

  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-6 px-4 py-12">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
          New listing
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
          Starting your {label} listing
        </h1>
        <p className="mt-2 text-lg text-[var(--muted)]">
          You will land on the listing draft next.
        </p>
      </div>
      <StartNewListingForm platform={platform} />
    </main>
  );
}
