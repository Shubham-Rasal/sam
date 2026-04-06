# SAM marketing site

Static landing for **SAM** — AI-assisted video editor in **public beta** (**proprietary**, not open source). Next.js App Router, Tailwind CSS v4, `output: "export"` → `out/`.

## Commands

```bash
cd site
pnpm install
pnpm dev
pnpm build
```

Set `NEXT_PUBLIC_SITE_URL` when building for production so Open Graph URLs resolve correctly.

## Pages

Footer and nav link to: `/features`, `/workflows`, `/beta`, `/docs`, `/faq`, `/privacy`, `/security`, `/contact`, `/terms`, `/agent-tools`, and `/use-cases/*`. Copy lives in [`lib/site-content.ts`](lib/site-content.ts).

Wire `/contact` and beta signup to your real form or email when ready.

## Images

Hero visuals: `public/images/sam/`. Regenerate with Gemini nanobanana (see skill docs); copy outputs into that folder.
