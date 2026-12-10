# LAST BUCK Telegram Scanner — private pilot

Read-only Cloudflare Worker prototype using DEX Screener's documented token endpoint. Responds to /scan in explicitly allowlisted private chats only. Not a complete risk scan, not a trading bot and not deployed.

## Setup
1. Create a dedicated bot using Telegram @BotFather. Keep its token private; never commit it.
2. Create a separate Cloudflare Worker on the Free plan using worker.mjs. Do not change the production Intelligence gateway.
3. Add TELEGRAM_BOT_TOKEN as a Worker secret, plus a random WEBHOOK_SECRET of 32–256 characters (A-Z, a-z, 0-9, underscore or hyphen). Set SETUP_ENABLED to the text value true temporarily.
4. Visit the production workers.dev URL with /setup appended. Enter the webhook secret in the password field and activate the webhook. Send /id privately to the bot and set PILOT_USER_IDS to your numeric chat ID (or comma-separated IDs of consenting testers). Delete SETUP_ENABLED and redeploy to disable the setup page and /id. Empty allowlist denies scans. Never share credentials in chat, URLs or commits. /health reports configuration presence, not live upstream health.
5. Test /start, /scan with a known mint, invalid addresses, missing data and invalid webhook secret. Keep the bot private until production controls are implemented.

## Limitations
- Source: https://docs.dexscreener.com/api/reference
- Telegram webhook docs: https://core.telegram.org/bots/api#setwebhook
- No holder checks, live Jupiter quotes, trade execution or wallet access.
- Illustrative $100 exit is a symmetric AMM estimate, not pool-specific or an executable quote. No assumption of token safety.
- Instance-local cooldown is not a global rate limit. Public rollout requires durable global quota controls, deduplication, monitoring and live verification.
- No paid services enabled. Check upstream usage limits and commercial terms before expanding.
- This is prototype source; it has not been live-tested or deployed.
