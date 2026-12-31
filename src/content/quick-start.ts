export type QuickStartStep = {
  title: string;
  body: string;
  bullets?: string[];
};

/**
 * Seller Quick Start. The /quick-start page renders this list.
 * Agents: follow `.agents/skills/quick-start/SKILL.md` when seller steps change.
 * Keep the printed page to two letter-size pages.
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
  },
  {
    title: "Save your closet once",
    body: "The first time you sign in, fill Tell us about your closet, then tap Save seller profile.",
  },
  {
    title: "Create a listing",
    body: "On All listings, tap Create new listing. If you sell on both stores, pick Mercari or Poshmark.",
  },
  {
    title: "Take photos with Phone Companion",
    body: "On the listing, scan the QR code with your phone. Follow each photo step. You can skip a step, or tap Add photos on this computer instead.",
    bullets: [
      "Brand/ID tags that shoppers should see go on the listing.",
      "Identification tags stay off the listing. Shoppers will not see them. AI reads those tags to fill listing fields.",
      "When Photos complete, close the phone browser or keep going on the listing draft on your computer.",
    ],
  },
  {
    title: "Fill the listing",
    body: "Tap Fill listing fields with AI. Change anything afterward, then tap Save changes.",
  },
  {
    title: "Post with the Chrome helper",
    body: "Install the Chrome helper from Profile if you have not already. Tap Open Mercari or Open Poshmark. Use the helper beside the sell form. You still press List or Publish on the store.",
    bullets: [
      "On Poshmark New listing, the helper connects an open Poshmark draft. If there is none, tap New Poshmark listing. Fill controls stay hidden until a listing is connected.",
      "While the helper fills Poshmark, the sell page dims and shows progress. Press Enter on the last style tag.",
    ],
  },
  {
    title: "Confirm Posted",
    body: "On Profile, under Linked closets, link your closet, then tap Check listings. Matching titles show as Posted on All listings.",
    bullets: [
      "Mark as posted is only if you have not checked that store yet.",
    ],
  },
  {
    title: "Delete a listing",
    body: "On All listings, tap Delete. Or on the listing page, tap Delete this listing and confirm. Photos for that listing are removed too.",
  },
];
