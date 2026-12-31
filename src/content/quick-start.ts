export type QuickStartScreenshot = {
  src: string;
  alt: string;
  width: number;
  height: number;
  compact?: boolean;
  tall?: boolean;
};

export type QuickStartStep = {
  title: string;
  body: string;
  bullets?: string[];
  screenshot: QuickStartScreenshot;
};

/**
 * Seller Quick Start. The /quick-start page renders this list.
 * Agents: follow `.agents/skills/quick-start/SKILL.md` when seller steps change.
 * Keep the printed guide to two or three letter-size pages.
 * Recapture the matching file in public/quick-start/ when a pictured control changes.
 */
export const QUICK_START_UPDATED = "2026-12-31";

export const QUICK_START_INTRO =
  "One clothing listing at a time for Mercari and Poshmark. Print this page if you want it beside you.";

export const QUICK_START_STEPS: QuickStartStep[] = [
  {
    title: "Sign in",
    body: "Open Sign in and enter your email. Use your PIN if you have one, or tap Send me an email code.",
    bullets: [
      "After you save a PIN on Profile and sign out, the next sign-in shows the PIN field.",
    ],
    screenshot: {
      src: "/quick-start/sign-in.png",
      alt: "Sign in screen with email, PIN, and Sign in with PIN.",
      width: 944,
      height: 1370,
      tall: true,
    },
  },
  {
    title: "Save your closet once",
    body: "The first time you sign in, fill Tell us about your closet, then tap Save seller profile.",
    screenshot: {
      src: "/quick-start/closet.png",
      alt: "Tell us about your closet, with stores you sell on and Save seller profile.",
      width: 1392,
      height: 1114,
      tall: true,
    },
  },
  {
    title: "Create a listing",
    body: "On All listings, tap Create new listing. If you sell on both stores, pick Mercari or Poshmark.",
    screenshot: {
      src: "/quick-start/create-listing.png",
      alt: "All listings with the Create new listing button.",
      width: 1392,
      height: 488,
    },
  },
  {
    title: "Take photos with Phone Companion",
    body: "On the listing, scan the QR code with your phone. Follow each photo step. You can skip a step, or tap Add photos on this computer instead.",
    bullets: [
      "Brand/ID tags that shoppers should see go on the listing.",
      "Identification tags stay off the listing. Shoppers will not see them. AI reads those tags to fill listing fields.",
      "When Photos complete, close the phone browser or keep going on the listing draft on your computer.",
    ],
    screenshot: {
      src: "/quick-start/phone-companion.png",
      alt: "Phone Companion QR code labeled Scan with your phone.",
      width: 480,
      height: 546,
      compact: true,
    },
  },
  {
    title: "Fill the listing",
    body: "Tap Fill listing fields with AI. Change anything afterward, then tap Save changes.",
    screenshot: {
      src: "/quick-start/fill-listing.png",
      alt: "Mercari listing fields with Fill listing fields with AI.",
      width: 1808,
      height: 728,
    },
  },
  {
    title: "Post with the Chrome helper",
    body: "Install the Chrome helper from Profile if you have not already. Tap Open Mercari or Open Poshmark. Use the helper beside the sell form. You still press List or Publish on the store.",
    bullets: [
      "On Poshmark New listing, the helper connects an open Poshmark draft. If there is none, tap New Poshmark listing. Fill controls stay hidden until a listing is connected.",
      "While the helper fills Poshmark, the sell page dims and shows progress. Press Enter on the last style tag.",
    ],
    screenshot: {
      src: "/quick-start/chrome-helper.png",
      alt: "Listing page with Save changes and Open Mercari.",
      width: 1808,
      height: 354,
    },
  },
  {
    title: "Confirm Posted",
    body: "On Profile, under Linked closets, link your closet, then tap Check listings. Matching titles show as Posted on All listings, with the closet status such as Active. A titled listing that is not on the closet stays Ready to post and shows No match.",
    bullets: [
      "Mark as posted is only if you have not checked that store yet.",
    ],
    screenshot: {
      src: "/quick-start/check-listings.png",
      alt: "Linked closets on Profile with Check listings for a linked Mercari closet.",
      width: 1328,
      height: 890,
      tall: true,
    },
  },
  {
    title: "Delete a listing",
    body: "On All listings, tap Delete. Or on the listing page, tap Delete this listing and confirm. Photos for that listing are removed too.",
    screenshot: {
      src: "/quick-start/delete-listing.png",
      alt: "Listing page with Save changes and Delete this listing.",
      width: 1808,
      height: 468,
    },
  },
];
