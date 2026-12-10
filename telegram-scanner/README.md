# LAST BUCK Telegram Scanner — private pilot

Read-only Cloudflare Worker prototype using DEX Screener's documented token endpoint. Responds to /scan in explicitly allowlisted private chats only. Not a complete risk scan, not a trading bot and not deployed.

## Setup
1. Create a dedicated bot using Telegram @BotFather. Keep its token private; never commit it.
2. Create a separate Cloudflare Worker on the Free plan using worker.mjs. Do not change the production Intelligence gateway.
3. Add a strong random WEBHOOK_SECRET as a Worker secret (Telegram permits A-Z, a-z, 0-9, underscore and hyphen). Set PILOT_USER_IDS to the comma-separated numeric Telegram IDs of consenting testers. Empty allowlist denies everyone.
4. From a trusted local environment register the webhook via Telegram setWebhook with url=https://YOUR-WORKER/webhook, secret_token matching WEBHOOK_SECRET, allowed_updates=["message"], and max_connections=1. Use the bot token from a local secret; never put it in a public link or commit.
5. Test /start, /scan with a known mint, invalid addresses, missing data and invalid webhook secret. Keep the bot private until production controls are implemented.

## Limitations
- Source: https://docs.dexscreener.com/api/reference
- Telegram webhook docs: https://core.telegram.org/bots/api#setwebhook
- No holder checks, live Jupiter quotes, trade execution or wallet access.
- Illustrative $100 exit is a symmetric AMM estimate, not pool-specific or an executable quote. No assumption of token safety.
- Instance-local cooldown is not a global rate limit. Public rollout requires durable global quota controls, deduplication, monitoring and live verification.
- No paid services enabled. Check upstream usage limits and commercial terms before expanding.
- This is prototype source; it has not been live-tested or deployed.
