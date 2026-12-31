/** Shared coach steps + listing field helpers for background/sidepanel/content. */

var RA_COACH_STEPS = [
  {
    key: "photos",
    label: "Photos",
    help: "Add listing photos to this page.",
    actionLabel: "Add my photos",
  },
  {
    key: "title",
    label: "Title",
    help: "Fill the title shoppers see first.",
    actionLabel: "Fill title",
  },
  {
    key: "description",
    label: "Description",
    help: "Fill the description.",
    actionLabel: "Fill description",
  },
  {
    key: "details",
    label: "Other details",
    help: "Fill size, color, condition, prices, and style tags. For brand, type then pick a suggestion.",
    actionLabel: "Fill the rest",
  },
  {
    key: "review",
    label: "Review & list",
    help: "Check the form, then press List / Publish on the site.",
    actionLabel: "Review listing",
  },
];

var RA_DETAIL_FIELDS = [
  "brand",
  "category",
  "subcategory",
  "size",
  "color",
  "colorSecondary",
  "condition",
  "originalPrice",
  "price",
  "styleTags",
  "packageWeight",
  "shippingPayer",
];

/** On-page listing helper width. Sell-page content is shifted left by this many pixels. */
var RA_PAGE_SIDEBAR_WIDTH = 340;

var RA_DEFAULT_APP_URL = "https://reseller.mvfeed.us";
var RA_SESSION_COOKIE = "ra_session";

function raCreateListingPath(platform) {
  var store = platform === "poshmark" ? "poshmark" : "mercari";
  return "/app/listings/new?platform=" + encodeURIComponent(store);
}

function raCreateListingUrl(appUrl, platform) {
  var base = String(appUrl || RA_DEFAULT_APP_URL).replace(/\/+$/, "");
  return base + raCreateListingPath(platform);
}

function raPlatformLabel(platform) {
  if (platform === "poshmark") return "Poshmark";
  if (platform === "mercari") return "Mercari";
  return "listing";
}

/** chrome.tabs.query url filters — marketplace pages only, not every tab. */
var RA_MARKETPLACE_TAB_URLS = [
  "https://*.mercari.com/*",
  "https://www.mercari.com/*",
  "https://poshmark.com/*",
  "https://www.poshmark.com/*",
  "https://*.poshmark.com/*",
];

/** Manifest `version` is N.N.N or N.N.N.BUILD. Last integer is the build. */
function raManifestVersionParts(manifest) {
  var raw = String((manifest && manifest.version) || "").trim();
  var parts = raw.split(".").filter(Boolean);
  var build = "0";
  if (parts.length >= 4) {
    build = parts.pop();
  }
  return {
    version: parts.join(".") || raw || "0",
    build: build,
  };
}

function raFillExtensionBuildLabel(el) {
  if (!el) return;
  try {
    var parts = raManifestVersionParts(chrome.runtime.getManifest());
    el.textContent = parts.version + " · " + parts.build;
    el.setAttribute(
      "aria-label",
      "Version " + parts.version + ", build " + parts.build
    );
  } catch {
    el.textContent = "";
  }
}

/** Unpacked Load unpacked has no Chrome Web Store update_url. */
function raIsUnpackedExtension() {
  try {
    return !chrome.runtime.getManifest().update_url;
  } catch {
    return false;
  }
}

/** Fields that must be chosen from the site’s autocomplete (not pasted in). */
var RA_AUTOCOMPLETE_FIELDS = {
  poshmark: ["brand"],
  mercari: [],
};

function raIsAutocompleteField(platform, fieldKey) {
  var list = RA_AUTOCOMPLETE_FIELDS[platform] || [];
  return list.indexOf(fieldKey) !== -1;
}

function raAutocompleteValues(listing, fieldKey) {
  var raw = raFieldValueFromListing(listing, fieldKey);
  if (!raw) return [];
  if (fieldKey === "styleTags") {
    return String(raw)
      .split(",")
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean);
  }
  return [String(raw).trim()].filter(Boolean);
}

function raAutocompleteTip(fieldKey) {
  if (fieldKey === "styleTags") {
    return "Type each tag, then select it from Poshmark’s suggestions (up to 3).";
  }
  if (fieldKey === "brand") {
    return "Start typing this brand, then select the matching suggestion from the list.";
  }
  return "Start typing, then select the matching suggestion from the list.";
}

function raAutocompleteLabel(fieldKey) {
  if (fieldKey === "styleTags") return "Style tags";
  if (fieldKey === "brand") return "Brand";
  if (fieldKey === "category") return "Category";
  if (fieldKey === "subcategory") return "Subcategory";
  if (fieldKey === "title") return "Title";
  if (fieldKey === "description") return "Description";
  if (fieldKey === "size") return "Size";
  if (fieldKey === "color") return "Color";
  if (fieldKey === "colorSecondary") return "Second color";
  if (fieldKey === "condition") return "Condition";
  if (fieldKey === "price") return "Price";
  if (fieldKey === "originalPrice") return "Original price";
  if (fieldKey === "packageWeight") return "Package weight";
  if (fieldKey === "shippingPayer") return "Who pays shipping";
  return fieldKey;
}

function raIsMarketplaceUrl(url) {
  try {
    var host = new URL(url).hostname.toLowerCase();
    return (
      host === "mercari.com" ||
      host.endsWith(".mercari.com") ||
      host === "poshmark.com" ||
      host.endsWith(".poshmark.com")
    );
  } catch (e) {
    return false;
  }
}

/**
 * True on create/edit listing forms (where the on-page helper should show).
 * Browse, closet, offer, and other marketplace pages return false.
 */
function raIsListingEditUrl(url) {
  try {
    var parsed = new URL(url);
    var host = parsed.hostname.toLowerCase();
    var path = parsed.pathname.toLowerCase().replace(/\/+$/, "") || "/";
    if (host === "mercari.com" || host.endsWith(".mercari.com")) {
      return path === "/sell" || path.indexOf("/sell/") === 0;
    }
    if (host === "poshmark.com" || host.endsWith(".poshmark.com")) {
      return (
        path === "/create-listing" ||
        path.indexOf("/create-listing/") === 0 ||
        path === "/edit-listing" ||
        path.indexOf("/edit-listing/") === 0 ||
        /\/listings?\/[^/]+\/edit(?:\/|$)/.test(path)
      );
    }
    return false;
  } catch (e) {
    return false;
  }
}

function raPlatformFromUrl(url) {
  if (!url) return null;
  if (/poshmark/i.test(url)) return "poshmark";
  if (/mercari/i.test(url)) return "mercari";
  return null;
}

/** Use cached listing details only when they belong to the currently paired listing. */
function raListingCacheForId(cached, listingId) {
  if (!cached || typeof cached !== "object") return null;
  var id = listingId == null ? "" : String(listingId);
  if (!id) return null;
  return String(cached.id || "") === id ? cached : null;
}

function raWholeDollarString(value) {
  if (value == null || value === "") return "";
  var n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.]/g, ""));
  if (!isFinite(n) || n < 0) return "";
  return String(Math.round(n));
}

var RA_DESCRIPTION_MAX = { mercari: 1000, poshmark: 1500 };

function raClampDescription(platform, value) {
  var text = value == null ? "" : String(value);
  var max = RA_DESCRIPTION_MAX[platform];
  if (!max || text.length <= max) return text;
  return text.slice(0, max);
}

function raFieldValueFromListing(listing, fieldKey) {
  if (!listing) return "";
  var structured = listing.structured_fields || listing.structuredFields || {};
  var platform = listing.platform || null;
  var priceRaw = listing.price != null ? listing.price : listing.listPrice;
  var originalRaw = structured.originalPrice;
  var map = {
    title: listing.title || listing.name,
    description: raClampDescription(platform, listing.description),
    brand: listing.brand || structured.brand,
    category: structured.category,
    subcategory: structured.subcategory,
    size: listing.size || structured.size,
    color: listing.color || structured.color,
    colorSecondary: structured.colorSecondary,
    condition: listing.condition || structured.condition,
    price:
      platform === "poshmark" ? raWholeDollarString(priceRaw) : priceRaw,
    originalPrice:
      platform === "poshmark"
        ? raWholeDollarString(originalRaw)
        : originalRaw,
    styleTags: Array.isArray(structured.styleTags)
      ? structured.styleTags.join(", ")
      : structured.styleTags,
    packageWeight: structured.packageWeight,
    shippingPayer: structured.shippingPayer,
    fabric: structured.fabric,
    measurements: structured.measurements,
    smokePetNotes: structured.smokePetNotes,
  };
  var value = map[fieldKey];
  return value == null ? "" : String(value);
}

function raListingPhotoMeta(listing) {
  var photos = (listing && (listing.photos || listing.images || listing.photoUrls)) || [];
  if (!Array.isArray(photos) || !photos.length) return [];

  var roleOrder = ["cover", "front", "back", "detail", "flaw"];
  var normalized = photos
    .map(function (item, index) {
      if (typeof item === "string") {
        return { id: "", url: item, role: "detail", sortOrder: index };
      }
      if (item && typeof item === "object") {
        return {
          id: item.id || "",
          url:
            item.url ||
            item.src ||
            item.downloadUrl ||
            item.processedUrl ||
            "",
          role: item.role || "detail",
          sortOrder:
            typeof item.sortOrder === "number"
              ? item.sortOrder
              : typeof item.sort_order === "number"
                ? item.sort_order
                : index,
        };
      }
      return null;
    })
    .filter(function (item) {
      return item && (item.id || item.url);
    });

  normalized.sort(function (a, b) {
    var ai = roleOrder.indexOf(a.role);
    var bi = roleOrder.indexOf(b.role);
    var aRank = ai === -1 ? 99 : ai;
    var bRank = bi === -1 ? 99 : bi;
    if (aRank !== bRank) return aRank - bRank;
    return a.sortOrder - b.sortOrder;
  });

  return normalized;
}

function raPreviewForStep(listing, stepKey) {
  if (stepKey === "photos") {
    var count = raListingPhotoMeta(listing).length;
    return count
      ? count + " listing photo" + (count === 1 ? "" : "s") + " ready"
      : "No listing photos yet — add them on the listing hub first";
  }
  if (stepKey === "title") return raFieldValueFromListing(listing, "title") || "(no title)";
  if (stepKey === "description") {
    var d = raFieldValueFromListing(listing, "description");
    return d ? d.slice(0, 120) + (d.length > 120 ? "…" : "") : "(no description)";
  }
  if (stepKey === "details") {
    var parts = ["brand", "size", "color", "condition", "price"]
      .map(function (key) {
        var v = raFieldValueFromListing(listing, key);
        return v ? key + ": " + v : null;
      })
      .filter(Boolean);
    return parts.length ? parts.join(" · ") : "(no extra details yet)";
  }
  if (stepKey === "review") {
    return "Look over the form, then press List / Publish.";
  }
  return "";
}
