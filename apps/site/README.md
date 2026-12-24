# Sam marketing site

Static site for **Sam** — AI-native desktop video editor. Next.js App Router, Tailwind CSS v4, `output: "export"` → `out/`.

## Commands

```bash
cd apps/site
pnpm install
pnpm dev
pnpm build
```

Link previews use https://sam.shubhamrasal.com. Set `NEXT_PUBLIC_SITE_URL` to build for another domain.

“DM for access” uses **private DM compose** only (no public tweet). Set `NEXT_PUBLIC_X_DM_RECIPIENT_ID` to your numeric X user id so the link opens a DM to you with the message prefilled (see `.env.example`).

## Pages

- `/` — landing
- `/about` — about Sam

## Images

Editor screenshot: `public/images/editor.webp` (from `editor.png`). Share image: `public/images/og.png`.

Example clips in `public/media` are free-licence Pexels footage (30285474, 8135594, 8936261), cut with Sam’s own `cut_video` and `remove_background`.
