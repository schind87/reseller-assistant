import { PLATFORM_LABELS } from "@/lib/platforms";
import type { ListingStatus, Platform } from "@/lib/types";

/** The seller's next job on a listing — not a raw status slug. */
export type ListingJobStep =
  | "add_photos"
  | "finish_with_ai"
  | "open_marketplace"
  | "mark_posted"
  | "posted";

export function listingJobStep(input: {
  status: ListingStatus;
  title: string | null | undefined;
  hasListingPhoto: boolean;
  closetMatch?: boolean;
  closetChecked?: boolean;
}): ListingJobStep {
  if (input.closetMatch) return "posted";
  if (input.status === "posted") return "posted";
  if (input.status === "posting") return "mark_posted";
  if (!input.hasListingPhoto) return "add_photos";
  if (!input.title?.trim()) return "finish_with_ai";
  return "open_marketplace";
}

export function listingJobStepLabel(step: ListingJobStep): string {
  switch (step) {
    case "add_photos":
      return "Needs photos";
    case "finish_with_ai":
      return "Review draft";
    case "open_marketplace":
      return "Ready to post";
    case "mark_posted":
      return "Confirm posted";
    case "posted":
      return "Posted";
    default: {
      const _exhaustive: never = step;
      return _exhaustive;
    }
  }
}

export function listingJobActionLabel(
  step: ListingJobStep,
  platform: Platform
): string {
  switch (step) {
    case "add_photos":
      return platform === "poshmark" ? "Add a cover shot" : "Add a cover photo";
    case "finish_with_ai":
      return "Fill listing fields with AI";
    case "open_marketplace":
      return `Open ${PLATFORM_LABELS[platform]}`;
    case "mark_posted":
      return "Mark as posted";
    case "posted":
      return "Posted";
    default: {
      const _exhaustive: never = step;
      return _exhaustive;
    }
  }
}

/** After Check listings, titled drafts with no closet card get this muted label. */
export const LISTING_NO_CLOSET_MATCH_LABEL = "No match";

export function listingShowsNoClosetMatch(input: {
  titled: boolean;
  closetChecked: boolean;
  closetMatch: boolean;
}): boolean {
  return input.titled && input.closetChecked && !input.closetMatch;
}

export function listingListSubtitle(
  platform: Platform,
  step: ListingJobStep,
  titled: boolean,
  noClosetMatch = false
): string {
  const state = listingJobStepLabel(step);
  const parts = titled ? [PLATFORM_LABELS[platform], state] : [state];
  if (noClosetMatch) parts.push(LISTING_NO_CLOSET_MATCH_LABEL);
  return parts.join(" · ");
}

/** Home Posted section already names the job; closet status replaces a second Posted label. */
export function listingPostedHomeSubtitle(
  platform: Platform,
  titled: boolean,
  closetLabel?: string | null,
  noClosetMatch = false
): string | null {
  const store = PLATFORM_LABELS[platform];
  if (closetLabel) {
    return titled ? `${store} · ${closetLabel}` : closetLabel;
  }
  if (noClosetMatch) {
    return titled
      ? `${store} · ${LISTING_NO_CLOSET_MATCH_LABEL}`
      : LISTING_NO_CLOSET_MATCH_LABEL;
  }
  return titled ? store : null;
}

export function listingPostedBanner(input: {
  platform: Platform;
  job: ListingJobStep;
  closetChecked: boolean;
  closetStatusLabel: string | null;
}): string | null {
  const store = PLATFORM_LABELS[input.platform];
  if (input.closetStatusLabel) {
    return `${input.closetStatusLabel} on ${store}.`;
  }
  if (input.job === "posted") {
    if (input.closetChecked) {
      return `${LISTING_NO_CLOSET_MATCH_LABEL} on ${store}.`;
    }
    return `Marked as posted on ${store}.`;
  }
  if (input.job === "mark_posted" && input.closetChecked) {
    return `Not on ${store} yet. Check listings on Profile.`;
  }
  return null;
}

export function listingJobCanOpenMarketplace(step: ListingJobStep): boolean {
  switch (step) {
    case "open_marketplace":
    case "mark_posted":
      return true;
    case "add_photos":
    case "finish_with_ai":
    case "posted":
      return false;
    default: {
      const _exhaustive: never = step;
      return _exhaustive;
    }
  }
}

export function listingJobCanMarkPosted(
  step: ListingJobStep,
  closetChecked: boolean
): boolean {
  return step === "mark_posted" && !closetChecked;
}

export function listingJobBusyLabel(
  step: ListingJobStep,
  flags: {
    uploading: boolean;
    processing: boolean;
    openingSell: boolean;
    markingPosted: boolean;
  }
): string | null {
  switch (step) {
    case "add_photos":
      return flags.uploading ? "Uploading…" : null;
    case "finish_with_ai":
      return flags.processing ? "Working…" : null;
    case "open_marketplace":
      return flags.openingSell ? "Opening…" : null;
    case "mark_posted":
      return flags.markingPosted ? "Saving…" : null;
    case "posted":
      return null;
    default: {
      const _exhaustive: never = step;
      return _exhaustive;
    }
  }
}
