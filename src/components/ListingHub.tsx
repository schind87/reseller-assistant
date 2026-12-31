"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AiGlyph, AiPhotoBackgroundPicker } from "@/components/AiPhotoBackgroundPicker";
import { BigButton } from "@/components/BigButton";
import { ListingSchemaForm } from "@/components/ListingSchemaForm";
import { ListingTweakDialog } from "@/components/ListingTweakDialog";
import { PhotoAspectCrop } from "@/components/PhotoAspectCrop";
import { QrPanel } from "@/components/QrPanel";
import {
  listingJobCanMarkPosted,
  listingJobCanOpenMarketplace,
  listingJobStep,
  listingJobStepLabel,
  listingPostedBanner,
} from "@/lib/listing-job";
import {
  getSeedListingSchema,
  type PlatformListingSchema,
} from "@/lib/listing-schemas";
import {
  PLATFORM_LABELS,
  PLATFORM_PHOTO_ASPECT,
  SELL_PAGE_URLS,
  listingDescriptionOverLimit,
  listingDescriptionOverLimitMessage,
  photoRoleLabel,
  type PhotoAspectGuide,
} from "@/lib/platforms";
import {
  isNearAspect,
  readImageDimensions,
} from "@/lib/photo-aspect";
import {
  pairExtensionWithListing,
} from "@/lib/extension-bridge";
import {
  FAL_BG_MODELS,
  type FalBgModelId,
} from "@/lib/ai/fal-bg-models";
import {
  EMPTY_BG_MODEL_CATALOG_PREFS,
  readBgModelCatalogPrefs,
  resolveDefaultListingModelId,
  scopedBgModels,
  subscribeBgModelCatalogPrefs,
  writeBgModelCatalogPrefs,
} from "@/lib/ai/bg-model-prefs";
import { formatApproxCostCents } from "@/lib/ai/fal-lab";
import type {
  Listing,
  ListingPhotoWithUrl,
  PhotoRole,
  Platform,
  StructuredFields,
} from "@/lib/types";
import {
  emptyStructuredFields,
  isIdentifyPhotoRole,
  isPostingPhotoRole,
} from "@/lib/types";
import { roundPoshmarkDollars } from "@/lib/poshmark-formats";
import {
  closetStatusLabel,
  type MarketplaceClosetItem,
} from "@/lib/marketplace-profiles";

type ListingHubProps = {
  listingId: string;
  isAdmin?: boolean;
};

type ListingPayload = {
  listing: Listing;
  photos: ListingPhotoWithUrl[];
  closetMatch: MarketplaceClosetItem | null;
  closetChecked: boolean;
};

/** Keep prior signed URLs when storage paths are unchanged so poll refreshes don't flash images. */
function mergePhotosWithStableUrls(
  prev: ListingPhotoWithUrl[] | undefined,
  next: ListingPhotoWithUrl[]
): ListingPhotoWithUrl[] {
  if (!prev?.length) return next;
  const prevById = new Map(prev.map((photo) => [photo.id, photo]));
  return next.map((photo) => {
    const old = prevById.get(photo.id);
    if (!old) return photo;
    if (
      old.storage_path !== photo.storage_path ||
      old.processed_path !== photo.processed_path
    ) {
      return photo;
    }
    return {
      ...photo,
      signedUrl: old.signedUrl ?? photo.signedUrl,
      processedSignedUrl: old.processedSignedUrl ?? photo.processedSignedUrl,
      signedThumbUrl: old.signedThumbUrl ?? photo.signedThumbUrl,
      processedSignedThumbUrl:
        old.processedSignedThumbUrl ?? photo.processedSignedThumbUrl,
    };
  });
}

function closetSnapshot(data: ListingPayload): string {
  return [
    data.closetChecked ? "1" : "0",
    data.closetMatch?.id ?? "",
    data.closetMatch?.status ?? "",
    data.closetMatch?.title ?? "",
    data.closetMatch?.price ?? "",
  ].join("|");
}

function listingSnapshot(listing: Listing): string {
  return [
    listing.id,
    listing.updated_at,
    listing.status,
    listing.photo_step,
    listing.title ?? "",
    listing.price ?? "",
    listing.cover_processed_path ?? "",
  ].join("|");
}

function photosSnapshot(photos: ListingPhotoWithUrl[]): string {
  return photos
    .map((p) =>
      [
        p.id,
        p.role,
        p.sort_order,
        p.storage_path,
        p.processed_path ?? "",
        p.replace_background ? "1" : "0",
      ].join(":")
    )
    .join(",");
}

type PhotoSection = "identify" | "inventory" | "listing";

const PHOTO_DND_TYPE = "application/x-ra-photo-id";
const LONG_PRESS_MS = 450;

/** Sync drag id — React state is too late for dragover during HTML5 DnD. */
let activePhotoDragId: string | null = null;

function readDraggedPhotoId(dataTransfer: DataTransfer): string {
  return (
    dataTransfer.getData(PHOTO_DND_TYPE) ||
    dataTransfer.getData("text/plain") ||
    activePhotoDragId ||
    ""
  );
}

function isPhotoDrag(dataTransfer: DataTransfer, moveArmed: boolean): boolean {
  if (moveArmed || activePhotoDragId) return true;
  return Array.from(dataTransfer.types).includes(PHOTO_DND_TYPE);
}

const LISTING_ROLES: PhotoRole[] = [
  "cover",
  "front",
  "back",
  "detail",
  "tag",
  "flaw",
];

function nextListingRole(photos: ListingPhotoWithUrl[]): PhotoRole {
  for (const role of LISTING_ROLES) {
    if (role === "flaw" || role === "tag") continue;
    if (!photos.some((p) => p.role === role)) return role;
  }
  return "detail";
}

function roleForSection(
  section: PhotoSection,
  photos: ListingPhotoWithUrl[],
  currentRole?: PhotoRole
): PhotoRole {
  switch (section) {
    case "identify":
      return "id_tag";
    case "inventory":
      return "inventory";
    case "listing":
      if (currentRole && isPostingPhotoRole(currentRole)) return currentRole;
      if (currentRole && isIdentifyPhotoRole(currentRole)) return "tag";
      return nextListingRole(photos);
    default: {
      const _exhaustive: never = section;
      return _exhaustive;
    }
  }
}

function sectionForRole(role: PhotoRole): PhotoSection {
  if (isIdentifyPhotoRole(role)) return "identify";
  if (role === "inventory") return "inventory";
  return "listing";
}

function sectionLabel(section: PhotoSection): string {
  switch (section) {
    case "identify":
      return "brand & care tags";
    case "inventory":
      return "stocking photos";
    case "listing":
      return "listing photos";
    default: {
      const _exhaustive: never = section;
      return _exhaustive;
    }
  }
}

function roleCountLabel(
  photos: ListingPhotoWithUrl[],
  role: PhotoRole
): string | null {
  const count = photos.filter((p) => p.role === role).length;
  if (count === 0) {
    return role === "flaw" || role === "tag" ? "Optional" : "Needed";
  }
  return `${count} added · add another`;
}

function photoFullUrl(photo: ListingPhotoWithUrl): string | undefined {
  if (photo.replace_background && photo.processedSignedUrl) {
    return photo.processedSignedUrl;
  }
  return photo.signedUrl ?? undefined;
}

function photoThumbUrl(photo: ListingPhotoWithUrl): string | undefined {
  if (photo.replace_background && photo.processedSignedUrl) {
    return (
      photo.processedSignedThumbUrl ??
      photo.processedSignedUrl ??
      undefined
    );
  }
  return photo.signedThumbUrl ?? photo.signedUrl ?? undefined;
}

function imageFilesFromDataTransfer(dt: DataTransfer | null): File[] {
  if (!dt) return [];
  return Array.from(dt.files).filter((file) =>
    file.type.startsWith("image/")
  );
}

function applyListingToDraft(listing: Listing) {
  const fields = {
    ...emptyStructuredFields(),
    ...listing.structured_fields,
  } as StructuredFields;
  const priceValue =
    listing.platform === "poshmark"
      ? roundPoshmarkDollars(listing.price)
      : listing.price;
  if (listing.platform === "poshmark") {
    fields.originalPrice = roundPoshmarkDollars(fields.originalPrice);
  }
  return {
    title: listing.title ?? "",
    description: listing.description ?? "",
    price: priceValue != null ? String(priceValue) : "",
    fields,
  };
}

export function ListingHub({ listingId, isAdmin = false }: ListingHubProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tweakOpen = searchParams.get("tweak") === "1";
  const [data, setData] = useState<ListingPayload | null>(null);
  const catalogPrefs = useSyncExternalStore(
    subscribeBgModelCatalogPrefs,
    readBgModelCatalogPrefs,
    () => EMPTY_BG_MODEL_CATALOG_PREFS
  );
  const cleanBgModelId = resolveDefaultListingModelId(
    catalogPrefs,
    FAL_BG_MODELS
  );
  const selectableCleanBgModels = scopedBgModels(FAL_BG_MODELS, catalogPrefs);
  const [bgModelRatingStats, setBgModelRatingStats] = useState<
    Map<string, { upCount: number; downCount: number }>
  >(() => new Map());
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rewritingDescription, setRewritingDescription] = useState(false);
  const [descriptionAiWritten, setDescriptionAiWritten] = useState(false);
  /** Structured fields from the last successful AI description write (for surgical rewrites). */
  const [descriptionFieldsSnapshot, setDescriptionFieldsSnapshot] =
    useState<StructuredFields | null>(null);
  const [deletingListing, setDeletingListing] = useState(false);
  const [markingPosted, setMarkingPosted] = useState(false);
  const [openingSell, setOpeningSell] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [uploadingSection, setUploadingSection] =
    useState<PhotoSection | null>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const uploading = uploadingSection !== null;
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [bgPhotoId, setBgPhotoId] = useState<string | null>(null);
  const [aiPickerPhoto, setAiPickerPhoto] =
    useState<ListingPhotoWithUrl | null>(null);
  const [pickListingRole, setPickListingRole] = useState(false);
  const [changeRolePhoto, setChangeRolePhoto] =
    useState<ListingPhotoWithUrl | null>(null);
  const [changingRole, setChangingRole] = useState(false);
  const [movingPhotoId, setMovingPhotoId] = useState<string | null>(null);
  const [dragOverSection, setDragOverSection] = useState<PhotoSection | null>(
    null
  );
  const [movingPhoto, setMovingPhoto] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<ListingPhotoWithUrl | null>(
    null
  );
  const [cropRequest, setCropRequest] = useState<{
    file: File;
    resolve: (file: File | null) => void;
  } | null>(null);
  const [adjustPhoto, setAdjustPhoto] = useState<ListingPhotoWithUrl | null>(
    null
  );
  const [adjustingAspect, setAdjustingAspect] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUploadRoleRef = useRef<PhotoRole | null>(null);

  function beginPhotoDrag(photoId: string, opts?: { showBanner?: boolean }) {
    activePhotoDragId = photoId;
    if (opts?.showBanner !== false) {
      setMovingPhotoId(photoId);
    }
  }

  function endPhotoDrag() {
    activePhotoDragId = null;
    setMovingPhotoId(null);
  }

  const [schema, setSchema] = useState<PlatformListingSchema | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [fields, setFields] = useState<StructuredFields>(emptyStructuredFields());
  const [draftDirty, setDraftDirty] = useState(false);
  const draftHydrated = useRef(false);
  const schemaLoadedFor = useRef<string | null>(null);
  const smokeNotesHydratedFor = useRef<string | null>(null);

  const syncDraftFromListing = useCallback((listing: Listing) => {
    const draft = applyListingToDraft(listing);
    setTitle(draft.title);
    setDescription(draft.description);
    setPrice(draft.price);
    setFields(draft.fields);
    setDescriptionAiWritten(Boolean(draft.description.trim()));
    // Treat saved fields as the baseline for surgical rewrites after reload.
    setDescriptionFieldsSnapshot(
      draft.description.trim() ? { ...draft.fields } : null
    );
    setDraftDirty(false);
    draftHydrated.current = true;
    // Re-allow preference backfill when the listing still has empty smoke/pet notes.
    smokeNotesHydratedFor.current = draft.fields.smokePetNotes?.trim()
      ? listing.id
      : null;
  }, [setTitle, setDescription, setPrice, setFields, setDraftDirty]);

  const load = useCallback(
    async (opts?: { syncDraft?: boolean }) => {
      try {
        const res = await fetch(`/api/listings/${listingId}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Could not load listing");
        const listing = json.listing as Listing;
        const photos = json.photos as ListingPhotoWithUrl[];
        const closetMatch =
          (json.closetMatch as MarketplaceClosetItem | null | undefined) ?? null;
        const closetChecked = Boolean(json.closetChecked);
        setData((prev) => {
          const mergedPhotos = mergePhotosWithStableUrls(prev?.photos, photos);
          const next: ListingPayload = {
            listing,
            photos: mergedPhotos,
            closetMatch,
            closetChecked,
          };
          if (
            prev &&
            listingSnapshot(prev.listing) === listingSnapshot(listing) &&
            photosSnapshot(prev.photos) === photosSnapshot(mergedPhotos) &&
            closetSnapshot(prev) === closetSnapshot(next)
          ) {
            return prev;
          }
          return next;
        });
        setError(null);

        if (opts?.syncDraft || !draftHydrated.current) {
          syncDraftFromListing(listing);
        }

        const platform = listing.platform as Platform;
        if (schemaLoadedFor.current !== platform) {
          schemaLoadedFor.current = platform;
          const schemaRes = await fetch(`/api/platforms/${platform}/schema`);
          const schemaJson = await schemaRes.json();
          setSchema(
            schemaRes.ok && schemaJson.schema
              ? (schemaJson.schema as PlatformListingSchema)
              : getSeedListingSchema(platform)
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load listing");
      }
    },
    [listingId, syncDraftFromListing]
  );

  const ensureJoinToken = useCallback(async () => {
    try {
      const res = await fetch(`/api/listings/${listingId}/join-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "phone" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not create QR link");
      setJoinUrl(json.url);
    } catch (err) {
      console.error(err);
    }
  }, [listingId]);

  useEffect(() => {
    draftHydrated.current = false;
    schemaLoadedFor.current = null;
    smokeNotesHydratedFor.current = null;
  }, [listingId]);

  useEffect(() => {
    if (!data?.listing || !draftHydrated.current) return;
    if (smokeNotesHydratedFor.current === listingId) return;

    const existing = fields.smokePetNotes?.trim();
    if (existing) {
      smokeNotesHydratedFor.current = listingId;
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/auth/preferences");
        const json = (await res.json().catch(() => ({}))) as {
          smokePetNotes?: string;
          completed?: boolean;
        };
        if (cancelled || !res.ok) return;
        if (!json.completed) {
          smokeNotesHydratedFor.current = listingId;
          return;
        }
        const notes =
          typeof json.smokePetNotes === "string" ? json.smokePetNotes.trim() : "";
        if (!notes) {
          smokeNotesHydratedFor.current = listingId;
          return;
        }
        setFields((prev) => {
          if (prev.smokePetNotes?.trim()) return prev;
          return { ...prev, smokePetNotes: notes };
        });
        setDraftDirty(true);
        smokeNotesHydratedFor.current = listingId;
      } catch {
        // Preferences are optional for drafting; leave the field empty.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [data?.listing, fields.smokePetNotes, listingId]);

  function chooseCleanBgModel(next: FalBgModelId | "") {
    writeBgModelCatalogPrefs({ defaultListingModelId: next });
  }

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/bg-debug/run?recent=1");
        if (!res.ok) return;
        const json = (await res.json()) as {
          modelRatingStats?: Array<{
            modelId: string;
            upCount: number;
            downCount: number;
          }>;
        };
        if (cancelled || !Array.isArray(json.modelRatingStats)) return;
        const next = new Map<string, { upCount: number; downCount: number }>();
        for (const row of json.modelRatingStats) {
          if (!row?.modelId) continue;
          next.set(row.modelId, {
            upCount: row.upCount ?? 0,
            downCount: row.downCount ?? 0,
          });
        }
        setBgModelRatingStats(next);
      } catch {
        /* keep empty stats */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const closeTweak = useCallback(() => {
    if (searchParams.get("tweak") === "1") {
      const popup = searchParams.get("popup") === "1" ? "?popup=1" : "";
      router.replace(`/app/listings/${listingId}${popup}`, { scroll: false });
    }
  }, [listingId, router, searchParams]);

  useEffect(() => {
    let cancelled = false;

    const boot = window.setTimeout(() => {
      if (cancelled) return;
      void load({ syncDraft: true });
      void ensureJoinToken();
    }, 0);

    // Poll so phone-companion uploads show up, but only when the tab is visible.
    // Signed URLs are reused when paths are unchanged so tiles don't flash.
    const timer = window.setInterval(() => {
      if (cancelled) return;
      if (document.visibilityState !== "visible") return;
      void load({ syncDraft: false });
    }, 2500);

    function onVisible() {
      if (cancelled) return;
      if (document.visibilityState === "visible") {
        void load({ syncDraft: false });
      }
    }
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(boot);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, ensureJoinToken]);

  function pickFilesForRole(role: PhotoRole) {
    pendingUploadRoleRef.current = role;
    setPickListingRole(false);
    fileInputRef.current?.click();
  }

  function requestAspectCrop(file: File): Promise<File | null> {
    return new Promise((resolve) => {
      setCropRequest({ file, resolve });
    });
  }

  async function maybeCropForListingUpload(
    file: File,
    platform: Platform
  ): Promise<File | null> {
    const aspect = PLATFORM_PHOTO_ASPECT[platform];
    try {
      const dims = await readImageDimensions(file);
      if (isNearAspect(dims.width, dims.height, aspect)) {
        return file;
      }
    } catch {
      // If we can't read dimensions, still offer the crop UI.
    }
    return requestAspectCrop(file);
  }

  async function onDesktopFilesSelected(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter((file) =>
      file.type.startsWith("image/")
    );
    event.target.value = "";
    const role = pendingUploadRoleRef.current;
    pendingUploadRoleRef.current = null;
    if (!role || files.length === 0) return;

    const section = sectionForRole(role);
    const platform = data?.listing.platform as Platform | undefined;
    setUploadingSection(section);
    setUploadProgress({ done: 0, total: files.length });
    setError(null);
    let uploaded = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        let file = files[i]!;
        if (section === "listing" && platform) {
          const cropped = await maybeCropForListingUpload(file, platform);
          if (!cropped) {
            setUploadProgress({ done: i + 1, total: files.length });
            continue;
          }
          file = cropped;
        }
        const body = new FormData();
        body.append("photo", file);
        body.append("role", role);
        const res = await fetch(`/api/listings/${listingId}/photos`, {
          method: "POST",
          body,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            typeof json.error === "string" ? json.error : "Couldn’t upload photo. Try again."
          );
        }
        uploaded += 1;
        setUploadProgress({ done: i + 1, total: files.length });
      }
      if (uploaded > 0) {
        setStatusMessage(
          uploaded === 1
            ? `Added ${photoRoleLabel(role)} photo.`
            : `Added ${uploaded} ${photoRoleLabel(role).toLowerCase()} photos.`
        );
        await load({ syncDraft: false });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t upload photo. Try again.");
    } finally {
      setUploadingSection(null);
      setUploadProgress(null);
    }
  }

  async function uploadFilesToSection(files: File[], section: PhotoSection) {
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) {
      setError("Drop image files (JPEG, PNG, WebP, etc.).");
      return;
    }

    const platform = data?.listing.platform as Platform | undefined;
    setUploadingSection(section);
    setUploadProgress({ done: 0, total: images.length });
    setError(null);
    endPhotoDrag();
    let uploaded = 0;
    try {
      let working = data?.photos ?? [];
      for (let i = 0; i < images.length; i++) {
        let file = images[i]!;
        if (section === "listing" && platform) {
          const cropped = await maybeCropForListingUpload(file, platform);
          if (!cropped) {
            setUploadProgress({ done: i + 1, total: images.length });
            continue;
          }
          file = cropped;
        }
        const role = roleForSection(section, working);
        const body = new FormData();
        body.append("photo", file);
        body.append("role", role);
        const res = await fetch(`/api/listings/${listingId}/photos`, {
          method: "POST",
          body,
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            typeof json.error === "string" ? json.error : "Couldn’t upload photo. Try again."
          );
        }
        if (json.photo) {
          working = [...working, json.photo as ListingPhotoWithUrl];
        }
        uploaded += 1;
        setUploadProgress({ done: i + 1, total: images.length });
      }
      if (uploaded > 0) {
        setStatusMessage(
          uploaded === 1
            ? `Added photo to ${sectionLabel(section)}.`
            : `Added ${uploaded} photos to ${sectionLabel(section)}.`
        );
        await load({ syncDraft: false });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t upload photo. Try again.");
    } finally {
      setUploadingSection(null);
      setUploadProgress(null);
    }
  }

  async function movePhotoToSection(photoId: string, section: PhotoSection) {
    const photo = data?.photos.find((p) => p.id === photoId);
    if (!photo) return;

    if (sectionForRole(photo.role) === section) {
      // Same-group drops belong on a photo tile (reorder), not the section.
      endPhotoDrag();
      return;
    }

    const targetRole = roleForSection(section, data?.photos ?? [], photo.role);
    setMovingPhoto(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/listings/${listingId}/photos/${photoId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: targetRole }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Could not move photo"
        );
      }
      endPhotoDrag();
      setStatusMessage(
        `Moved to ${sectionLabel(section)} as ${photoRoleLabel(targetRole)}.`
      );
      await load({ syncDraft: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move photo");
    } finally {
      setMovingPhoto(false);
    }
  }

  async function reorderPhotoInSection(
    section: PhotoSection,
    draggedId: string,
    targetId: string,
    place: "before" | "after"
  ) {
    if (!data || draggedId === targetId) {
      endPhotoDrag();
      return;
    }

    const sectionPhotos = data.photos.filter(
      (photo) => sectionForRole(photo.role) === section
    );
    const dragged = data.photos.find((photo) => photo.id === draggedId);
    if (!dragged) return;

    // Dropping from another section onto a photo: move into this section first.
    if (sectionForRole(dragged.role) !== section) {
      await movePhotoToSection(draggedId, section);
      return;
    }

    const ids = sectionPhotos.map((photo) => photo.id);
    const from = ids.indexOf(draggedId);
    let to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;

    ids.splice(from, 1);
    to = ids.indexOf(targetId);
    if (to < 0) return;
    if (place === "after") to += 1;
    ids.splice(to, 0, draggedId);

    const unchanged = sectionPhotos.every((photo, index) => photo.id === ids[index]);
    if (unchanged) {
      endPhotoDrag();
      return;
    }

    const byId = new Map(sectionPhotos.map((photo) => [photo.id, photo]));
    // Dense contiguous orders so section display order is unambiguous.
    const orderBase = Math.min(
      ...sectionPhotos.map((photo) => photo.sort_order)
    );
    const reorderedSection = ids.map((id, index) => ({
      ...byId.get(id)!,
      sort_order: orderBase + index,
    }));

    setData((prev) => {
      if (!prev) return prev;
      const others = prev.photos.filter(
        (photo) => sectionForRole(photo.role) !== section
      );
      return {
        ...prev,
        photos: [...others, ...reorderedSection].sort(
          (a, b) => a.sort_order - b.sort_order
        ),
      };
    });
    endPhotoDrag();
    setMovingPhoto(true);
    setError(null);

    try {
      const res = await fetch(`/api/listings/${listingId}/photos`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: ids }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not reorder photos"
        );
      }
      setStatusMessage("Photo order updated.");
      await load({ syncDraft: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reorder photos");
      await load({ syncDraft: false });
    } finally {
      setMovingPhoto(false);
    }
  }

  async function saveDraft(e?: FormEvent): Promise<boolean> {
    e?.preventDefault();
    if (!data) return false;
    if (
      listingDescriptionOverLimit(
        data.listing.platform as Platform,
        description
      )
    ) {
      setError(
        listingDescriptionOverLimitMessage(data.listing.platform as Platform)
      );
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          price:
            price === ""
              ? null
              : data.listing.platform === "poshmark"
                ? roundPoshmarkDollars(price)
                : Number(price),
          structured_fields:
            data.listing.platform === "poshmark"
              ? {
                  ...fields,
                  originalPrice: roundPoshmarkDollars(fields.originalPrice),
                }
              : fields,
          status:
            data.listing.status === "posted" ||
            data.listing.status === "posting"
              ? data.listing.status
              : "ready",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Could not save");
      setData((prev) =>
        prev ? { ...prev, listing: json.listing as Listing } : prev
      );
      setDraftDirty(false);
      setStatusMessage("Listing fields saved.");
      void load({ syncDraft: false });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function deleteThisListing() {
    const label =
      data?.listing.title ||
      `${PLATFORM_LABELS[(data?.listing.platform as Platform) || "mercari"]} draft`;
    const confirmed = window.confirm(
      `Delete “${label}”? Photos for this listing will be removed too.`
    );
    if (!confirmed) return;

    setDeletingListing(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Could not delete listing"
        );
      }
      window.location.replace("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete listing");
      setDeletingListing(false);
    }
  }

  async function markThisPosted() {
    if (!data) return;
    if (draftDirty) {
      const saved = await saveDraft();
      if (!saved) return;
    }
    setMarkingPosted(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "posted" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Could not mark as posted"
        );
      }
      setData((prev) =>
        prev ? { ...prev, listing: json.listing as Listing } : prev
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not mark as posted"
      );
    } finally {
      setMarkingPosted(false);
    }
  }

  async function changePhotoRole(photoId: string, role: PhotoRole) {
    const photo = data?.photos.find((p) => p.id === photoId);
    if (!photo) return;
    if (photo.role === role) {
      setChangeRolePhoto(null);
      return;
    }

    setChangingRole(true);
    setError(null);
    try {
      const res = await fetch(`/api/listings/${listingId}/photos/${photoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not change photo type"
        );
      }
      setChangeRolePhoto(null);
      setPreviewPhoto((prev) =>
        prev && prev.id === photoId
          ? { ...prev, role, ...(json.photo ?? {}) }
          : prev
      );
      setStatusMessage(`Changed to ${photoRoleLabel(role)}.`);
      await load({ syncDraft: false });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not change photo type"
      );
    } finally {
      setChangingRole(false);
    }
  }

  async function deletePhoto(photoId: string) {
    const confirmed = window.confirm("Delete this photo?");
    if (!confirmed) return;

    setDeletingPhotoId(photoId);
    setError(null);
    try {
      const res = await fetch(
        `/api/listings/${listingId}/photos/${photoId}`,
        { method: "DELETE" }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Could not delete photo"
        );
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              photos: prev.photos.filter((photo) => photo.id !== photoId),
            }
          : prev
      );
      setStatusMessage("Photo deleted.");
      await load({ syncDraft: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete photo");
    } finally {
      setDeletingPhotoId(null);
    }
  }

  async function handleAiBackgroundClick(photo: ListingPhotoWithUrl) {
    // Already have an AI version — use the Original/AI toggle, don't re-run.
    if (photo.processed_path) {
      return;
    }

    setError(null);
    setBgPhotoId(photo.id);
    setStatusMessage("Checking AI results…");
    try {
      const res = await fetch(
        `/api/listings/${listingId}/photos/${photo.id}/ai-background`
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not check AI results"
        );
      }
      const results = Array.isArray(json.results) ? json.results : [];
      if (results.length > 0) {
        setAiPickerPhoto(photo);
        setStatusMessage(null);
        return;
      }
      await runAiBackground(photo, { force: false });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start AI background"
      );
      setStatusMessage(null);
    } finally {
      setBgPhotoId(null);
    }
  }

  async function setAiBackgroundEnabled(
    photo: ListingPhotoWithUrl,
    enabled: boolean
  ) {
    if (!photo.processed_path) {
      if (enabled) {
        await handleAiBackgroundClick(photo);
      }
      return;
    }

    setBgPhotoId(photo.id);
    setError(null);
    setStatusMessage(enabled ? "Showing AI version…" : "Showing original…");
    try {
      const res = await fetch(
        `/api/listings/${listingId}/photos/${photo.id}/replace-background`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            replaceBackground: enabled,
            // Enabling with an existing clean file reuses it (no fal re-run).
            run: enabled,
            force: false,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not switch AI background"
        );
      }
      const nextPhoto = json.photo as ListingPhotoWithUrl;
      setData((prev) =>
        prev
          ? {
              ...prev,
              photos: prev.photos.map((p) =>
                p.id === nextPhoto.id ? nextPhoto : p
              ),
            }
          : prev
      );
      setStatusMessage(enabled ? "AI version on." : "Original on.");
      await load({ syncDraft: false });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not switch AI background"
      );
      setStatusMessage(null);
    } finally {
      setBgPhotoId(null);
    }
  }

  async function runAiBackground(
    photo: ListingPhotoWithUrl,
    opts?: { force?: boolean }
  ) {
    // New AI generations require a crop first once a version already exists.
    if (photo.processed_path) {
      setError(
        "This photo already has an AI version. Crop it first to make a new one."
      );
      setAiPickerPhoto(null);
      return;
    }

    const force = opts?.force === true;
    setBgPhotoId(photo.id);
    setError(null);
    setStatusMessage(
      isAdmin && cleanBgModelId
        ? `Running AI with ${
            FAL_BG_MODELS.find((m) => m.id === cleanBgModelId)?.label ??
            "selected model"
          }…`
        : "Cleaning background…"
    );
    try {
      const res = await fetch(
        `/api/listings/${listingId}/photos/${photo.id}/replace-background`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            replaceBackground: true,
            run: true,
            force,
            ...(isAdmin && cleanBgModelId ? { modelId: cleanBgModelId } : {}),
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not run AI background"
        );
      }
      const nextPhoto = json.photo as ListingPhotoWithUrl;
      setData((prev) =>
        prev
          ? {
              ...prev,
              photos: prev.photos.map((p) =>
                p.id === nextPhoto.id ? nextPhoto : p
              ),
            }
          : prev
      );
      setStatusMessage("AI background applied.");
      setAiPickerPhoto(null);
      await load({ syncDraft: false });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not run AI background"
      );
      setStatusMessage(null);
    } finally {
      setBgPhotoId(null);
    }
  }

  async function rateAiResult(
    resultId: string,
    rating: "up" | "down" | null
  ): Promise<"up" | "down" | null> {
    const res = await fetch("/api/admin/bg-debug/rate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resultId, rating }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof json.error === "string" ? json.error : "Could not save rating"
      );
    }
    return json.rating === "up" || json.rating === "down" ? json.rating : null;
  }

  async function runProcess() {
    if (!data?.photos.length) {
      setError("Add at least one photo first.");
      return;
    }

    setProcessing(true);
    setError(null);
    setStatusMessage("Filling listing fields…");
    try {
      const res = await fetch(`/api/listings/${listingId}/process`, {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string" ? json.error : "Processing failed"
        );
      }
      await load({ syncDraft: true });
      setStatusMessage(
        json.degraded
          ? json.draftMessage ?? "Filled a simple template — edit the fields."
          : "Listing fields filled — edit anything that looks off."
      );
    } catch (err) {
      setStatusMessage(null);
      setError(err instanceof Error ? err.message : "Processing failed");
    } finally {
      setProcessing(false);
    }
  }

  async function rewriteDescription() {
    const wasAiWritten = descriptionAiWritten;
    const hasDraft = description.trim().length > 0;
    setRewritingDescription(true);
    setError(null);
    setStatusMessage(
      hasDraft ? "Updating description…" : "Writing description…"
    );
    try {
      const priceNum = price.trim() === "" ? null : Number(price);
      const res = await fetch(
        `/api/listings/${listingId}/rewrite-description`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            price: Number.isFinite(priceNum) ? priceNum : null,
            description,
            structured_fields: fields,
            previous_structured_fields: descriptionFieldsSnapshot ?? undefined,
            save: false,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof json.error === "string"
            ? json.error
            : "Could not rewrite description"
        );
      }
      if (typeof json.description !== "string") {
        throw new Error("Could not rewrite description");
      }
      setDescription(json.description);
      setDescriptionAiWritten(true);
      setDescriptionFieldsSnapshot({ ...fields });
      setDraftDirty(true);
      setStatusMessage(
        json.degraded
          ? json.message ??
              (hasDraft
                ? "Couldn’t update with AI — left your draft unchanged."
                : "Filled a simple description — edit as needed.")
          : hasDraft
            ? "Description updated for your field changes. Review and save."
            : wasAiWritten
              ? "Description rewritten. Review and save."
              : "Description written. Review and save."
      );
    } catch (err) {
      setStatusMessage(null);
      setError(
        err instanceof Error ? err.message : "Could not rewrite description"
      );
    } finally {
      setRewritingDescription(false);
    }
  }

  async function openMarketplaceSell() {
    if (!data) return;
    setOpeningSell(true);
    setError(null);
    try {
      if (draftDirty) {
        const saved = await saveDraft();
        if (!saved) return;
      }

      try {
        const tokenRes = await fetch(`/api/listings/${listingId}/join-token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ purpose: "extension" }),
        });
        const tokenJson = await tokenRes.json().catch(() => ({}));
        if (tokenRes.ok && tokenJson.token) {
          await pairExtensionWithListing({
            token: String(tokenJson.token),
            listingId,
            joinCode: data.listing.join_code,
            openSidePanel: true,
          });
        }
      } catch {
        // Extension pairing is best-effort; still open the sell page.
      }

      const sellUrl =
        schema?.sellPageUrl ||
        SELL_PAGE_URLS[data.listing.platform as Platform];
      const opened = window.open(sellUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        throw new Error(
          "Couldn’t open a new tab. Allow pop-ups, then try again."
        );
      }

      setStatusMessage(
        `Opened ${PLATFORM_LABELS[data.listing.platform as Platform]}. Use the helper beside the sell form.`
      );

      try {
        const statusRes = await fetch(`/api/listings/${listingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "posting" }),
        });
        const statusJson = await statusRes.json().catch(() => ({}));
        if (statusRes.ok && statusJson.listing) {
          setData((prev) =>
            prev
              ? { ...prev, listing: statusJson.listing as Listing }
              : prev
          );
        }
      } catch {
        // Opening the sell page succeeded; posting status is best-effort.
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not open the sell page"
      );
    } finally {
      setOpeningSell(false);
    }
  }

  if (!data && !error) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 text-lg text-[var(--muted)]">
        Loading listing…
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <p className="text-lg text-red-800">{error}</p>
        <Link href="/app" className="mt-4 inline-block text-[var(--accent)]">
          Back to home
        </Link>
      </div>
    );
  }

  const { listing, photos } = data;
  const platform = listing.platform as Platform;
  const pageTitle = title.trim() || "Listing Draft";
  const identifyPhotos = photos.filter((p) => isIdentifyPhotoRole(p.role));
  const listingPhotos = photos.filter((p) => isPostingPhotoRole(p.role));
  const coverPhoto =
    listingPhotos.find((photo) => photo.role === "cover") ?? null;
  const photoAspect = PLATFORM_PHOTO_ASPECT[platform];
  const coverThumbSrc = coverPhoto
    ? photoThumbUrl(coverPhoto) ?? photoFullUrl(coverPhoto)
    : undefined;
  const jobStep = listingJobStep({
    status: listing.status,
    title,
    hasListingPhoto: listingPhotos.length > 0,
    closetMatch: Boolean(data.closetMatch),
    closetChecked: data.closetChecked,
  });
  const postedBanner = listingPostedBanner({
    platform,
    job: jobStep,
    closetChecked: data.closetChecked,
    closetStatusLabel: data.closetMatch
      ? closetStatusLabel(data.closetMatch.status)
      : null,
  });
  const fieldsAiBusy = processing || rewritingDescription || saving;
  const canFillFieldsWithAi = listingPhotos.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void onDesktopFilesSelected(e)}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_13.5rem]">
        <div className="flex min-w-0 flex-col gap-8">
          <header className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">
                {PLATFORM_LABELS[platform]} · {listingJobStepLabel(jobStep)}
              </p>
              <h1 className="font-[family-name:var(--font-brand)] text-4xl text-[var(--foreground)]">
                {pageTitle}
              </h1>
            </div>
          </header>

          {error ? (
            <p
              role="alert"
              className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800"
            >
              {error}
            </p>
          ) : null}

          {statusMessage ? (
            <p
              role="status"
              className="rounded-xl bg-[var(--accent-soft)] px-4 py-3 text-base text-[var(--accent)]"
            >
              {statusMessage}
            </p>
          ) : null}

          {postedBanner ? (
            <p className="rounded-xl bg-[var(--accent-soft)] px-4 py-3 text-base text-[var(--accent)]">
              {postedBanner}
            </p>
          ) : null}

      {isAdmin ? (
        <details className="rounded-xl border border-dashed border-[var(--border)] px-4 py-3">
          <summary className="cursor-pointer list-none text-sm font-semibold text-[var(--muted)] marker:content-none [&::-webkit-details-marker]:hidden">
            More
          </summary>
          <div className="mt-3 flex flex-col gap-3 border-t border-[var(--border)] pt-3">
            <a
              href={`/api/listings/${listingId}/photos/zip`}
              className="text-base font-semibold text-[var(--accent)]"
            >
              Download listing photos
            </a>
            <a
              href={`/app/admin/bg-lab?listingId=${encodeURIComponent(listingId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-base font-semibold text-[var(--accent)]"
            >
              Open AI Photo Lab →
            </a>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-[var(--foreground)]">
                AI model (admin)
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                <li>
                  <button
                    type="button"
                    onClick={() => chooseCleanBgModel("")}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                      !cleanBgModelId
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-white hover:bg-[var(--surface-muted)]"
                    }`}
                  >
                    <span className="font-semibold text-[var(--foreground)]">
                      Production default (hanger-safe)
                    </span>
                  </button>
                </li>
                {selectableCleanBgModels.map((model) => {
                  const selected = cleanBgModelId === model.id;
                  const ratings = bgModelRatingStats.get(model.id);
                  const cost = formatApproxCostCents(model.approxCost);
                  return (
                    <li key={model.id}>
                      <button
                        type="button"
                        onClick={() => chooseCleanBgModel(model.id)}
                        className={`flex w-full items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border)] bg-white hover:bg-[var(--surface-muted)]"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block font-semibold text-[var(--foreground)]">
                            {model.label}
                          </span>
                          <span className="mt-0.5 block text-xs text-[var(--muted)]">
                            {cost}
                          </span>
                        </span>
                        {ratings &&
                        (ratings.upCount > 0 || ratings.downCount > 0) ? (
                          <span
                            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold tabular-nums"
                            title="All-time totals for this model across every photo"
                          >
                            <span className="text-green-600">
                              +{ratings.upCount}
                            </span>
                            <span className="text-red-600">
                              −{ratings.downCount}
                            </span>
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </details>
      ) : null}

          <section className="flex flex-col gap-6">
            <h2 className="font-[family-name:var(--font-brand)] text-2xl">
              Photos ({photos.length})
            </h2>

            {movingPhotoId ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3">
                <p className="text-base font-semibold text-[var(--accent)]">
                  Moving photo — drop on another photo to reorder, or onto a
                  different section to move it
                </p>
                <button
                  type="button"
                  className="text-base font-semibold text-[var(--accent)] underline"
                  onClick={() => endPhotoDrag()}
                >
                  Cancel
                </button>
              </div>
            ) : null}

            <div className="space-y-3">
              <PhotoGroup
                title="Photos shoppers will see"
                photos={listingPhotos}
                addLabel={
                  listingPhotos.length === 0
                    ? platform === "poshmark"
                      ? "+ Cover shot"
                      : "+ Cover photo"
                    : "+ Add"
                }
                section="listing"
                photoAspect={PLATFORM_PHOTO_ASPECT[platform]}
                onAdd={() => {
                  if (listingPhotos.length === 0) {
                    pickFilesForRole("cover");
                    return;
                  }
                  setPickListingRole(true);
                }}
                onDelete={(photoId) => void deletePhoto(photoId)}
                onToggleCleanBackground={(photo) =>
                  void handleAiBackgroundClick(photo)
                }
                onSetAiBackground={(photo, enabled) =>
                  void setAiBackgroundEnabled(photo, enabled)
                }
                onPreview={setPreviewPhoto}
                onCrop={(photo) => setAdjustPhoto(photo)}
                onChangeRole={setChangeRolePhoto}
                onDropFiles={(files) => void uploadFilesToSection(files, "listing")}
                onDropPhoto={(photoId) =>
                  void movePhotoToSection(photoId, "listing")
                }
                onReorderPhoto={(draggedId, targetId, place) =>
                  void reorderPhotoInSection("listing", draggedId, targetId, place)
                }
                onBeginMove={(photoId) => beginPhotoDrag(photoId)}
                onCancelMove={endPhotoDrag}
                movingPhotoId={movingPhotoId}
                dragOver={dragOverSection === "listing"}
                onDragOverChange={(over) =>
                  setDragOverSection(over ? "listing" : null)
                }
                uploading={uploadingSection === "listing"}
                uploadProgress={
                  uploadingSection === "listing" ? uploadProgress : null
                }
                deletingPhotoId={deletingPhotoId}
                bgPhotoId={bgPhotoId}
                disabled={
                  uploading ||
                  Boolean(deletingPhotoId) ||
                  movingPhoto ||
                  adjustingAspect ||
                  changingRole
                }
                tone="listing"
              />
            </div>

            {pickListingRole ? (
              <PhotoRolePickerDialog
                title="Which listing photo?"
                roles={LISTING_ROLES}
                roleHint={(role) => roleCountLabel(photos, role)}
                disabled={uploading}
                onPick={(role) => pickFilesForRole(role)}
                onClose={() => setPickListingRole(false)}
              />
            ) : null}

            {changeRolePhoto ? (
              <PhotoRolePickerDialog
                title="Change photo type"
                roles={LISTING_ROLES}
                selectedRole={changeRolePhoto.role}
                roleHint={(role) => {
                  if (role === changeRolePhoto.role) return "Current";
                  return roleCountLabel(photos, role);
                }}
                disabled={changingRole}
                onPick={(role) => void changePhotoRole(changeRolePhoto.id, role)}
                onClose={() => {
                  if (!changingRole) setChangeRolePhoto(null);
                }}
              />
            ) : null}

            <details className="group rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-muted)]/50 open:border-solid">
              <summary className="cursor-pointer list-none px-4 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--muted)]">
                      Optional · brand & care tags
                    </p>
                    <p className="mt-0.5 hidden text-sm leading-relaxed text-[var(--muted)] group-open:block">
                      Stay off the listing unless you move them into listing
                      photos as Brand/Tag.
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-white/80 px-2 py-1 text-xs font-semibold text-[var(--muted)] ring-1 ring-[var(--border)]">
                    {identifyPhotos.length > 0
                      ? `${identifyPhotos.length} photo${identifyPhotos.length === 1 ? "" : "s"}`
                      : "Empty"}
                    <span className="ml-1 text-[var(--accent)] group-open:hidden">
                      · open
                    </span>
                    <span className="ml-1 hidden text-[var(--accent)] group-open:inline">
                      · close
                    </span>
                  </span>
                </div>
                {identifyPhotos.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5 group-open:hidden">
                    {identifyPhotos.map((photo) => {
                      const src = photoThumbUrl(photo);
                      return (
                        <div
                          key={photo.id}
                          className="h-12 w-12 overflow-hidden rounded-md bg-white ring-1 ring-[var(--border)]"
                        >
                          {src ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={src}
                              alt=""
                              className="h-full w-full object-cover"
                              draggable={false}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </summary>
              <div className="border-t border-[var(--border)] px-3 pb-3 pt-2">
                <PhotoGroup
                  title="Identification photos"
                  photos={identifyPhotos}
                  section="identify"
                  photoAspect={PLATFORM_PHOTO_ASPECT[platform]}
                  onAdd={() => pickFilesForRole("id_tag")}
                  onDelete={(photoId) => void deletePhoto(photoId)}
                  onPreview={setPreviewPhoto}
                  onDropFiles={(files) =>
                    void uploadFilesToSection(files, "identify")
                  }
                  onDropPhoto={(photoId) =>
                    void movePhotoToSection(photoId, "identify")
                  }
                  onReorderPhoto={(draggedId, targetId, place) =>
                    void reorderPhotoInSection(
                      "identify",
                      draggedId,
                      targetId,
                      place,
                    )
                  }
                  onBeginMove={(photoId) => beginPhotoDrag(photoId)}
                  onCancelMove={endPhotoDrag}
                  movingPhotoId={movingPhotoId}
                  dragOver={dragOverSection === "identify"}
                  onDragOverChange={(over) =>
                    setDragOverSection(over ? "identify" : null)
                  }
                  uploading={uploadingSection === "identify"}
                  uploadProgress={
                    uploadingSection === "identify" ? uploadProgress : null
                  }
                  deletingPhotoId={deletingPhotoId}
                  disabled={
                    uploading || Boolean(deletingPhotoId) || movingPhoto
                  }
                  tone="private"
                  compact
                />
              </div>
            </details>
          </section>

          <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-5">
            <h2 className="font-[family-name:var(--font-brand)] text-xl sm:text-2xl">
              {PLATFORM_LABELS[platform]} listing fields
            </h2>

            <BigButton
              disabled={fieldsAiBusy || !canFillFieldsWithAi}
              onClick={() => void runProcess()}
            >
              {processing ? "Working…" : "Fill listing fields with AI"}
              {!processing ? (
                <AiGlyph className="h-3.5 w-3.5 text-white" />
              ) : null}
            </BigButton>
            {processing ? (
              <p className="text-sm text-[var(--muted)]" role="status">
                Listing fields are locked until this finishes.
              </p>
            ) : !canFillFieldsWithAi ? (
              <p className="text-sm text-[var(--muted)]">
                Needs at least one photo first.
              </p>
            ) : null}

            {schema ? (
              <ListingSchemaForm
                schema={schema}
                title={title}
                description={description}
                price={price}
                fields={fields}
                onTitleChange={(value) => {
                  setTitle(value);
                  setDraftDirty(true);
                }}
                onDescriptionChange={(value) => {
                  setDescription(value);
                  setDraftDirty(true);
                }}
                onPriceChange={(value) => {
                  setPrice(value);
                  setDraftDirty(true);
                }}
                onFieldsChange={(next) => {
                  setFields(next);
                  setDraftDirty(true);
                }}
                onRewriteDescription={() => void rewriteDescription()}
                rewritingDescription={rewritingDescription}
                descriptionAiDisabled={processing || saving}
                descriptionAiWritten={descriptionAiWritten}
                fieldsDisabled={processing}
                onSubmit={(e) => void saveDraft(e)}
                footer={
                  <div className="flex flex-col gap-3 pt-1">
                    <BigButton
                      type="submit"
                      disabled={
                        saving ||
                        processing ||
                        rewritingDescription ||
                        !draftDirty ||
                        listingDescriptionOverLimit(platform, description)
                      }
                    >
                      {saving ? "Saving…" : "Save changes"}
                    </BigButton>
                    {listingJobCanOpenMarketplace(jobStep) ? (
                      <BigButton
                        type="button"
                        variant="secondary"
                        disabled={
                          saving ||
                          processing ||
                          rewritingDescription ||
                          openingSell
                        }
                        onClick={() => void openMarketplaceSell()}
                      >
                        {openingSell
                          ? "Opening…"
                          : `Open ${PLATFORM_LABELS[platform]}`}
                      </BigButton>
                    ) : null}
                    {listingJobCanMarkPosted(jobStep, data.closetChecked) ? (
                      <BigButton
                        type="button"
                        variant="ghost"
                        disabled={markingPosted || saving}
                        onClick={() => void markThisPosted()}
                      >
                        {markingPosted ? "Saving…" : "Mark as posted"}
                      </BigButton>
                    ) : null}
                  </div>
                }
              />
            ) : (
              <p className="text-base text-[var(--muted)]">Loading fields…</p>
            )}
          </section>

          <div className="border-t border-[var(--border)] pt-6">
            <button
              type="button"
              disabled={deletingListing || saving || processing}
              aria-label={`Delete ${
                title.trim() || `${PLATFORM_LABELS[platform]} draft`
              }`}
              onClick={() => void deleteThisListing()}
              className="touch-target text-left text-base font-semibold text-[var(--danger)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {deletingListing ? "Deleting…" : "Delete this listing"}
            </button>
          </div>
        </div>

        <aside className="order-first sticky top-[var(--admin-bar-height)] z-10 flex flex-col gap-3 bg-[var(--background)] py-1 lg:order-none">
          <Link
            href="/app"
            prefetch={false}
            className="touch-target inline-flex items-center justify-center self-stretch rounded-xl border border-[var(--border)] bg-white px-4 text-base font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            ← All listings
          </Link>
          {joinUrl ? (
            <QrPanel
              compact
              value={joinUrl}
              title="Phone Companion"
              hint="Scan with your phone"
              code={listing.join_code}
            />
          ) : (
            <div className="rounded-xl border border-[var(--border)] bg-white p-3 text-center text-sm text-[var(--muted)]">
              Preparing QR…
            </div>
          )}
          {coverPhoto && coverThumbSrc ? (
            <button
              type="button"
              onClick={() => setPreviewPhoto(coverPhoto)}
              className="w-full overflow-hidden rounded-xl bg-white text-left ring-1 ring-[var(--border)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
              aria-label="Cover photo"
            >
              <div
                className="w-full bg-[var(--surface-muted)]"
                style={{
                  aspectRatio: `${photoAspect.width} / ${photoAspect.height}`,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverThumbSrc}
                  alt={photoRoleLabel(coverPhoto.role)}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                  onError={(e) => {
                    const full = photoFullUrl(coverPhoto);
                    if (full && e.currentTarget.src !== full) {
                      e.currentTarget.src = full;
                    }
                  }}
                />
              </div>
            </button>
          ) : null}
        </aside>
      </div>

      {previewPhoto ? (
        <PhotoLightbox
          photo={previewPhoto}
          canAdjustAspect={isPostingPhotoRole(previewPhoto.role)}
          canChangeRole={isPostingPhotoRole(previewPhoto.role)}
          onClose={() => setPreviewPhoto(null)}
          onAdjustAspect={() => {
            setAdjustPhoto(previewPhoto);
            setPreviewPhoto(null);
          }}
          onChangeRole={() => {
            setChangeRolePhoto(previewPhoto);
            setPreviewPhoto(null);
          }}
        />
      ) : null}

      {cropRequest && data ? (
        <PhotoAspectCrop
          file={cropRequest.file}
          aspect={PLATFORM_PHOTO_ASPECT[data.listing.platform]}
          platformLabel={PLATFORM_LABELS[data.listing.platform]}
          cancelLabel="Skip this photo"
          onConfirm={(cropped) => {
            cropRequest.resolve(cropped);
            setCropRequest(null);
          }}
          onCancel={() => {
            cropRequest.resolve(null);
            setCropRequest(null);
          }}
        />
      ) : null}

      {adjustPhoto && data ? (
        <PhotoAspectCrop
          imageUrl={adjustPhoto.signedUrl}
          fileName={`${adjustPhoto.role}.jpg`}
          aspect={PLATFORM_PHOTO_ASPECT[data.listing.platform]}
          platformLabel={PLATFORM_LABELS[data.listing.platform]}
          cancelLabel="Cancel"
          onConfirm={async (cropped) => {
            setAdjustingAspect(true);
            setError(null);
            try {
              const body = new FormData();
              body.append("photo", cropped);
              const res = await fetch(
                `/api/listings/${listingId}/photos/${adjustPhoto.id}`,
                { method: "PUT", body }
              );
              const json = await res.json().catch(() => ({}));
              if (!res.ok) {
                throw new Error(
                  typeof json.error === "string"
                    ? json.error
                    : "Could not update photo"
                );
              }
              setAdjustPhoto(null);
              setStatusMessage("Photo cropped.");
              await load({ syncDraft: false });
            } finally {
              setAdjustingAspect(false);
            }
          }}
          onCancel={() => {
            if (!adjustingAspect) setAdjustPhoto(null);
          }}
        />
      ) : null}

      {aiPickerPhoto ? (
        <AiPhotoBackgroundPicker
          listingId={listingId}
          photo={aiPickerPhoto}
          isAdmin={isAdmin}
          busy={bgPhotoId === aiPickerPhoto.id}
          onClose={() => setAiPickerPhoto(null)}
          onApplied={(nextPhoto) => {
            setData((prev) =>
              prev
                ? {
                    ...prev,
                    photos: prev.photos.map((p) =>
                      p.id === nextPhoto.id ? nextPhoto : p
                    ),
                  }
                : prev
            );
            setAiPickerPhoto(null);
            setStatusMessage("AI background applied.");
            void load({ syncDraft: false });
          }}
          onRunNew={
            aiPickerPhoto.processed_path
              ? undefined
              : () => {
                  const photo = aiPickerPhoto;
                  void runAiBackground(photo, { force: true });
                }
          }
          onRate={isAdmin ? rateAiResult : undefined}
        />
      ) : null}

      {tweakOpen && schema ? (
        <ListingTweakDialog
          platform={platform}
          schema={schema}
          title={title}
          description={description}
          price={price}
          fields={fields}
          onTitleChange={(value) => {
            setTitle(value);
            setDraftDirty(true);
          }}
          onDescriptionChange={(value) => {
            setDescription(value);
            setDraftDirty(true);
          }}
          onPriceChange={(value) => {
            setPrice(value);
            setDraftDirty(true);
          }}
          onFieldsChange={(next) => {
            setFields(next);
            setDraftDirty(true);
          }}
          onRewriteDescription={() => void rewriteDescription()}
          rewritingDescription={rewritingDescription}
          descriptionAiDisabled={processing || saving}
          descriptionAiWritten={descriptionAiWritten}
          fieldsDisabled={processing}
          saving={saving}
          draftDirty={draftDirty}
          onSubmit={(e) => void saveDraft(e)}
          onClose={closeTweak}
          footerExtra={
            searchParams.get("popup") === "1" ? (
              <p className="text-sm text-[var(--muted)]">
                Save, close this window, then tap{" "}
                <strong>Refresh listing</strong> in the Chrome helper.
              </p>
            ) : (
              <p className="text-sm text-[var(--muted)]">
                After saving, tap <strong>Refresh listing</strong> in the Chrome
                helper.
              </p>
            )
          }
        />
      ) : null}
    </div>
  );
}

function PhotoGroup({
  title,
  badge,
  description,
  photos,
  empty,
  addLabel = "+ Add",
  section,
  photoAspect,
  onAdd,
  onDelete,
  onUseInListing,
  onToggleCleanBackground,
  onSetAiBackground,
  onPreview,
  onCrop,
  onChangeRole,
  onDropFiles,
  onDropPhoto,
  onReorderPhoto,
  onBeginMove,
  onCancelMove,
  movingPhotoId,
  dragOver,
  onDragOverChange,
  uploading = false,
  uploadProgress = null,
  deletingPhotoId,
  bgPhotoId,
  disabled,
  tone = "listing",
  compact = false,
}: {
  title: string;
  badge?: string;
  description?: string;
  photos: ListingPhotoWithUrl[];
  empty?: string;
  addLabel?: string;
  section: PhotoSection;
  photoAspect: PhotoAspectGuide;
  onAdd: () => void;
  onDelete: (photoId: string) => void;
  onUseInListing?: (photoId: string) => void;
  onToggleCleanBackground?: (photo: ListingPhotoWithUrl) => void;
  onSetAiBackground?: (
    photo: ListingPhotoWithUrl,
    enabled: boolean
  ) => void;
  onPreview: (photo: ListingPhotoWithUrl) => void;
  onCrop?: (photo: ListingPhotoWithUrl) => void;
  onChangeRole?: (photo: ListingPhotoWithUrl) => void;
  onDropFiles: (files: File[]) => void;
  onDropPhoto: (photoId: string) => void;
  onReorderPhoto: (
    draggedId: string,
    targetId: string,
    place: "before" | "after"
  ) => void;
  onBeginMove: (photoId: string) => void;
  onCancelMove: () => void;
  movingPhotoId?: string | null;
  dragOver?: boolean;
  onDragOverChange: (over: boolean) => void;
  uploading?: boolean;
  uploadProgress?: { done: number; total: number } | null;
  deletingPhotoId?: string | null;
  bgPhotoId?: string | null;
  disabled?: boolean;
  tone?: "private" | "listing";
  compact?: boolean;
}) {
  const badgeClass =
    tone === "private"
      ? "bg-amber-50 text-amber-950"
      : "bg-[var(--accent-soft)] text-[var(--accent)]";
  const moveArmed = Boolean(movingPhotoId);
  const isDropTarget = dragOver || (moveArmed && !disabled);
  const pendingSlots =
    uploading && uploadProgress
      ? Math.max(0, uploadProgress.total - uploadProgress.done)
      : 0;
  const uploadLabel =
    uploadProgress && uploadProgress.total > 1
      ? `Uploading ${Math.min(uploadProgress.done + 1, uploadProgress.total)} of ${uploadProgress.total}…`
      : "Uploading…";

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (disabled) return;
    const hasFiles = Array.from(e.dataTransfer.types).includes("Files");
    const hasPhoto = isPhotoDrag(e.dataTransfer, moveArmed);
    if (!hasFiles && !hasPhoto) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = hasFiles ? "copy" : "move";
    onDragOverChange(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    onDragOverChange(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    onDragOverChange(false);
    if (disabled) return;

    // Tile drops handle reorder; don't treat them as section moves.
    const onPhotoTile = (e.target as HTMLElement | null)?.closest?.(
      "[data-photo-tile]"
    );
    if (onPhotoTile) return;

    const photoId = readDraggedPhotoId(e.dataTransfer) || movingPhotoId || "";
    const files = imageFilesFromDataTransfer(e.dataTransfer);

    if (photoId) {
      onDropPhoto(photoId);
      return;
    }
    if (files.length > 0) {
      onDropFiles(files);
    }
  }

  function handleSectionActivate() {
    if (disabled || !movingPhotoId) return;
    onDropPhoto(movingPhotoId);
  }

  return (
    <div
      role="region"
      aria-label={title}
      aria-busy={uploading || undefined}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={moveArmed ? handleSectionActivate : undefined}
      className={`relative rounded-2xl border p-4 transition ${
        uploading
          ? "border-[var(--accent)] bg-[var(--accent-soft)]/50 ring-2 ring-[var(--accent)]/50"
          : isDropTarget
            ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]"
            : compact
              ? "border-transparent bg-transparent p-0"
              : tone === "private"
                ? "border-amber-200/80 bg-amber-50/40"
                : "border-[var(--border)] bg-white"
      } ${moveArmed ? "cursor-pointer" : ""}`}
    >
      {uploading ? (
        <div
          className="mb-3 flex items-center gap-2 rounded-xl bg-white/90 px-3 py-2 text-sm font-semibold text-[var(--foreground)] shadow-sm ring-1 ring-[var(--accent)]/30"
          aria-live="polite"
        >
          <span
            className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-[var(--accent-soft)] border-t-[var(--accent)]"
            aria-hidden
          />
          {uploadLabel}
        </div>
      ) : null}
      {!compact ? (
        <div className="mb-2 space-y-1">
          <h3 className="text-lg font-semibold text-[var(--foreground)]">
            {title}
          </h3>
          {badge ? (
            <p
              className={`inline-block rounded-md px-2 py-1 text-xs font-semibold uppercase tracking-wide ${badgeClass}`}
            >
              {badge}
            </p>
          ) : null}
          {description ? (
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              {description}
            </p>
          ) : null}
          {moveArmed && !uploading ? (
            <p className="text-xs text-[var(--muted)]">
              Tap or drop here to move the photo
            </p>
          ) : null}
        </div>
      ) : description && !uploading ? (
        <p className="mb-2 text-xs text-[var(--muted)]">{description}</p>
      ) : null}
      {photos.length === 0 && !uploading && empty ? (
        <p className="text-sm text-[var(--muted)]">{empty}</p>
      ) : photos.length > 0 || uploading ? (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {photos.map((photo) => (
            <PhotoTile
              key={photo.id}
              photo={photo}
              photoAspect={photoAspect}
              deleting={deletingPhotoId === photo.id}
              cleaningBg={bgPhotoId === photo.id}
              moving={movingPhotoId === photo.id}
              movingPhotoId={movingPhotoId ?? null}
              moveArmed={moveArmed}
              disabled={disabled || bgPhotoId === photo.id}
              onPreview={() => onPreview(photo)}
              onChangeRole={
                onChangeRole ? () => onChangeRole(photo) : undefined
              }
              onUseInListing={
                onUseInListing
                  ? () => onUseInListing(photo.id)
                  : undefined
              }
              onToggleCleanBackground={
                onToggleCleanBackground
                  ? () => onToggleCleanBackground(photo)
                  : undefined
              }
              onSetAiBackground={
                onSetAiBackground
                  ? (enabled) => onSetAiBackground(photo, enabled)
                  : undefined
              }
              onCrop={onCrop ? () => onCrop(photo) : undefined}
              onDelete={() => onDelete(photo.id)}
              onBeginMove={() => onBeginMove(photo.id)}
              onCancelMove={onCancelMove}
              onReorder={(draggedId, place) =>
                onReorderPhoto(draggedId, photo.id, place)
              }
            />
          ))}
          {Array.from({ length: Math.max(pendingSlots, uploading ? 1 : 0) }, (_, i) => (
            <li key={`upload-slot-${i}`} aria-hidden>
              <div
                className="relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-dashed border-[var(--accent)]/60 bg-[var(--accent-soft)]/70"
                style={{
                  aspectRatio: `${photoAspect.width} / ${photoAspect.height}`,
                }}
              >
                <div className="absolute inset-0 animate-pulse bg-[var(--accent)]/10" />
                <span className="relative h-7 w-7 animate-spin rounded-full border-[3px] border-white border-t-[var(--accent)]" />
              </div>
            </li>
          ))}
          <li onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={disabled}
              onClick={onAdd}
              className="flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-muted)] text-base font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
              style={{
                aspectRatio: `${photoAspect.width} / ${photoAspect.height}`,
              }}
            >
              {addLabel}
            </button>
          </li>
        </ul>
      ) : null}
      {photos.length === 0 && !uploading ? (
        <button
          type="button"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            onAdd();
          }}
          className="mt-3 flex min-h-28 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-[var(--border)] bg-white text-base font-semibold text-[var(--accent)] hover:border-[var(--accent)] disabled:opacity-50"
        >
          {addLabel}
        </button>
      ) : null}
      {/* section id kept for debugging / a11y context */}
      <span className="sr-only">{section}</span>
    </div>
  );
}

function PhotoTile({
  photo,
  photoAspect,
  deleting,
  cleaningBg,
  moving,
  movingPhotoId,
  moveArmed,
  disabled,
  onPreview,
  onChangeRole,
  onUseInListing,
  onToggleCleanBackground,
  onSetAiBackground,
  onCrop,
  onDelete,
  onBeginMove,
  onCancelMove,
  onReorder,
}: {
  photo: ListingPhotoWithUrl;
  photoAspect: PhotoAspectGuide;
  deleting: boolean;
  cleaningBg?: boolean;
  moving: boolean;
  movingPhotoId: string | null;
  moveArmed: boolean;
  disabled?: boolean;
  onPreview: () => void;
  onChangeRole?: () => void;
  onUseInListing?: () => void;
  onToggleCleanBackground?: () => void;
  onSetAiBackground?: (enabled: boolean) => void;
  onCrop?: () => void;
  onDelete: () => void;
  onBeginMove: () => void;
  onCancelMove: () => void;
  onReorder: (draggedId: string, place: "before" | "after") => void;
}) {
  const longPressTimer = useRef<number | null>(null);
  const longPressTriggered = useRef(false);
  const [draggable, setDraggable] = useState(true);
  const [dropEdge, setDropEdge] = useState<"before" | "after" | null>(null);

  function clearLongPress() {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLLIElement>) {
    if (disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    longPressTriggered.current = false;
    clearLongPress();
    // Touch needs a long-press to arm move / reorder mode.
    if (e.pointerType !== "mouse") {
      setDraggable(false);
      longPressTimer.current = window.setTimeout(() => {
        longPressTriggered.current = true;
        setDraggable(true);
        onBeginMove();
        try {
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate(12);
          }
        } catch {
          /* ignore */
        }
      }, LONG_PRESS_MS);
    }
  }

  function handlePointerUp() {
    clearLongPress();
  }

  function handlePointerCancel() {
    clearLongPress();
  }

  function handleDragStart(e: DragEvent<HTMLLIElement>) {
    if (disabled) {
      e.preventDefault();
      return;
    }
    // Sync id first so drop targets work before React re-renders.
    activePhotoDragId = photo.id;
    e.dataTransfer.setData(PHOTO_DND_TYPE, photo.id);
    e.dataTransfer.setData("text/plain", photo.id);
    e.dataTransfer.effectAllowed = "move";
    // Don't open the move banner on desktop drag — layout shift cancels DnD.
  }

  function handleDragEnd() {
    setDropEdge(null);
    setDraggable(true);
    activePhotoDragId = null;
    onCancelMove();
  }

  function edgeFromEvent(e: { clientX: number; currentTarget: Element }) {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientX < rect.left + rect.width / 2 ? "before" : "after";
  }

  function handleTileDragOver(e: DragEvent<HTMLLIElement>) {
    if (disabled || moving) return;
    if (!isPhotoDrag(e.dataTransfer, moveArmed)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropEdge(edgeFromEvent(e));
  }

  function handleTileDragLeave(e: DragEvent<HTMLLIElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setDropEdge(null);
  }

  function handleTileDrop(e: DragEvent<HTMLLIElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || moving) return;
    const draggedId =
      readDraggedPhotoId(e.dataTransfer) || movingPhotoId || "";
    const place = dropEdge || edgeFromEvent(e);
    setDropEdge(null);
    if (!draggedId || draggedId === photo.id) return;
    onReorder(draggedId, place);
  }

  const thumbSrc = photoThumbUrl(photo);

  return (
    <li
      data-photo-tile={photo.id}
      draggable={!disabled && draggable}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragOver={handleTileDragOver}
      onDragLeave={handleTileDragLeave}
      onDrop={handleTileDrop}
      onClick={(e) => {
        if (moving) {
          e.stopPropagation();
          if (longPressTriggered.current) {
            longPressTriggered.current = false;
          }
          return;
        }
        if (longPressTriggered.current) {
          e.stopPropagation();
          longPressTriggered.current = false;
          return;
        }
        if (moveArmed && movingPhotoId && movingPhotoId !== photo.id) {
          e.stopPropagation();
          onReorder(movingPhotoId, "before");
          return;
        }
        if (moveArmed) {
          return;
        }
        e.stopPropagation();
        onPreview();
      }}
      className={`relative overflow-hidden rounded-xl ring-1 select-none ${
        moving
          ? "ring-2 ring-[var(--accent)]"
          : dropEdge
            ? "ring-2 ring-[var(--accent)]"
            : "ring-[var(--border)]"
      } ${moving ? "opacity-80" : ""} ${disabled && !cleaningBg ? "opacity-60" : ""} ${
        cleaningBg
          ? "pointer-events-none"
          : disabled
            ? ""
            : "cursor-grab active:cursor-grabbing"
      }`}
      style={{ touchAction: "manipulation" }}
      title="Drag to reorder · tap to open"
      aria-busy={cleaningBg || undefined}
    >
      {dropEdge === "before" ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-2 left-0 z-10 w-1 -translate-x-1/2 -ml-1.5 rounded-full bg-[var(--accent)]"
        />
      ) : null}
      {dropEdge === "after" ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-2 right-0 z-10 w-1 translate-x-1/2 -mr-1.5 rounded-full bg-[var(--accent)]"
        />
      ) : null}
      <div
        className="w-full bg-[var(--surface-muted)]"
        style={{
          aspectRatio: `${photoAspect.width} / ${photoAspect.height}`,
        }}
      >
        {thumbSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbSrc}
            alt={photoRoleLabel(photo.role)}
            loading="lazy"
            decoding="async"
            className="pointer-events-none h-full w-full object-contain"
            draggable={false}
            onError={(e) => {
              const full = photoFullUrl(photo);
              if (full && e.currentTarget.src !== full) {
                e.currentTarget.src = full;
              }
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Photo
          </div>
        )}
      </div>
      {cleaningBg ? (
        <div
          className="absolute inset-0 z-20 flex items-center justify-center bg-white/65 backdrop-blur-[1px]"
          aria-hidden
        >
          <span className="rounded-md bg-white/90 px-2 py-1 text-sm font-semibold text-[var(--foreground)] shadow-sm">
            Working…
          </span>
        </div>
      ) : null}
      <div
        className="bg-white px-2 py-2"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col gap-1.5">
          {onChangeRole ? (
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onChangeRole();
              }}
              className="w-full text-left text-sm font-semibold leading-tight text-[var(--foreground)] underline decoration-[var(--border)] underline-offset-2 transition hover:text-[var(--accent)] hover:decoration-[var(--accent)] disabled:opacity-50"
              title="Change photo type"
              aria-label={`Change type for ${photoRoleLabel(photo.role)} photo`}
            >
              {photoRoleLabel(photo.role)}
              {moving ? " · moving" : ""}
            </button>
          ) : (
            <p className="text-sm leading-tight text-[var(--muted)]">
              {photoRoleLabel(photo.role)}
              {moving ? " · moving" : ""}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1">
            {onUseInListing ? (
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onUseInListing();
                }}
                className="shrink-0 rounded-md border border-[var(--accent)] bg-transparent px-1.5 py-1 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent-soft)] disabled:opacity-50"
              >
                Use in listing
              </button>
            ) : null}
            {photo.processed_path && onSetAiBackground ? (
              <div
                role="group"
                aria-label="Original or cleaned photo"
                className="inline-flex h-8 shrink-0 overflow-hidden rounded-md border border-[var(--border)]"
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (photo.replace_background) onSetAiBackground(false);
                  }}
                  aria-pressed={!photo.replace_background}
                  aria-label="Show original"
                  title="Show original"
                  className={`inline-flex h-8 w-8 items-center justify-center transition disabled:opacity-50 ${
                    !photo.replace_background
                      ? "bg-[var(--foreground)] text-white"
                      : "bg-transparent text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <OriginalPhotoIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!photo.replace_background) onSetAiBackground(true);
                  }}
                  aria-pressed={Boolean(photo.replace_background)}
                  aria-label="Show cleaned"
                  title="Show cleaned"
                  className={`inline-flex h-8 w-8 items-center justify-center border-l border-[var(--border)] transition disabled:opacity-50 ${
                    photo.replace_background
                      ? "bg-[var(--accent)] text-white"
                      : "bg-transparent text-[var(--muted)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <AiGlyph className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : onToggleCleanBackground ? (
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCleanBackground();
                }}
                title="Clean background"
                aria-label="Clean background"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border)] px-2 text-sm font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <AiGlyph className="h-3.5 w-3.5" />
                {cleaningBg ? "Cleaning…" : "Clean"}
              </button>
            ) : null}
            {onCrop ? (
              <button
                type="button"
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  onCrop();
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--foreground)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
                aria-label={`Crop ${photoRoleLabel(photo.role)} photo`}
                title="Crop"
              >
                <CropIcon className="h-4 w-4" />
              </button>
            ) : null}
            <button
              type="button"
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--danger)] hover:bg-red-50 disabled:opacity-50"
              aria-label={`Delete ${photoRoleLabel(photo.role)} photo`}
              title="Delete photo"
            >
              {deleting ? (
                <span className="text-sm font-semibold">…</span>
              ) : (
                <TrashIcon className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}

function PhotoRolePickerDialog({
  title,
  description,
  roles,
  roleHint,
  selectedRole,
  disabled,
  onPick,
  onClose,
}: {
  title: string;
  description?: string;
  roles: PhotoRole[];
  roleHint: (role: PhotoRole) => string | null;
  selectedRole?: PhotoRole;
  disabled?: boolean;
  onPick: (role: PhotoRole) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !disabled) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [disabled, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-role-picker-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!disabled) onClose();
      }}
    >
      <div
        className="ra-focus-pop w-full max-w-lg rounded-2xl border-2 border-[var(--accent)] bg-[var(--surface)] p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="photo-role-picker-title"
          className="font-[family-name:var(--font-brand)] text-3xl text-[var(--foreground)]"
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-2 text-base text-[var(--muted)]">{description}</p>
        ) : null}

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {roles.map((role) => {
            const hint = roleHint(role);
            const selected = selectedRole === role;
            return (
              <button
                key={role}
                type="button"
                disabled={disabled}
                aria-pressed={selectedRole ? selected : undefined}
                onClick={() => onPick(role)}
                className={`touch-target rounded-xl border-2 px-4 py-3 text-left text-base font-semibold transition disabled:opacity-50 ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--foreground)]"
                    : "border-[var(--border)] bg-white text-[var(--foreground)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]"
                }`}
              >
                {photoRoleLabel(role)}
                {hint ? (
                  <span className="mt-1 block text-sm font-normal text-[var(--muted)]">
                    {hint}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={disabled}
          className="mt-5 touch-target w-full rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-base font-semibold text-[var(--muted)] disabled:opacity-50"
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

function OriginalPhotoIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-4.5-4.5L9 18" />
    </svg>
  );
}

function CropIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M18 22V8a2 2 0 0 0-2-2H2" />
    </svg>
  );
}

function TrashIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

function PhotoLightbox({
  photo,
  onClose,
  canAdjustAspect = false,
  onAdjustAspect,
  canChangeRole = false,
  onChangeRole,
}: {
  photo: ListingPhotoWithUrl;
  onClose: () => void;
  canAdjustAspect?: boolean;
  onAdjustAspect?: () => void;
  canChangeRole?: boolean;
  onChangeRole?: () => void;
}) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const src = photoFullUrl(photo);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${photoRoleLabel(photo.role)} photo preview`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-4 touch-target rounded-xl bg-white/95 px-4 text-base font-semibold text-[var(--foreground)]"
      >
        Close
      </button>
      <div
        className="flex max-h-full max-w-full flex-col items-center gap-3"
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={photoRoleLabel(photo.role)}
          className="max-h-[min(85vh,900px)] max-w-[min(96vw,900px)] rounded-lg object-contain shadow-2xl"
        />
        <div className="flex flex-wrap items-center justify-center gap-2">
          {canChangeRole && onChangeRole ? (
            <button
              type="button"
              onClick={onChangeRole}
              className="rounded-lg bg-white/95 px-3 py-1 text-sm font-semibold text-[var(--foreground)]"
              title="Change photo type"
            >
              {photoRoleLabel(photo.role)}
            </button>
          ) : (
            <p className="rounded-lg bg-black/50 px-3 py-1 text-sm font-medium text-white">
              {photoRoleLabel(photo.role)}
            </p>
          )}
          {canAdjustAspect && onAdjustAspect ? (
            <button
              type="button"
              onClick={onAdjustAspect}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1 text-sm font-semibold text-[var(--foreground)]"
            >
              <CropIcon className="h-3.5 w-3.5" />
              Crop
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
