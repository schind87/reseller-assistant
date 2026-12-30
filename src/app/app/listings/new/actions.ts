"use server";

import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/api-auth";
import { getProfileById } from "@/lib/auth/otp";
import { revalidateListingViews } from "@/lib/listing-cache";
import { createListing } from "@/lib/supabase/queries";
import type { Platform } from "@/lib/types";

function parsePlatform(raw: unknown): Platform {
  return raw === "poshmark" ? "poshmark" : "mercari";
}

export async function startNewListing(formData: FormData): Promise<void> {
  const platform = parsePlatform(formData.get("platform"));
  const nextPath = `/app/listings/new?platform=${platform}`;
  const user = await getAuthUser();
  if (!user) {
    redirect(`/unlock?next=${encodeURIComponent(nextPath)}`);
  }

  const profile = await getProfileById(user.id).catch(() => null);
  if (!profile?.listing_prefs_completed_at) {
    redirect("/app");
  }

  const listing = await createListing(platform, user.id);
  revalidateListingViews(listing.id);
  redirect(`/app/listings/${listing.id}`);
}
