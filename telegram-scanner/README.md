# LAST BUCK Telegram Scanner — private pilot

Read-only Cloudflare Worker prototype using Jupiter's authenticated Tokens API V2. Responds to /scan in explicitly allowlisted private chats only. Not a complete risk scan, not a trading bot and not deployed.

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

## V1.3 pilot
Paste a bare mint or use `/scan MINT`. Reports separate market, distribution, authority and heuristic notes, flag provider timestamps at least 15 minutes old, and include fixed-domain chart, explorer and Intelligence links. Provider metrics and heuristic thresholds are not independently validated. Access remains private and allowlisted. Rotate any webhook secret previously shared in chat, re-register the webhook and disable setup before expanding the pilot. Global rate limiting and deduplication are not yet implemented.

## V1.4 interface
Paste a mint or use `/scan MINT` for the compact report. Use `/scanfull MINT` for the detailed report. The copy-command button copies text locally; paste and send it to request the other view. The Copy CA button copies the mint. Every successful report and the welcome menu link to https://t.me/LastBuckCommunity. HTML is escaped for provider-controlled values. The pilot allowlist, instance-local cache, cooldown and required secrets are unchanged. Wallet RPC integration is not included in this UI release. Production deploy runs the existing npm check command before publishing.

## V1.5 Wallet Intelligence (private pilot)
Set HELIUS_API_KEY as an optional runtime secret on lastbuck-scanner. Existing Jupiter scans remain available without this key. Commands: `/wallet ADDRESS` (SOL and nonzero SPL/Token-2022 balances, first five mints alphabetically), `/holders MINT` (up to 20 largest token accounts as share of supply, not unique owners), `/history ADDRESS` (five recent signatures referencing the address), `/dev ADDRESS` (wallet snapshot of a supplied address, not proof of creator identity). Uses read-only standard Solana RPC methods, up to three requests per command, 60s per-instance cache and 429 backoff. No wallet access or transactions. No USD valuations; histories may omit associated token account activity. Helius data is independently retrieved at confirmed commitment but not an atomic snapshot. Global quota protection and rotation of the temporary webhook secret remain required before public launch. No paid plan enabled by this code.
