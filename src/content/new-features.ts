export type NewFeatureItem = {
  title: string;
  body: string;
  helper?: boolean;
};

export type NewFeatureGroup = {
  heading: string;
  items: NewFeatureItem[];
};

export type NewFeatureSet = {
  id: string;
  date: string;
  groups: NewFeatureGroup[];
};

/**
 * Newest first. The New features page renders this list.
 * Add a set when a seller-facing batch ships; keep each item short.
 */
export const NEW_FEATURE_SETS: NewFeatureSet[] = [
  {
    id: "2026-12-30",
    date: "2026-12-30",
    groups: [
      {
        heading: "All listings",
        items: [
          {
            title: "Deleted listings leave right away",
            body: "After you delete a listing, it is gone from All listings immediately.",
          },
        ],
      },
      {
        heading: "Sign-in",
        items: [
          {
            title: "PIN field after you add a PIN",
            body: "After you save a PIN on Profile and sign out, the next sign-in shows the PIN field.",
          },
        ],
      },
      {
        heading: "Phone Companion",
        items: [
          {
            title: "Step 7: identification tags stay private",
            body: "Tag photos stay off the listing. Shoppers will not see them. AI reads the tags to autofill listing information.",
          },
          {
            title: "Photos complete",
            body: "Close the phone browser, or keep going on the listing draft on your computer.",
          },
        ],
      },
      {
        heading: "Poshmark and the Chrome helper",
        items: [
          {
            title: "New listing matches an open draft",
            helper: true,
            body: "On Poshmark New listing, the Chrome helper matches an open Poshmark draft. If there is none, tap New Poshmark listing. After sign-in you land on that listing.",
          },
          {
            title: "Fill is easier to follow",
            helper: true,
            body: "The current field has a thicker green outline. Press Enter on the last style tag. The sell page dims with progress while filling. When it finishes, the page stays near category, not the bottom.",
          },
          {
            title: "Fill controls wait for a listing",
            helper: true,
            body: "Until a listing is connected, the helper hides fill controls.",
          },
        ],
      },
    ],
  },
];
