# 🐸 LAST BUCK LABS

**Broke wallet. Rich memes. Smart tools.**

LAST BUCK Intelligence is a Solana research toolkit focused on accessible token analytics, liquidity risk and wallet research.

[Website](https://lastbuck.lastbuck.workers.dev) · [Intelligence terminal](https://lastbuck.lastbuck.workers.dev/intelligence.html) · [X](https://x.com/LASTBUCKsol) · [Telegram](https://t.me/LastBuckCommunity)

## Developer SDK — 1.0.0-beta.1

The [LAST BUCK JavaScript SDK](./sdk) includes dependency-free AMM exit and whale-impact simulations, net PNL calculations and a read-only gateway client. See the [quick start](./sdk/README.md) and [tests](./sdk/test/sdk.test.mjs). SDK code is MIT-licensed; the website and artwork are not included.

## Tools (beta)

| Tool | Purpose |
| --- | --- |
| Exit Radar | Token metrics and indicative sell quotes |
| Whale Impact | Hypothetical AMM sell-impact simulations |
| Holder Analysis | Large token account concentration |
| Dev Passport | Public address transaction research |
| Clone Detector | Find similarly named tokens |
| True PNL | Calculate net results after entered costs |
| Watchlist | Browser-local monitoring and liquidity alerts |
| Live Scanner | Discover recently indexed Solana pools |
| Wallet Snapshot | Public wallet balance inspection |
| Position Planner | Hypothetical risk and position calculations |
| Risk Report | Shareable research summaries |

## Architecture

V15 uses a static web frontend and Cloudflare Worker API gateway. Data providers include Helius, Jupiter, DEX Screener and GeckoTerminal. Helius and Jupiter health checks have passed; full production tool validation is ongoing.

No wallet connection is required. API credentials belong in server-side secrets, never in the frontend or this repository.

## Roadmap

- [ ] Validate live data end to end and document errors, limits and coverage.
- [ ] Publish sanitized examples and API documentation.
- [ ] Improve wallet and liquidity research.
- [ ] Add monitoring and optional Telegram alerts.
- [ ] Publish tests and contribution guidelines.

## Feedback

Have an idea or found a bug? Open a GitHub issue with steps to reproduce it. Do not include private keys, API keys or other credentials.

## Project status

This repository contains documentation and the new SDK beta. Publication of the production website and gateway source code remains pending review. Tools are experimental and rely on external data availability. Simulations are not forecasts or financial advice. Use of external APIs does not imply endorsement or partnership.

**$LASTBUCK · Built for curious Solana users.**
