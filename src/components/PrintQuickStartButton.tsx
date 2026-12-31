"use client";

export function PrintQuickStartButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print touch-target rounded-xl border border-[var(--border)] bg-white px-4 text-base font-semibold text-[var(--foreground)] hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
    >
      Print Quick Start
    </button>
  );
}
