export type WhatsNewScreenshot = {
  src: string;
  alt: string;
  label: string;
};

export type WhatsNewItem = {
  id: string;
  date: string;
  title: string;
  body: string;
  bullets?: string[];
  helper?: boolean;
  screenshots?: WhatsNewScreenshot[];
};

/**
 * Newest first. The What's new page renders this list.
 * Agents: follow `.agents/skills/whats-new/SKILL.md` when you ship.
 */
export const WHATS_NEW: WhatsNewItem[] = [
  {
    id: "poshmark-description-1500",
    date: "2026-12-31",
    title: "Poshmark descriptions stay within 1500 characters",
    helper: true,
    body:
      "Poshmark listing descriptions now show a 1500-character limit. Write description with AI stays within that limit. If an older draft is longer, shorten it before you save. The Chrome helper fills at most 1500 characters on Poshmark.",
  },
  {
    id: "all-listings-match-status",
    date: "2026-12-31",
    title: "All listings shows Active and No match",
    body:
      "After Check listings, a Posted clothing listing shows its closet status, such as Active. A titled listing that is not on that closet stays Ready to post and shows No match.",
  },
  {
    id: "quick-start-guide",
    date: "2026-12-31",
    title: "Printable Quick Start for listing a piece",
    body:
      "Open Quick Start from Profile or sign-in for the steps to sign in, create a listing, take photos, post, and confirm Posted. Each step has a screenshot. Print it if you want two or three pages beside you.",
  },
  {
    id: "listing-page-delete",
    date: "2026-12-31",
    title: "Delete a listing from the listing page",
    body:
      "On a listing, Delete this listing asks you to confirm, then removes the listing and its photos. You can still delete from All listings.",
  },
  {
    id: "new-features-intro",
    date: "2026-12-31",
    title: "New features page for the latest changes",
    body:
      "Open New features from Profile or sign-in for a short intro to the latest changes, starting with December 30. What’s new still has the full history.",
  },
  {
    id: "poshmark-fill-overlay-progress",
    date: "2026-12-30",
    title: "Poshmark fill is easier to follow",
    helper: true,
    body:
      "When the Chrome helper adds listing information on Poshmark, a dim overlay and progress bar show it is still working. Field outlines are thicker. All three style tags are entered, including Enter on the last one. When it finishes, the page stays at the other fields — not scrolled to the bottom.",
  },
  {
    id: "poshmark-new-listing-helper-match",
    date: "2026-12-30",
    title: "Poshmark New listing connects your draft",
    helper: true,
    body:
      "When you open New listing on Poshmark, the Chrome helper connects an open Poshmark draft from Reseller Assistant. If you are signed out or have no draft, it shows New Poshmark listing only — fill steps stay hidden until a listing is connected. After sign-in you land on that listing.",
  },
  {
    id: "companion-photos-done-and-tags",
    date: "2026-12-30",
    title: "Phone Companion: close the phone when photos are done",
    body:
      "When photos are complete, you can close the phone browser and keep going on the listing draft on your computer. Identification tag photos stay off the listing — shoppers will not see them. AI reads those tags to fill listing fields.",
  },
  {
    id: "pin-after-sign-out",
    date: "2026-12-30",
    title: "PIN is there the next time you sign in",
    body:
      "After you save a PIN on Profile, the next sign-in offers PIN and an email code.",
  },
  {
    id: "listing-delete-list-refresh",
    date: "2026-12-30",
    title: "Deleted listings leave All listings right away",
    body:
      "After you delete a listing, it is gone from All listings immediately.",
  },
  {
    id: "helper-store-check-listings-poshmark",
    date: "2026-09-19",
    title: "Chrome helper Store update for Check listings",
    helper: true,
    body:
      "This Chrome helper update includes Check listings matching, saving a seller closet from Users, and filling Poshmark price. Chrome updates the helper from the Store.",
  },
  {
    id: "check-listings-title-posted",
    date: "2026-09-16",
    title: "Check listings marks matching drafts Posted",
    helper: true,
    body:
      "After Check listings on Profile or Users, a clothing listing whose title is on Mercari or Poshmark shows as Posted. Price is only used when two pieces share a title. Untitled drafts stay unconfirmed.",
  },
  {
    id: "posted-from-store",
    date: "2026-09-15",
    title: "Check listings confirms Posted",
    helper: true,
    body:
      "After Check listings, drafts that match a Mercari or Poshmark closet card show as Posted on All listings. Mark as posted is only if you have not checked that store yet.",
  },
  {
    id: "listing-status-jobs-vs-closet",
    date: "2026-09-15",
    title: "Posted drafts are not closet Active or Sold",
    body:
      "All listings now keeps Posted drafts under their own heading. Linked closets still show live Active, Sold, and other closet statuses from Check listings. Open Mercari or Poshmark waits until the draft is ready to post.",
  },
  {
    id: "seller-no-more",
    date: "2026-09-15",
    title: "More is only for admins",
    body:
      "Sellers no longer see More on a listing. Delete a listing from All listings. Admins still have More for Photo Lab and related tools.",
  },
  {
    id: "admin-check-listings-helper-rpc",
    date: "2026-09-15",
    title: "Check listings from Users keeps talking to the helper",
    helper: true,
    body:
      "Check listings from Users could stop if the Chrome helper lost its connection mid-check. The helper now answers even when that happens, and closet cards still save on that seller.",
  },
  {
    id: "admin-check-listings-seller",
    date: "2026-09-15",
    title: "Check listings on Users saves that seller’s closet",
    helper: true,
    body:
      "Check listings from Users now reads Poshmark closet cards and saves them on that seller, not the signed-in admin.",
  },
  {
    id: "check-listings-wait",
    date: "2026-09-14",
    title: "Check listings waits for the closet to load",
    helper: true,
    body:
      "Check listings was stopping too soon on slow Mercari and Poshmark pages. The Chrome helper now waits for closet cards, and the website gives it more time.",
  },
  {
    id: "helper-store-status",
    date: "2026-09-14",
    title: "Chrome may still have an older helper",
    helper: true,
    body:
      "If a newer helper is in review, Chrome keeps the live version until Google approves it.",
  },
  {
    id: "helper-0-7-0-8",
    date: "2026-09-13",
    title: "Chrome helper 0.7.0.8 sent to the Store",
    helper: true,
    body: "We uploaded 0.7.0.8 for Google to review.",
  },
  {
    id: "admin-users-shop-links",
    date: "2026-09-13",
    title: "Users can Check listings for a seller",
    helper: true,
    body: "On Users, admins can link a seller’s Mercari or Poshmark closet and run Check listings. Check listings still uses the Chrome helper.",
    screenshots: [
      {
        src: "/whats-new/admin-users.webp",
        alt: "Users page with linked closet names.",
        label: "Users",
      },
      {
        src: "/whats-new/admin-check-listings.webp",
        alt: "Check listings on a linked Poshmark closet from Users.",
        label: "Check listings",
      },
    ],
  },
  {
    id: "poshmark-fill",
    date: "2026-09-13",
    title: "Poshmark fill: price, category, and style tags",
    helper: true,
    body: "Open Poshmark from a listing and the helper fills the sell form from what you already saved.",
    bullets: [
      "Price (dollars only).",
      "Category — last step (like Tees), not the first match.",
      "Style tags — tap a suggestion instead of leaving extra text.",
    ],
    screenshots: [
      {
        src: "/whats-new/price-filled.png",
        alt: "Poshmark listing price filled with 18.",
        label: "Price",
      },
      {
        src: "/whats-new/category-before.png",
        alt: "Poshmark category still set to Select Category.",
        label: "Category before",
      },
      {
        src: "/whats-new/category-after.png",
        alt: "Poshmark category set to Women Tops and Tees Short Sleeve.",
        label: "Category after",
      },
      {
        src: "/whats-new/style-tags.png",
        alt: "Poshmark style tags Casual and Athletic confirmed as chips.",
        label: "Style tags",
      },
    ],
  },
  {
    id: "more-to-delete",
    date: "2026-09-12",
    title: "More becomes Delete",
    body: "On All listings, More turns into a red Delete on that same button. Tap again to delete the listing. Photos go too. There is no undo.",
    screenshots: [
      {
        src: "/whats-new/more-idle.webp",
        alt: "Listing row with More at the right end of the action row.",
        label: "More",
      },
      {
        src: "/whats-new/more-delete.webp",
        alt: "Same listing row with More changed to a red Delete.",
        label: "Delete",
      },
    ],
  },
  {
    id: "closet-linking",
    date: "2026-09-04",
    title: "Link your Mercari or Poshmark closet",
    helper: true,
    body: "On Profile, under Linked closets, you can link your closet and Check listings. Find my closet uses the Chrome helper while you are signed into that store in Chrome.",
    screenshots: [
      {
        src: "/whats-new/closet-linked.webp",
        alt: "Profile showing a Poshmark closet linked as maracloset84.",
        label: "Linked closet",
      },
    ],
  },
];
