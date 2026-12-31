import Link from "next/link";
import type { QuickStartStep } from "@/content/quick-start";

export function QuickStartView({ steps }: { steps: QuickStartStep[] }) {
  return (
    <ol className="quick-start-steps flex flex-col gap-5">
      {steps.map((step, index) => (
        <li key={step.title} className="quick-start-step min-w-0">
          <h2 className="font-[family-name:var(--font-brand)] text-2xl text-[var(--foreground)]">
            <span className="text-[var(--muted)]">{index + 1}. </span>
            {step.title}
          </h2>
          <p className="mt-1 text-base text-[var(--foreground)]">{step.body}</p>
          {step.bullets && step.bullets.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-base text-[var(--foreground)]">
              {step.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          ) : null}
          <figure
            className={[
              "quick-start-shot mt-3",
              step.screenshot.compact ? "quick-start-shot-compact" : "",
              step.screenshot.tall ? "quick-start-shot-tall" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={step.screenshot.src}
              alt={step.screenshot.alt}
              width={step.screenshot.width}
              height={step.screenshot.height}
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
              className="quick-start-shot-img"
            />
          </figure>
        </li>
      ))}
    </ol>
  );
}

export function QuickStartFooterLinks() {
  return (
    <p className="no-print flex flex-wrap gap-x-4 gap-y-2 text-base text-[var(--muted)]">
      <Link
        href="/new-features"
        className="font-semibold text-[var(--accent)] hover:underline"
      >
        New features
      </Link>
      <Link
        href="/whats-new"
        className="font-semibold text-[var(--accent)] hover:underline"
      >
        What’s new
      </Link>
      <Link
        href="/privacy"
        className="font-semibold text-[var(--accent)] hover:underline"
      >
        Privacy
      </Link>
    </p>
  );
}
