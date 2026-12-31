# LaterLeaf Production Launch Checklist

Domain architecture:
- **Frontend (`Web/rct-laterleaf`):** `https://laterleaf.com`
- **Backend API (`Web/nst-laterleaf`):** `https://api.laterleaf.com`
- **Media / R2 Bucket:** `https://media.laterleaf.com`
- **Inbound Newsletters (optional/flagged):** `in.laterleaf.com`

---

## 1. DigitalOcean App Platform Setup (Single Project)

Create **1 App** connected to your GitHub repo with **2 components** (~$5/mo incremental cost):

| Component | Type | Source Dir | Domain / Route | Build / Run | Cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Frontend** | Static Site | `Web/rct-laterleaf` | `laterleaf.com` (`/`) | `npm ci && npm run build` → `dist` | **$0/mo** |
| **Backend** | Web Service (Dockerfile) | `Web/nst-laterleaf` | `api.laterleaf.com` (`/`) | `Web/nst-laterleaf/Dockerfile` (port `3000`) | **$5/mo** |

- **Frontend Static Site setting:** Set **Catchall Document** to `index.html` (so React Router paths like `/settings`, `/import`, `/articles/:id` never 404 on refresh, while `/SKILL.md` and `/manifest.webmanifest` are served directly).
- **Backend Health Check:** `GET /api/v1/health` (returns `200 { "status": "ok" }`).
- **Env vars:** Fill in from `Web/nst-laterleaf/.env.production.example` and `Web/rct-laterleaf/.env.production.example`.
- **DNS in Cloudflare:**
  - `laterleaf.com` (and `www`) → DigitalOcean App Platform target
  - `api.laterleaf.com` → DigitalOcean App Platform target
  - `media.laterleaf.com` → Cloudflare R2 Custom Domain (configured directly inside your R2 bucket settings)

---

## 2. Production Webhook URLs

Paste these exact URLs into each dashboard once `api.laterleaf.com` is live:

| Service | Webhook URL | Notes |
| :--- | :--- | :--- |
| **Clerk** | `https://api.laterleaf.com/api/v1/webhooks/clerk` | Subscribe to `user.created`, `user.updated`, and `user.deleted` (auth/user lifecycle only). Copy Signing Secret (`whsec_...`) → `CLERK_WEBHOOK_SECRET`. |
| **RevenueCat** | `https://api.laterleaf.com/api/v1/webhooks/revenuecat` | Handles all Pro subscriptions (Web Billing + Mobile, keyed by internal `users.id` UUID). Set Authorization Header to match `REVENUECAT_WEBHOOK_AUTH`. |
| **Newsletter Worker** *(when enabled)* | `https://api.laterleaf.com/api/v1/webhooks/newsletter/inbound` | Set `LATERLEAF_API_URL=https://api.laterleaf.com` in `wrangler secret put`. |

---

## 3. Cloudflare R2 Bucket (`media.laterleaf.com`)

1. In **Cloudflare Dashboard → R2 → your bucket → Settings → Custom Domains**, attach **`media.laterleaf.com`** (and set `CF_PUBLIC_URL=https://media.laterleaf.com` on your backend).
2. In **Settings → CORS Policy**, add this JSON so browser audio playback, waveforms, and downloads work cleanly from `https://laterleaf.com`:

```json
[
  {
    "AllowedOrigins": [
      "https://laterleaf.com",
      "https://www.laterleaf.com",
      "http://localhost:5173"
    ],
    "AllowedMethods": [
      "GET",
      "HEAD"
    ],
    "AllowedHeaders": [
      "Range",
      "Content-Type"
    ],
    "ExposeHeaders": [
      "Content-Length",
      "Content-Range",
      "Accept-Ranges"
    ],
    "MaxAgeSeconds": 86400
  }
]
```

*(Optional later: if you want strictly private PDF storage with no public domain at all, create a second R2 bucket with Public Access disabled for `pdfs/`.)*

---

## 4. Clerk Production Auth (Email + Google + Apple)

1. Switch Clerk to your **Production** instance and attach `laterleaf.com`.
2. Enable **Email**, **Google**, and **Apple** (skip Facebook).
3. Paste your Google OAuth Client ID/Secret and Apple Services ID / Key ID / Team ID / `.p8` key into Clerk.
4. Copy `pk_live_...` → frontend `VITE_CLERK_PUBLISHABLE_KEY`, and `sk_live_...` → backend `CLERK_SECRET_KEY`.
5. In **RevenueCat → Apps & providers → Web Billing**, connect Stripe, configure your `pro` entitlement + Current Offering (Monthly/Annual packages), and copy the public `rcb_...` key → frontend `VITE_REVENUECAT_WEB_API_KEY` (plus your RevenueCat secret key → backend `REVENUECAT_API_KEY`).

---

## 5. Cloudflare Turnstile

In **Cloudflare Dashboard → Turnstile → your widget → Settings → Hostnames**:
- Add `laterleaf.com` and `www.laterleaf.com`.
- Set production Site Key → `VITE_TURNSTILE_SITE_KEY` and Secret Key → `TURNSTILE_SECRET_KEY`.

---

## 6. Database & Spend Safety Checks

- Confirm all migrations in `Web/nst-laterleaf/database/migrations/` have been applied (`pasted_title`, `pasted_embedding`, `source_type`, `file_key`, `mcp_token_hash`, `ai_enabled`, and `20261212_rename_clerk_id_to_auth_id_and_extension_tokens.sql` for `users.auth_id` + `user_extension_tokens`).
- Set monthly budget alerts/caps in **Google Cloud / Gemini**, **OpenAI**, and **DigitalOcean** (e.g., $20/mo alert) so you never get a surprise bill.
- Verify live after deploy:
  1. `GET https://api.laterleaf.com/api/v1/health` → `{"status":"ok"}`
  2. `GET https://laterleaf.com/SKILL.md` → serves your MCP skill markdown
  3. Sign in on `https://laterleaf.com`, save 1 link + 1 PDF, test **Explain** on a highlight, and test **MCP**!
