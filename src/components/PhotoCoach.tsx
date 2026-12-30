"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BigButton } from "@/components/BigButton";
import { CameraCapture } from "@/components/CameraCapture";
import { StepProgress } from "@/components/StepProgress";
import {
  getPhotoSteps,
  PLATFORM_LABELS,
  PLATFORM_PHOTO_ASPECT,
  photoRoleLabel,
} from "@/lib/platforms";
import { jpegBlobForUpload } from "@/lib/photo-aspect";
import {
  isIdentifyPhotoRole,
  type Listing,
  type ListingPhotoWithUrl,
  type PhotoRole,
  type Platform,
} from "@/lib/types";

type PhotoCoachProps = {
  listing: Listing;
  initialPhotos: ListingPhotoWithUrl[];
};

export function PhotoCoach({ listing, initialPhotos }: PhotoCoachProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const platform = listing.platform as Platform;
  const steps = getPhotoSteps(platform);
  const aspect = PLATFORM_PHOTO_ASPECT[platform];
  const sectionParam = searchParams.get("section");
  const startStep = (() => {
    if (
      sectionParam === "identify" ||
      sectionParam === "inventory" ||
      sectionParam === "listing"
    ) {
      const idx = steps.findIndex((s) => s.purpose === sectionParam);
      return idx >= 0 ? idx : 0;
    }
    return Math.min(Math.max(listing.photo_step, 0), steps.length);
  })();
  const [photos, setPhotos] = useState(initialPhotos);
  const [stepIndex, setStepIndex] = useState(startStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [joinOnly, setJoinOnly] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const phoneMode = searchParams.get("phone") === "1" || joinOnly;

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/status")
      .then((res) => res.json())
      .then((json: { joinOnly?: boolean }) => {
        if (!cancelled && json.joinOnly) setJoinOnly(true);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const done = stepIndex >= steps.length;
  const step = done ? null : steps[stepIndex]!;
  const currentRolePhotos = step
    ? photos.filter((p) => {
        if (step.purpose === "identify") {
          return isIdentifyPhotoRole(p.role);
        }
        return p.role === step.role;
      })
    : [];

  async function uploadBlob(blob: Blob, role: PhotoRole) {
    setBusy(true);
    setError(null);
    try {
      const prepared = await jpegBlobForUpload(blob);
      const body = new FormData();
      body.append(
        "photo",
        new File([prepared], `${role}.jpg`, { type: "image/jpeg" })
      );
      body.append("role", role);

      const res = await fetch(`/api/listings/${listing.id}/photos`, {
        method: "POST",
        body,
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        photo?: ListingPhotoWithUrl;
      };
      if (!res.ok) {
        throw new Error(
          res.status === 413
            ? "That photo is too large. Try taking it in the app instead of picking from the library."
            : (data.error ?? "Couldn’t upload photo. Try again.")
        );
      }
      if (!data.photo) {
        throw new Error("Couldn’t upload photo. Try again.");
      }
      const uploaded = data.photo;

      setPhotos((prev) => [...prev, uploaded]);
      setPreview(uploaded.signedUrl ?? URL.createObjectURL(blob));
      setPendingDeleteId(null);
      setCameraOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t upload photo. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function persistStep(next: number) {
    void fetch(`/api/listings/${listing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photo_step: next }),
    }).catch(() => {
      /* phone join sessions may not own the listing */
    });
  }

  function finishCoach() {
    setPreview(null);
    setPendingDeleteId(null);
    setCameraOpen(false);
    setStepIndex(steps.length);
    persistStep(steps.length);
  }

  function goNext() {
    setPreview(null);
    setPendingDeleteId(null);
    const next = stepIndex + 1;
    if (next >= steps.length) {
      finishCoach();
      return;
    }
    setStepIndex(next);
    persistStep(next);
  }

  function goBack() {
    if (stepIndex <= 0) return;
    setPreview(null);
    setPendingDeleteId(null);
    setCameraOpen(false);
    const prev = stepIndex - 1;
    setStepIndex(prev);
    persistStep(prev);
  }

  function takeMorePhotos() {
    setPreview(null);
    setPendingDeleteId(null);
    setStepIndex(0);
    persistStep(0);
  }

  async function deletePhoto(photo: ListingPhotoWithUrl) {
    setDeletingId(photo.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/listings/${listing.id}/photos/${photo.id}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Could not delete photo"
        );
      }
      setPhotos((prev) => prev.filter((item) => item.id !== photo.id));
      setPreview(null);
      setPendingDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete photo");
    } finally {
      setDeletingId(null);
    }
  }

  if (cameraOpen && step) {
    return (
      <CameraCapture
        aspect={aspect}
        showAspectGuide={step.purpose === "listing"}
        guideNote={
          step.purpose === "identify"
            ? "Will not go on the listing"
            : step.purpose === "inventory"
              ? "Stocking photo — private by default"
              : undefined
        }
        onCancel={() => setCameraOpen(false)}
        onCapture={(blob) => uploadBlob(blob, step.role)}
        onFallbackFile={(file) => void uploadBlob(file, step.role)}
      />
    );
  }

  if (done || !step) {
    if (phoneMode) {
      return (
        <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-8">
          <h1 className="font-[family-name:var(--font-brand)] text-3xl text-[var(--foreground)]">
            Photos complete
          </h1>
          <p className="text-lg leading-relaxed text-[var(--foreground)]">
            You can close this phone browser now, or keep going on the listing
            draft on your computer.
          </p>
          <p className="text-base text-[var(--muted)]">
            {photos.length} photo{photos.length === 1 ? "" : "s"} already on
            the listing.
          </p>
          <BigButton variant="secondary" onClick={takeMorePhotos}>
            Take more photos
          </BigButton>
          <button
            type="button"
            className="text-base font-semibold text-[var(--accent)]"
            onClick={goBack}
          >
            Back to last step
          </button>
        </div>
      );
    }

    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-8">
        <h1 className="font-[family-name:var(--font-brand)] text-3xl text-[var(--foreground)]">
          Photos complete
        </h1>
        <p className="text-lg text-[var(--muted)]">
          Edit the listing on the hub, or take more photos.
        </p>
        <BigButton onClick={() => router.push(`/app/listings/${listing.id}`)}>
          Back to listing hub
        </BigButton>
        <BigButton variant="secondary" onClick={takeMorePhotos}>
          Take more photos
        </BigButton>
      </div>
    );
  }

  const purposeBanner =
    step.purpose === "inventory"
      ? "Stocking photo — private by default"
      : `Listing photo for ${PLATFORM_LABELS[platform]} · ${aspect.label}`;

  const canGoBack = stepIndex > 0;
  const nextLabel = currentRolePhotos.length > 0 ? "Next" : "Skip";
  const deleting = Boolean(deletingId);

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6 px-4 py-6">
      <StepProgress
        current={stepIndex + 1}
        total={steps.length}
        label={`Step ${stepIndex + 1} of ${steps.length}`}
      />

      {step.purpose === "identify" ? (
        <div
          role="status"
          className="rounded-xl border-2 border-amber-800 bg-amber-50 px-4 py-4 text-amber-950"
        >
          <p className="text-lg font-semibold">
            These photos stay off the listing
          </p>
          <p className="mt-1 text-base leading-relaxed">
            Shoppers will not see them. They are used so tags can be read by
            AI to autofill listing information.
          </p>
        </div>
      ) : (
        <div
          className={`rounded-xl px-4 py-3 text-base font-semibold ${
            step.purpose === "listing"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "bg-amber-50 text-amber-950"
          }`}
        >
          {purposeBanner}
        </div>
      )}

      <div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy || deleting || !canGoBack}
            onClick={goBack}
            className="touch-target inline-flex shrink-0 items-center gap-1 rounded-xl px-3 text-base font-semibold text-[var(--accent)] disabled:opacity-40"
          >
            <span aria-hidden="true">←</span>
            Back
          </button>
          <h1 className="min-w-0 flex-1 text-center font-[family-name:var(--font-brand)] text-2xl text-[var(--foreground)] sm:text-3xl">
            {step.title}
          </h1>
          <button
            type="button"
            disabled={busy || deleting}
            onClick={goNext}
            className="touch-target inline-flex shrink-0 items-center gap-1 rounded-xl px-3 text-base font-semibold text-[var(--accent)] disabled:opacity-40"
          >
            {nextLabel}
            <span aria-hidden="true">→</span>
          </button>
        </div>
        <p className="mt-3 text-lg leading-relaxed text-[var(--muted)]">
          {step.instruction}
        </p>
      </div>

      {currentRolePhotos.length > 0 ? (
        <div className="flex flex-col gap-2">
          <ul className="grid grid-cols-3 gap-2">
            {currentRolePhotos.map((photo) => {
              const pending = pendingDeleteId === photo.id;
              const thisDeleting = deletingId === photo.id;
              const label = photoRoleLabel(photo.role);
              return (
                <li
                  key={photo.id}
                  className="relative overflow-hidden rounded-xl bg-[var(--surface-muted)] ring-1 ring-[var(--border)]"
                  style={{
                    aspectRatio: `${aspect.width} / ${aspect.height}`,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.signedUrl ?? preview ?? ""}
                    alt={label}
                    className={`h-full w-full object-contain ${
                      pending ? "opacity-40" : ""
                    }`}
                  />
                  {pending ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-[var(--foreground)]/45">
                      <button
                        type="button"
                        className="absolute inset-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
                        disabled={busy || deleting}
                        aria-label={`Cancel deleting ${label} photo`}
                        onClick={() => setPendingDeleteId(null)}
                      />
                      <button
                        type="button"
                        disabled={busy || deleting}
                        onClick={() => void deletePhoto(photo)}
                        className="relative z-10 touch-target inline-flex items-center justify-center rounded-xl text-white focus-visible:ring-2 focus-visible:ring-white"
                        aria-label={`Delete ${label} photo`}
                      >
                        {thisDeleting ? (
                          <span className="text-base font-semibold">…</span>
                        ) : (
                          <TrashGlyph className="h-9 w-9" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || deleting}
                      onClick={() => setPendingDeleteId(photo.id)}
                      className="absolute inset-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
                      aria-label={`Mark ${label} photo for deletion`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-[var(--muted)]">Tap a photo to delete.</p>
        </div>
      ) : preview ? (
        <div
          className="overflow-hidden rounded-2xl bg-[var(--surface-muted)] ring-1 ring-[var(--border)]"
          style={{
            aspectRatio: `${aspect.width} / ${aspect.height}`,
            maxHeight: "18rem",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={`${step.title} preview`}
            className="h-full w-full object-contain"
          />
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        <BigButton
          disabled={busy || deleting}
          onClick={() => {
            setPendingDeleteId(null);
            setCameraOpen(true);
          }}
        >
          {busy
            ? "Uploading…"
            : currentRolePhotos.length > 0
              ? `Add another ${photoRoleLabel(step.role)} photo`
              : `Take ${photoRoleLabel(step.role)} photo`}
        </BigButton>

        {!phoneMode ? (
          <BigButton
            variant="ghost"
            onClick={() => router.push(`/app/listings/${listing.id}`)}
          >
            Done for now
          </BigButton>
        ) : null}
      </div>
    </div>
  );
}

function TrashGlyph({ className }: { className?: string }) {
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
