# Newsletter-to-LaterLeaf (`in.laterleaf.com`)

How inbound email newsletters work in LaterLeaf, how to re-enable the feature when going live, and every Cloudflare + Purelymail quirk to avoid next time.

---

## Architecture

```
Newsletter / Email
  └─▶ save+<signed-token>@in.laterleaf.com
        └─▶ Cloudflare Email Routing (Subdomain + Subaddressing)
              └─▶ laterleaf-email-worker (parses MIME via postal-mime)
                    └─▶ POST ${LATERLEAF_API_URL}/api/v1/webhooks/newsletter/inbound
                          (Header: X-Newsletter-Secret)
                          └─▶ NestJS saves unread article to user's library
```

- **Zero DB migrations:** Each user's `save+<token>@in.laterleaf.com` address is deterministically signed with HMAC-SHA256 from `user.id` + `NEWSLETTER_WEBHOOK_SECRET`. As long as `NEWSLETTER_WEBHOOK_SECRET` stays the same, user addresses never change.
- **Zero extra accounts:** Uses Cloudflare Email Routing + Workers (free up to 100,000 emails/day) while keeping `hello@laterleaf.com` on Purelymail.

---

## Current Status: Disabled by Feature Flag

The feature is fully built and wired up, but **disabled by default** while LaterLeaf is in local development.

### How to Re-Enable (When Live in Production)

1. **Backend (`Web/nst-laterleaf` production env vars):**
   ```env
   NEWSLETTER_INBOX_ENABLED=true
   NEWSLETTER_INBOUND_DOMAIN=in.laterleaf.com
   NEWSLETTER_WEBHOOK_SECRET=<long-random-secret>
   ```
2. **Frontend (`Web/rct-laterleaf` production env vars):**
   ```env
   VITE_NEWSLETTER_INBOX_ENABLED=true
   ```
   *(Rebuild/redeploy the frontend so Vite bakes in the env var.)*
3. **Cloudflare Worker secret (`Web/laterleaf-email-worker`):**
   ```powershell
   cd Web\laterleaf-email-worker
   npx wrangler secret put LATERLEAF_API_URL
   # Enter your production API origin, e.g. https://api.laterleaf.com

   npx wrangler secret put NEWSLETTER_WEBHOOK_SECRET
   # Enter the EXACT same secret as the backend env var above
   ```

That's it — the Settings card, HelpModal copy, and backend webhook endpoints will all turn on immediately.

---

## DNS & Cloudflare Email Routing Setup (Coexisting with Purelymail)

Cloudflare Email Routing's onboarding wizard tries to take over your root domain's (`laterleaf.com`) MX records, which conflicts with Purelymail (`mailserver.purelymail.com`). **Do not leave Cloudflare's MX records on the root domain.**

### Required DNS Split
- **`laterleaf.com` (root):** Purelymail MX record (`mailserver.purelymail.com`) — handles `hello@laterleaf.com`.
- **`in.laterleaf.com` (subdomain):** Cloudflare Email Routing MX records (`route1/2/3.mx.cloudflare.net`) — handles `save+<token>@in.laterleaf.com`.

### Dashboard Configuration (`laterleaf.com` zone)
1. **Keep root on Purelymail:** If Cloudflare added root MX records during onboarding, delete them and keep Purelymail's root MX record. Ignore any "DNS records misconfigured" warning on the root domain in Email Routing.
2. **Enable the subdomain:** Go to **Email → Email Routing → Settings → Subdomains** and add `in.laterleaf.com`. Cloudflare adds `*.mx.cloudflare.net` MX records scoped *only* to `in.laterleaf.com`.
3. **Enable Subaddressing (plus addressing):** Go to **Email → Email Routing → Settings** and turn on **Subaddressing**.
4. **Create one Custom Address rule:** Go to **Email → Email Routing → Routing rules → Custom addresses**:
   - **Custom address:** `save@in.laterleaf.com`
   - **Action:** **Send to a Worker** → `laterleaf-email-worker`

> **Why `save@in.laterleaf.com` instead of Catch-all?**
> Cloudflare only allows Catch-all rules on the root domain, not subdomains. With **Subaddressing** enabled, every user's `save+<token>@in.laterleaf.com` address automatically matches the single `save@in.laterleaf.com` rule while preserving the full recipient in `message.to`.

---

## Deploying / Updating the Worker

```powershell
cd Web\laterleaf-email-worker
npm install
npx wrangler login
npx wrangler deploy
```

### Troubleshooting
- **"No deployed email workers found" in Cloudflare dropdown:** Means `wrangler deploy` didn't finish bundling/uploading the `email()` handler (e.g., `node_modules` missing or `npm install` failed). Run `npm install` and `npx wrangler deploy` until you see `Uploaded laterleaf-email-worker` and `Deployed laterleaf-email-worker`, then hard-refresh the dashboard.
- **Peer dependency error on `npm install`:** Keep `@cloudflare/workers-types` aligned with the installed `wrangler` peer requirement (currently `^5.20261201.1` for `wrangler@^4.14.0`).
- **Live debugging:** Run `npx wrangler tail` in `Web\laterleaf-email-worker` and send a test email to see structured JSON logs (`newsletter_forwarded`, `newsletter_forward_failed`, or `newsletter_worker_error`) and the exact HTTP status returned by the NestJS backend.
- **Testing locally before production deploy:** Cloudflare's edge cannot reach `localhost`. Either test the backend endpoint directly with a local `POST /api/v1/webhooks/newsletter/inbound` request, or run a temporary tunnel (`cloudflared tunnel --url http://localhost:3000`) and point `LATERLEAF_API_URL` at the tunnel URL.

---

## Code Locations

- **Worker:** `Web/laterleaf-email-worker/src/index.ts`, `Web/laterleaf-email-worker/wrangler.jsonc`
- **Backend controller:** `Web/nst-laterleaf/src/webhooks/newsletter-webhook.controller.ts`
- **Backend token/HTML utils:** `Web/nst-laterleaf/src/webhooks/newsletter-inbox.utils.ts`
- **Frontend Settings UI:** `Web/rct-laterleaf/src/components/Pages/Settings/Settings.tsx`
- **Frontend Help modal:** `Web/rct-laterleaf/src/components/Common/HelpModal/HelpModal.tsx`

---

## Alternative Providers (If Ever Switching Off Cloudflare)

The NestJS webhook accepts both the Worker's JSON shape (`to`, `from`, `subject`, `html`, `text`) and Postmark's JSON shape (`OriginalRecipient`, `From`, `Subject`, `HtmlBody`, `TextBody`). If you ever want a hosted inbound webhook instead of a Cloudflare Worker:
- **Resend:** Free up to 3,000/mo (100/day), Pro $20/mo.
- **Mailgun:** Free up to 100/day (1 route), Basic $15/mo.
- **Postmark:** No inbound on Free/Basic; requires Pro ($16.50/mo).
