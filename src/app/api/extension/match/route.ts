import { NextResponse } from "next/server";
import { z } from "zod";
import { getUserFromRequest } from "@/lib/api-auth";
import { pickMatchingListing } from "@/lib/extension-listing-match";
import { NO_STORE_HEADERS } from "@/lib/listing-cache";
import {
  getOrCreateJoinToken,
  listListings,
} from "@/lib/supabase/queries";
import type { Platform } from "@/lib/types";

const bodySchema = z.object({
  platform: z.enum(["mercari", "poshmark"]),
  title: z.string().optional(),
  listingId: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json(
        { signedIn: false, matched: false },
        { headers: NO_STORE_HEADERS }
      );
    }

    const json = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { signedIn: true, matched: false, error: "Choose Mercari or Poshmark" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const platform = parsed.data.platform as Platform;
    const listings = await listListings(user.id);
    const match = pickMatchingListing(listings, {
      platform,
      title: parsed.data.title,
      listingId: parsed.data.listingId,
    });

    if (!match) {
      return NextResponse.json(
        { signedIn: true, matched: false },
        { headers: NO_STORE_HEADERS }
      );
    }

    const join = await getOrCreateJoinToken(match.id, "extension");
    return NextResponse.json(
      {
        signedIn: true,
        matched: true,
        listingId: match.id,
        title: match.title,
        platform: match.platform,
        token: join.token,
        joinCode: match.join_code,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("extension match error:", err);
    return NextResponse.json(
      { signedIn: false, matched: false, error: "Could not match listing" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
