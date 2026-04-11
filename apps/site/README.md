# Sam marketing site

Static site for **Sam** — AI-native desktop video editor. Next.js App Router, Tailwind CSS v4, `output: "export"` → `out/`.

## Commands

```bash
cd apps/site
pnpm install
pnpm dev
pnpm build
```

Set `NEXT_PUBLIC_SITE_URL` when building for production so Open Graph URLs resolve correctly.

“DM for access” uses **private DM compose** only (no public tweet). Set `NEXT_PUBLIC_X_DM_RECIPIENT_ID` to your numeric X user id so the link opens a DM to you with the message prefilled (see `.env.example`).

## Pages

- `/` — landing
- `/about` — about Sam

## Images

Wallpaper: `public/sam_wallpaper.png`. Editor screenshot: `public/images/editor.png`.
