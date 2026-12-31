# Quick Start guide

Keep [src/content/quick-start.ts](../../../src/content/quick-start.ts) current
when a seller-facing step in the listing flow changes.

This is the process. There is no in-app agent screen.

## When to load

Any change to how a seller:

- signs in (email code, PIN)
- saves closet preferences the first time
- creates a listing
- takes photos (Phone Companion or this computer)
- fills listing fields
- posts with the Chrome helper
- confirms Posted (Check listings, Mark as posted)
- deletes a listing (All listings or the listing page)

Also load when those control labels change.

Skip: tests only, telemetry, generated `extension-live/` / `.next/`, admin-only
Users / AI Photo Lab, What’s new notes themselves, `/new-features` intro copy
that does not change a how-to step.

## What to do in the same ship

1. Update the matching step in `QUICK_START_STEPS`. Add or remove a step only
   when the seller job changed.
2. Set `QUICK_START_UPDATED` to the ship date (`YYYY-MM-DD`).
3. Plain language. Use the same control names the seller sees (`Create new
   listing`, `Fill listing fields with AI`, `Open Poshmark`, `Check listings`,
   `Delete this listing`).
4. Keep the printed page to **two letter-size pages**. If a step needs more
   detail, shorten another step. Do not add screenshots.
5. Point to [`/new-features`](../../../src/app/new-features/page.tsx) for the
   latest-changes intro. Do not copy that page into Quick Start.
6. If the change is also seller-visible, still follow
   [whats-new](../whats-new/SKILL.md).

## What the page is

- Route: `/quick-start`
- Public, like `/privacy` and `/whats-new`
- Screen layout matches those pages (`max-w-2xl`, eyebrow, serif title)
- **Print Quick Start** opens the browser print dialog. Print CSS hides nav
  chrome and fits letter paper.

## How the guide stays updated (durable)

1. This skill. `AGENTS.md` points here. `.cursor/rules/quick-start.mdc` reminds
   you on matching files.
2. Same commit as the seller-facing change. Do not leave the guide for a later
   pass.

There is no GitHub Action for this page. What’s new already fails a ship that
skips seller notes; Quick Start is a how-to, not a changelog.
