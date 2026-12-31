# Reseller Assistant

Easy coach for listing clothing on **Mercari** and **Poshmark**.

Phone takes guided photos → laptop reviews the AI draft → checklist (or Chrome extension) helps you post.

Live app: **https://reseller.mvfeed.us**

## Stack

- Next.js 16 (App Router) + TypeScript + Tailwind 4
- Supabase (Postgres + Auth)
- Cloudflare R2 for listing photos (private bucket, presigned URLs). Local/dev can keep using the Supabase `listing-photos` bucket when R2 env vars are unset.
- Passwordless sign-in: email one-time code (Resend), or your own PIN
- Optional OpenRouter (or OpenAI) vision/drafting and Clean bg via Pixelcut on fal

## Auth email (Resend)

Sign-in codes for **email** are sent through **Resend** on domain `mvfeed.us`
(`Reseller Assistant <noreply@mvfeed.us>`).

Required env vars: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SESSION_SECRET`.

Optional (Supabase Auth Send Email hook / Edge Function `auth-send-email`):
`SEND_EMAIL_HOOK_SECRET` — only needed if you also enable the Supabase Auth hook.


2. Copy env file and fill secrets (`.env.example` → `.env.local`).

3. Install and run:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) → email code sign-in (or email + PIN after you set one).

## Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Publishable/anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | no* | Prefer service role in production |
| `SESSION_SECRET` | yes in production | Signs seller session JWTs (`ra_session`, ~30 days) and QR phone-join cookies. Keep stable; rotating it signs everyone out. Do not reuse the Supabase anon key. |
| `NEXT_PUBLIC_APP_URL` | yes | Canonical public URL (`https://reseller.mvfeed.us` in production) |
| `OPENROUTER_API_KEY` | no | Preferred AI key (Gemini identify + GPT draft via OpenRouter) |
| `OPENROUTER_IDENTIFY_MODEL` | no | Default `google/gemini-2.5-pro` |
| `OPENROUTER_DRAFT_MODEL` | no | Default `openai/gpt-4o` |
| `OPENAI_API_KEY` | no | Fallback if OpenRouter is unset |
| `FAL_KEY` | no* | Pixelcut / BiRefNet Clean bg + AI Photo Lab inference |
| `FAL_ADMIN_KEY` | no | ADMIN-scoped fal key so AI Photo Lab can read actual billed costs |
| `ADMIN_EMAILS` | no | Comma-separated emails for `/app/admin/*` (AI Photo Lab, Users) |
| `R2_ACCOUNT_ID` | prod* | Cloudflare account ID. Required with the other `R2_*` vars to store listing photos on R2 |
| `R2_ACCESS_KEY_ID` | prod* | R2 S3 API token access key |
| `R2_SECRET_ACCESS_KEY` | prod* | R2 S3 API token secret |
| `R2_BUCKET_NAME` | prod* | Private R2 bucket (example: `listing-photos`). Standard storage, not Infrequent Access |
| `R2_ENDPOINT` | no | Defaults to `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com` |

\*Photos stay on the Supabase `listing-photos` bucket until all four `R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `R2_BUCKET_NAME` (or `R2_BUCKET`) values are set. After they are set, new uploads go to R2 and reads try R2 first, then Supabase.

Copy existing production objects with `npm run photos:migrate-r2`. That needs the production `R2_*` vars plus `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and does not delete Supabase originals unless you pass `--delete-source`.

```bash
npm run photos:migrate-r2 -- --dry-run
npm run photos:migrate-r2
```

## Domain

Canonical production URL: **https://reseller.mvfeed.us**

Stable Vercel production aliases (`reseller-assistant.vercel.app` and the project/git-main `*.vercel.app` aliases) redirect there. Unique preview/deployment URLs are not redirected, so they stay usable for testing. QR and join links use the hostname of the current request, which is the canonical host for normal production traffic.

### Cloudflare DNS

| Type | Name | Target |
| --- | --- | --- |
| CNAME | `reseller` | `cname.vercel-dns.com` |

## Chrome extension

See [`extension/README.md`](extension/README.md). Sellers install from the Chrome Web Store when that listing is live. Privacy policy: `/privacy`. Quick Start: `/quick-start`. New features intro: `/new-features`. What’s new (website + helper): `/whats-new`.

**Release:** a push to `main` deploys the app on Vercel. If the helper source changed, GitHub Actions packs `dist/reseller-assistant-chrome.zip`, attaches it to a GitHub Release (`chrome-helper-v*`) for Load unpacked while review is pending, and, when the Chrome Web Store secrets are set, uploads that zip and submits it for Google review. Google still has to approve the listing (and the first listing is created once in the [developer console](https://chrome.google.com/webstore/devconsole)). Secret names and the one-time OAuth setup are in [`extension/STORE.md`](extension/STORE.md).

Bump `extension/manifest.json` `version` before shipping helper changes, or the store upload is rejected.

**What’s new:** sellers read `/whats-new` (website and Chrome helper on one page). Chrome helper notes can show the live Chrome Web Store status when `CHROME_WEB_STORE_*` or the CI snapshot is present — never a guessed version. Update `src/content/whats-new.ts` in the same commit as a user-visible ship — [`.agents/skills/whats-new/SKILL.md`](.agents/skills/whats-new/SKILL.md). GitHub Action **What’s new notes** fails the commit if seller-facing files changed without a notes update. With repo secret `CURSOR_API_KEY`, that Action runs Cursor CLI to write the note and push to `main`. Optional: the same prompt at [cursor.com/automations](https://cursor.com/automations) on **Push to branch** `main` (do not open a PR).

## Main flows

1. **Sign in** with email code (or email + your PIN)
2. **Start listing** → choose Mercari or Poshmark
3. Scan the **QR** on the laptop hub to open the Phone Companion
4. Tag-first photos (brand/care optional) → item shots
5. **Write listing with AI** on the hub
6. **Review** editable title/description/fields
7. **Post** checklist + extension pair → mark as posted
8. **Profile → Linked closets** — **Find my closet** (Chrome helper reads the signed-in store, then you confirm) or paste a username, then **Check listings**

## Scripts

- `npm run dev` — local development
- `npm run build` — production build
- `npm run start` — serve production build
- `npm run lint` — ESLint
- `npm run photos:migrate-r2` — copy Supabase `listing-photos` objects to R2 (`--dry-run`, `--skip-thumbs`, `--delete-source`)
- `npm run extension:pack` — production Chrome helper zip (`dist/reseller-assistant-chrome.zip`)
- `npm run extension:publish` — pack, then upload/submit to the Chrome Web Store (skips upload if GitHub/CI secrets are missing; `--require` fails instead)
- `npm run chrome-store:status` — write `src/content/chrome-store-status.json` from Chrome Web Store `fetchStatus` (skips if secrets are missing)
- `npm run whats-new:check` — fail if this git range changed seller-facing files without updating `/whats-new`
- `npm run supabase:keepalive` — write `project_keepalive.last_ping` on the **hosted** Supabase project (`gcmbimhkpcilnccrkzlj`). Refuses localhost. Used by GitHub Actions and as a manual check.

## Hosted Supabase keep-alive

The production project `reseller-assistant` (`gcmbimhkpcilnccrkzlj`) is on the **Free** plan. Free projects pause after about a week of too little database activity (that paused production on 2026-10-10; the Vercel site stayed up and OTP writes got Cloudflare 521).

Paid compute would not pause, but this repo keeps the project awake without a plan change:

1. **GitHub Action** `.github/workflows/supabase-keepalive.yml` every 6 hours (and **Run workflow**) runs `npm run supabase:keepalive`.
2. **Vercel cron** (Hobby: once per day, `14:00` UTC) `GET /api/cron/supabase-keepalive`, which PATCHes the same row through the production app. That path is public in `src/proxy.ts` (optional `CRON_SECRET`).

Both paths **write** `public.project_keepalive` (id `1`) via PostgREST, then read it back. `/auth/v1/health` is not used — that can return 200 without touching Postgres.

Set GitHub Actions secret `NEXT_PUBLIC_SUPABASE_ANON_KEY` (same publishable/anon value as Vercel) so the Action can hit `https://gcmbimhkpcilnccrkzlj.supabase.co` even if Vercel is down. If that secret is missing, the Action calls `https://reseller.mvfeed.us/api/cron/supabase-keepalive` instead. Optional `CRON_SECRET` on Vercel and GitHub, if set, must match.
