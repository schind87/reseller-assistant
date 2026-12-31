import type { PhotoRole, Platform } from "@/lib/types";

export type PhotoStepPurpose = "identify" | "inventory" | "listing";

export type PhotoStepDef = {
  role: PhotoRole;
  title: string;
  instruction: string;
  optional: boolean;
  purpose: PhotoStepPurpose;
  /** Keep the coach on this step so the seller can add more shots. */
  allowMultiple: boolean;
};

export type FieldLimits = {
  titleMax: number;
  descriptionMax: number;
  maxPhotos: number;
};

/** Ideal capture frame shown in the in-app camera for listing photos. */
export type PhotoAspectGuide = {
  width: number;
  height: number;
  label: string;
};

export const PLATFORM_PHOTO_ASPECT: Record<Platform, PhotoAspectGuide> = {
  mercari: { width: 1, height: 1, label: "1:1 square" },
  // Poshmark listing photos work best as 4×3 portrait (3 wide × 4 tall).
  poshmark: { width: 3, height: 4, label: "4×3 portrait" },
};

// Phone Companion: shopper-facing shots first (skip-friendly), including
// listing Brand/ID tags, then optional private identification for AI.
// Stocking photos stay a hub/API role, not a coach step.
const SHARED_PHOTO_STEPS: PhotoStepDef[] = [
  {
    role: "cover",
    title: "Cover photo",
    instruction:
      "Full garment, front-facing, well lit. This is the main photo shoppers see first.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "front",
    title: "Front",
    instruction:
      "Clear front view of the whole garment on a simple background.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "back",
    title: "Back",
    instruction:
      "Show the back of the garment so shoppers see the full piece.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "detail",
    title: "Details",
    instruction:
      "Close-ups of fabric, buttons, zippers, embroidery, or style features.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "flaw",
    title: "Flaws",
    instruction:
      "Photo any stains, holes, pilling, or wear. Skip if the piece is clean.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "tag",
    title: "Brand/ID tags",
    instruction:
      "Photo the brand label and any ID or size tags shoppers should see. These go on the listing.",
    optional: true,
    purpose: "listing",
    allowMultiple: true,
  },
  {
    role: "id_tag",
    title: "Identification tags",
    instruction:
      "Photo remaining tags — care, extra brand, or style numbers.",
    optional: true,
    purpose: "identify",
    allowMultiple: true,
  },
];

const MERCARI_PHOTO_STEPS: PhotoStepDef[] = SHARED_PHOTO_STEPS.map((step) => {
  if (step.role === "cover") {
    return {
      ...step,
      instruction:
        "Main listing photo — full garment, bright light, fill the square frame.",
    };
  }
  return step;
});

const POSHMARK_PHOTO_STEPS: PhotoStepDef[] = SHARED_PHOTO_STEPS.map((step) => {
  if (step.role === "cover") {
    return {
      ...step,
      title: "Cover shot",
      instruction:
        "Flat lay or on a hanger, bright and uncluttered. Shoppers judge the cover first.",
    };
  }
  return step;
});

export const PHOTO_STEPS: Record<Platform, PhotoStepDef[]> = {
  mercari: MERCARI_PHOTO_STEPS,
  poshmark: POSHMARK_PHOTO_STEPS,
};

export const FIELD_LIMITS: Record<Platform, FieldLimits> = {
  mercari: {
    titleMax: 80,
    descriptionMax: 1000,
    maxPhotos: 12,
  },
  poshmark: {
    titleMax: 80,
    // Poshmark bulk-upload help: Description 1500 Character Limit Max.
    descriptionMax: 1500,
    maxPhotos: 16,
  },
};

export function listingDescriptionMax(platform: Platform): number {
  return FIELD_LIMITS[platform].descriptionMax;
}

/** Cut a description to the store’s max. Used when filling or posting. */
export function clampListingDescription(
  platform: Platform,
  value: string | null | undefined
): string {
  const text = value ?? "";
  const max = listingDescriptionMax(platform);
  return text.length <= max ? text : text.slice(0, max);
}

export function listingDescriptionOverLimit(
  platform: Platform,
  value: string | null | undefined
): boolean {
  return (value ?? "").length > listingDescriptionMax(platform);
}

export function listingDescriptionOverLimitMessage(platform: Platform): string {
  const max = listingDescriptionMax(platform);
  return `${PLATFORM_LABELS[platform]} descriptions can be ${max} characters. Shorten this description to save.`;
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  mercari: "Mercari",
  poshmark: "Poshmark",
};

export const SELL_PAGE_URLS: Record<Platform, string> = {
  mercari: "https://www.mercari.com/sell/",
  poshmark: "https://poshmark.com/create-listing",
};

export function getPhotoSteps(platform: Platform): PhotoStepDef[] {
  return PHOTO_STEPS[platform];
}

export function getRequiredPhotoRoles(platform: Platform): PhotoRole[] {
  return PHOTO_STEPS[platform].filter((s) => !s.optional).map((s) => s.role);
}

export function photoRoleLabel(role: PhotoRole): string {
  switch (role) {
    case "brand_tag":
    case "care_tag":
    case "id_tag":
      return "Identification tag";
    case "inventory":
      return "Stocking";
    case "cover":
      return "Cover";
    case "front":
      return "Front";
    case "back":
      return "Back";
    case "detail":
      return "Detail";
    case "tag":
      return "Brand/Tag";
    case "flaw":
      return "Flaw";
    default: {
      const _exhaustive: never = role;
      return _exhaustive;
    }
  }
}
