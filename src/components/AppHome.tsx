"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BigButton } from "@/components/BigButton";
import { ExtensionInstallCard } from "@/components/ExtensionInstallCard";
import { MarketplaceAccountsCard } from "@/components/MarketplaceAccountsCard";
import { PinSetupCard } from "@/components/PinSetupCard";
import { SellerOnboarding } from "@/components/SellerOnboarding";
import {
  listingJobStep,
  listingListSubtitle,
  listingPostedHomeSubtitle,
  listingShowsNoClosetMatch,
} from "@/lib/listing-job";
import {
  checkedPlatformsFromAccounts,
  matchListingsToClosetItems,
} from "@/lib/listing-closet-match";
import { PLATFORM_LABELS, PLATFORM_PHOTO_ASPECT } from "@/lib/platforms";
import {
  type ListingPreferences,
} from "@/lib/seller-preferences";
import {
  closetStatusLabel,
  type MarketplaceAccount,
  type MarketplaceClosetItem,
} from "@/lib/marketplace-profiles";
import type { Listing, Platform } from "@/lib/types";
import type { ListingWithThumb } from "@/lib/supabase/queries";

function preferredSellingWebsite(
  preferences: ListingPreferences | null
): Platform {
  return preferences?.sellingWebsite ?? "mercari";
}

function HomeListingRow({
  listing,
  subtitle,
  deleting,
  onDelete,
}: {
  listing: ListingWithThumb;
  subtitle: string | null;
  deleting: boolean;
  onDelete: (id: string, label: string) => void;
}) {
  const label =
    listing.title || `${PLATFORM_LABELS[listing.platform]} draft`;
  const aspect = PLATFORM_PHOTO_ASPECT[listing.platform];
  return (
    <li className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
      <div className="flex items-stretch gap-2">
        <Link
          href={`/app/listings/${listing.id}`}
          className="flex min-w-0 flex-1 items-stretch gap-3 transition-colors hover:bg-[var(--surface-muted)]"
        >
          <div
            className="h-[4.75rem] shrink-0 self-center overflow-hidden bg-[var(--surface-muted)] sm:ml-3 sm:rounded-xl"
            style={{
              aspectRatio: `${aspect.width} / ${aspect.height}`,
            }}
          >
            {listing.thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={listing.thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                No photo
              </div>
            )}
          </div>
          <span className="min-w-0 flex-1 py-4 pr-2 pl-3 sm:pl-0 sm:pr-4">
            <p className="text-lg font-semibold text-[var(--foreground)]">
              {label}
            </p>
            {subtitle ? (
              <p className="mt-1 text-base text-[var(--muted)]">{subtitle}</p>
            ) : null}
          </span>
        </Link>
        <button
          type="button"
          disabled={deleting}
          aria-label={`Delete ${label}`}
          onClick={() => onDelete(listing.id, label)}
          className="touch-target flex shrink-0 items-center self-stretch px-4 text-base font-semibold text-[var(--danger)] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {deleting ? "…" : "Delete"}
        </button>
      </div>
    </li>
  );
}

type AppHomeProps = {
  initialListings: ListingWithThumb[];
  preferencesCompleted: boolean;
  initialPreferences: ListingPreferences | null;
  userEmail?: string | null;
  initialMarketplaceAccounts?: MarketplaceAccount[];
  initialMarketplaceListings?: MarketplaceClosetItem[];
};

export function AppHome({
  initialListings,
  preferencesCompleted,
  initialPreferences,
  userEmail = null,
  initialMarketplaceAccounts = [],
  initialMarketplaceListings = [],
}: AppHomeProps) {
  const router = useRouter();
  const [createdListings, setCreatedListings] = useState<ListingWithThumb[]>(
    []
  );
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const listings = [
    ...createdListings.filter(
      (row) =>
        !deletedIds.includes(row.id) &&
        !initialListings.some((listing) => listing.id === row.id)
    ),
    ...initialListings.filter((listing) => !deletedIds.includes(listing.id)),
  ];
  const closetMatches = matchListingsToClosetItems(
    listings,
    initialMarketplaceListings
  );
  const checkedPlatforms = checkedPlatformsFromAccounts(
    initialMarketplaceAccounts
  );
  const listingJob = (listing: ListingWithThumb) =>
    listingJobStep({
      status: listing.status,
      title: listing.title,
      hasListingPhoto: listing.hasListingPhoto,
      closetMatch: closetMatches.has(listing.id),
      closetChecked: checkedPlatforms.has(listing.platform),
    });
  const inProgressListings = listings.filter(
    (listing) => listingJob(listing) !== "posted"
  );
  const postedListings = listings.filter(
    (listing) => listingJob(listing) === "posted"
  );
  const [prefsDone, setPrefsDone] = useState(preferencesCompleted);
  const [preferences, setPreferences] = useState(initialPreferences);
  const [editingPrefs, setEditingPrefs] = useState(!preferencesCompleted);
  const [showProfile, setShowProfile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function refreshList() {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }
    document.addEventListener("visibilitychange", refreshList);
    window.addEventListener("pageshow", refreshList);
    return () => {
      document.removeEventListener("visibilitychange", refreshList);
      window.removeEventListener("pageshow", refreshList);
    };
  }, [router]);

  async function startListing(platform: Platform) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not create listing");
      const created = json.listing as Listing;
      setCreatedListings((prev) => [
        { ...created, thumbUrl: null, hasListingPhoto: false },
        ...prev,
      ]);
      router.push(`/app/listings/${json.listing.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create listing");
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.replace("/unlock");
  }

  async function deleteListing(listingId: string, label: string) {
    const confirmed = window.confirm(
      `Delete “${label}”? Photos for this listing will be removed too.`
    );
    if (!confirmed) return;

    setDeletingId(listingId);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Could not delete listing"
        );
      }
      setDeletedIds((prev) =>
        prev.includes(listingId) ? prev : [...prev, listingId]
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete listing");
    } finally {
      setDeletingId(null);
    }
  }

  function enabledStores(): Platform[] {
    if (preferences?.sellingWebsites?.length) {
      return preferences.sellingWebsites;
    }
    return ["mercari", "poshmark"];
  }

  function createNewListing() {
    const stores = enabledStores();
    if (stores.length === 1) {
      void startListing(stores[0]);
      return;
    }
    setChoosing(true);
  }

  if (editingPrefs || !prefsDone) {
    return (
      <SellerOnboarding
        initial={preferences}
        editing={prefsDone}
        onSaved={(prefs) => {
          setPreferences(prefs);
          setPrefsDone(true);
          setEditingPrefs(false);
          setShowProfile(false);
        }}
        onCancel={
          prefsDone
            ? () => {
                setEditingPrefs(false);
                setShowProfile(true);
              }
            : undefined
        }
      />
    );
  }

  if (showProfile) {
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
              Account
            </p>
            <h1 className="mt-1 font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
              Profile
            </h1>
            {userEmail ? (
              <p className="mt-2 text-lg text-[var(--muted)]">{userEmail}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setShowProfile(false)}
            className="text-base font-semibold text-[var(--accent)]"
          >
            ← Back
          </button>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="font-[family-name:var(--font-brand)] text-2xl">
            Seller preferences
          </h2>
          <SellerOnboarding
            compact
            editing
            initial={preferences}
            onSaved={(prefs) => {
              setPreferences(prefs);
              setPrefsDone(true);
            }}
          />
        </section>

        <MarketplaceAccountsCard
          initialAccounts={initialMarketplaceAccounts}
          initialListings={initialMarketplaceListings}
        />

        <PinSetupCard userEmail={userEmail} />

        <ExtensionInstallCard />

        <p className="flex flex-wrap gap-x-4 gap-y-2">
          <Link
            href="/quick-start"
            className="text-base font-semibold text-[var(--accent)] hover:underline"
          >
            Quick Start
          </Link>
          <Link
            href="/new-features"
            className="text-base font-semibold text-[var(--accent)] hover:underline"
          >
            New features
          </Link>
          <Link
            href="/whats-new"
            className="text-base font-semibold text-[var(--accent)] hover:underline"
          >
            What’s new
          </Link>
        </p>

        <BigButton variant="ghost" onClick={() => void logout()}>
          Sign out
        </BigButton>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
            Reseller Assistant
          </h1>
          <p className="mt-2 text-lg text-[var(--muted)]">
            Clothing listings for Mercari and Poshmark — one piece at a time.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowProfile(true)}
          className="shrink-0 rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-base font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)]"
        >
          Profile
        </button>
      </header>

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      {!choosing ? (
        <BigButton disabled={busy} onClick={() => createNewListing()}>
          {busy ? "Starting…" : "Create new listing"}
        </BigButton>
      ) : (
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-white p-5">
          <h2 className="font-[family-name:var(--font-brand)] text-2xl">
            Where will you sell this piece?
          </h2>
          {enabledStores().map((platform) => {
            const preferred = preferredSellingWebsite(preferences) === platform;
            return (
              <BigButton
                key={platform}
                disabled={busy}
                onClick={() => void startListing(platform)}
              >
                {PLATFORM_LABELS[platform]}
                {preferred ? " (your usual site)" : ""}
              </BigButton>
            );
          })}
          <BigButton
            variant="ghost"
            disabled={busy}
            onClick={() => setChoosing(false)}
          >
            Cancel
          </BigButton>
        </div>
      )}

      <section>
        <h2 className="mb-4 font-[family-name:var(--font-brand)] text-2xl">
          Your clothing listings
        </h2>
        {listings.length === 0 ? (
          <p className="text-base text-[var(--muted)]">
            No clothing listings yet. Tap Create new listing.
          </p>
        ) : (
          <div className="flex flex-col gap-8">
            {inProgressListings.length > 0 ? (
              <ul className="flex flex-col gap-3">
                {inProgressListings.map((listing) => {
                  const titled = Boolean(listing.title?.trim());
                  return (
                    <HomeListingRow
                      key={listing.id}
                      listing={listing}
                      deleting={deletingId === listing.id}
                      subtitle={listingListSubtitle(
                        listing.platform,
                        listingJob(listing),
                        titled,
                        listingShowsNoClosetMatch({
                          titled,
                          closetChecked: checkedPlatforms.has(listing.platform),
                          closetMatch: closetMatches.has(listing.id),
                        })
                      )}
                      onDelete={(id, label) => void deleteListing(id, label)}
                    />
                  );
                })}
              </ul>
            ) : null}
            {postedListings.length > 0 ? (
              <div>
                <h3 className="mb-4 font-[family-name:var(--font-brand)] text-xl">
                  Posted
                </h3>
                <ul className="flex flex-col gap-3">
                  {postedListings.map((listing) => {
                    const match = closetMatches.get(listing.id);
                    const titled = Boolean(listing.title?.trim());
                    return (
                      <HomeListingRow
                        key={listing.id}
                        listing={listing}
                        deleting={deletingId === listing.id}
                        subtitle={listingPostedHomeSubtitle(
                          listing.platform,
                          titled,
                          match ? closetStatusLabel(match.status) : null,
                          listingShowsNoClosetMatch({
                            titled,
                            closetChecked: checkedPlatforms.has(
                              listing.platform
                            ),
                            closetMatch: Boolean(match),
                          })
                        )}
                        onDelete={(id, label) => void deleteListing(id, label)}
                      />
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </main>
  );
}
