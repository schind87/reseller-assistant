import { revalidatePath } from "next/cache";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

/** Drop cached All listings / hub / photos payloads after a listing mutation. */
export function revalidateListingViews(listingId?: string): void {
  revalidatePath("/app");
  if (!listingId) return;
  revalidatePath(`/app/listings/${listingId}`);
  revalidatePath(`/app/listings/${listingId}/photos`);
}
