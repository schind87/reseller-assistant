import type { Listing, Platform } from "@/lib/types";

function normalizeTitle(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Open (not posted) draft on this store — current id, then title, then newest. */
export function pickMatchingListing<T extends Listing>(
  listings: T[],
  input: {
    platform: Platform;
    title?: string | null;
    listingId?: string | null;
  }
): T | null {
  const open = listings.filter(
    (row) => row.platform === input.platform && row.status !== "posted"
  );
  if (open.length === 0) return null;

  const currentId = input.listingId?.trim();
  if (currentId) {
    const current = open.find((row) => row.id === currentId);
    if (current) return current;
  }

  const want = normalizeTitle(input.title);
  if (want) {
    const titled = open.find((row) => normalizeTitle(row.title) === want);
    if (titled) return titled;
  }

  return open[0] ?? null;
}
