# LAST BUCK Telegram Scanner — private pilot

Read-only Cloudflare Worker prototype using Jupiter's authenticated Tokens API V2. Responds to /scan in explicitly allowlisted private chats only. The live pilot version and V1.2 release steps are recorded below.

## Setup
1. Create a dedicated bot using Telegram @BotFather. Keep its token private; never commit it.
2. Create a separate Cloudflare Worker on the Free plan using worker.mjs. Do not change the production Intelligence gateway.
3. Add TELEGRAM_BOT_TOKEN as a Worker secret, plus a random WEBHOOK_SECRET of 32–256 characters (A-Z, a-z, 0-9, underscore or hyphen). Set SETUP_ENABLED to the text value true temporarily.
4. Visit the production workers.dev URL with /setup appended. Enter the webhook secret in the password field and activate the webhook. Send /id privately to the bot and set PILOT_USER_IDS to your numeric chat ID (or comma-separated IDs of consenting testers). Delete SETUP_ENABLED and redeploy to disable the setup page and /id. Empty allowlist denies scans. Never share credentials in chat, URLs or commits. /health reports configuration presence, not live upstream health.
5. Test /start, /scan with a known mint, invalid addresses, missing data and invalid webhook secret. Keep the bot private until production controls are implemented.

## V1.2 market data
Add JUPITER_API_KEY as a Worker Secret using an active key within your plan limits. The scanner uses GET https://api.jup.ag/tokens/v2/search?query=MINT, validates the exact returned mint, caches results for 60 seconds per Worker instance, and backs off on HTTP 429. No automatic retry or switching to the rate-limited public endpoints. Provider fields may be absent. Total liquidity is not pool-specific and no exit quote is calculated. Documentation: https://developers.jup.ag/docs/guides/how-to-get-token-information

## Limitations
- Source: Jupiter Tokens API V2.
- Telegram webhook docs: https://core.telegram.org/bots/api#setwebhook
- Provider-reported holder and authority indicators are not independent on-chain checks. No executable quotes, trade execution or wallet access.
- No exit estimate from aggregate liquidity. No assumption of token safety.
- Instance-local cooldown is not a global rate limit. Public rollout requires durable global quota controls, deduplication, monitoring and live verification.
- No paid services enabled. Check upstream usage limits and commercial terms before expanding.
- Telegram webhook was verified in the pilot. V1.2 market-data integration has not yet been live-tested.

## Release V1.2 from GitHub

The live scanner reported V1.1 on 2026-12-10, with the pilot configured and setup disabled. The website and Intelligence API use separate Workers. V1.2 targets only `lastbuck-scanner`.

From `telegram-scanner/`, use Node 24, run `npm ci`, then `npm run check`. The check runs the webhook and provider tests with synthetic data and builds the Worker locally with Wrangler. GitHub Actions runs the same check for scanner changes. CI requires no account secrets.

After approval, connect the existing scanner in Cloudflare Workers Builds to this repository. Select only this repository in the GitHub App. Use production branch `main`, root `telegram-scanner`, build command `npm ci && npm run check` and deploy command `npm run deploy`. Disable non-production branch builds. Set the build environment to Node 24. Record the current live deployment for rollback before the first release. Verify the Workers Free plan, the absence of paid add-ons, the existing pilot allowlist, and the presence of the runtime secrets in the scanner settings. Leave setup disabled for an existing webhook. Keep secret values out of build variables and GitHub.

After deploy, check `/health` for V1.2, all three configuration flags true and setup disabled. In an allowlisted Telegram chat, run `/scan So11111111111111111111111111111111111111112` once. Verify the exact mint and Jupiter source in the reply. A configuration flag only indicates a value is present. If the release fails, pause automatic builds and restore the recorded Worker version through Deployments.

The [Jupiter Free plan](https://developers.jup.ag/docs/portal/rate-limits) allows 60 requests per rolling minute per organisation. The gateway may share this quota. A Worker instance spaces upstream requests one second apart, serves cached results for 60 seconds and honors rate-limit responses without automatic retries. Multiple instances do not share these counters. Keep the pilot allowlist in place.
