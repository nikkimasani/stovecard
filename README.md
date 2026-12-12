# Stovecard

Paste a YouTube cooking video link and get one recipe card: ingredients on the left, steps that combine everything to their left, a serve step at the end. Edit amounts, scale 0.5x to 3x, light or dark mode, save as image or print to PDF. Installable as a PWA.

Original code and design. The recipe is read from the video's description (or its captions when there is no recipe in it) by an AI model, so cards can contain mistakes.

## How it works

`public/` is a static site (no build step). `lib/core.js` is the shared API (`/api/card`, `/api/recent`, `/api/status`), written against web-standard Request/Response so it runs on both hosts:

- **Vercel:** `api/*.js` (edge functions) call `lib/core.js`. `vercel.json` rewrites `/v/:id` to the app shell.
- **Cloudflare Pages:** `functions/api/[[path]].js` calls `lib/core.js`. `public/_redirects` handles `/v/*`.

## Settings (environment variables)

| Name | Needed | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | yes | Reads the description and writes the card JSON |
| `ANTHROPIC_MODEL` | no | Defaults to `claude-haiku-5-5` |
| `YOUTUBE_API_KEY` | recommended | Reliable video descriptions (falls back to reading the watch page) |
| `DAILY_LIMIT` | no | New cards per visitor per 24 hours, default 5 |
| `QUOTA_SALT` | no | Salt for hashing visitor IPs in limit counters |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Vercel storage | Card cache, recent list, limits. Vercel KV/Upstash variable names (`KV_REST_API_URL`, `KV_REST_API_TOKEN`) also work |
| KV binding `CARDS` | Cloudflare storage | Same purpose on Cloudflare Pages |

Without storage the app still runs, but cards and limits only last as long as one server instance.

## Local development

```
npm install
npm run dev     # http://localhost:3000, uses a demo card (MOCK_LLM=1), no keys needed
```

## Known limits

- Reads the description first, then falls back to captions. Videos with neither return a friendly error. The captions fallback depends on YouTube allowing the request from the host's servers.
- Social share previews for `/v/{id}` use the generic site preview.
