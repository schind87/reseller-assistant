"use client";

import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { BigButton } from "@/components/BigButton";
import { PLATFORM_LABELS } from "@/lib/platforms";
import type { Platform } from "@/lib/types";
import { startNewListing } from "./actions";

function SubmitButton({ platform }: { platform: Platform }) {
  const { pending } = useFormStatus();
  const label = PLATFORM_LABELS[platform];
  return (
    <BigButton type="submit" disabled={pending}>
      {pending ? "Starting…" : `Create ${label} listing`}
    </BigButton>
  );
}

export function StartNewListingForm({ platform }: { platform: Platform }) {
  const formRef = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);

  useEffect(() => {
    if (submitted.current) return;
    submitted.current = true;
    formRef.current?.requestSubmit();
  }, []);

  return (
    <form
      ref={formRef}
      action={startNewListing}
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="platform" value={platform} />
      <SubmitButton platform={platform} />
    </form>
  );
}
