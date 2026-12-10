# LAST BUCK SDK — 1.0.0-beta.1

Dependency-free JavaScript research utilities for Node.js 22+ and modern browsers. No wallet access, transaction signing, API keys or financial transactions.

## Quick start

Clone this repository and run `cd sdk && npm test`. Import directly from `./sdk/index.mjs` at the repository root.

```js
import { simulateExit, whaleImpact, truePnl } from './sdk/index.mjs';
console.log(simulateExit({ liquidityUsd: 20000, positionUsd: 1000, feeBps: 100 }));
console.log(whaleImpact({ liquidityUsd: 20000, soldUsd: 5000 }));
console.log(truePnl({ buyUsd: 100, sellUsd: 120, costsUsd: 3 }));
```

All amounts in these functions are USD, except feeBps (100 = 1%). Exit and whale calculations assume a symmetric constant-product AMM, with no arbitrage or other trades. Whale impact excludes fees. They are hypothetical, not executable quotes and not a model of Pump.fun bonding curves. PNL uses entered costs; do not double count fees already deducted from sale proceeds.

## Read-only gateway client

```js
import { createClient } from './sdk/index.mjs';
const api = createClient({ baseUrl: 'https://your-gateway.example' });
const status = await api.health();
```

The V15.2 gateway contract supports GET /health, /market/:mint, /new-pools and /quote?inputMint=...&outputMint=...&amount=... . The client quotes only to USDC. Pass raw token units as a decimal string, accounting for mint decimals. Supply an AbortSignal when appropriate. Responses are provider-dependent; an HTTP 200 health response can still indicate unavailable providers. Address checks are format checks only. Network tests use mocks; no claim of end-to-end availability.

The current LAST BUCK production gateway is browser-origin restricted to the official site, quota-limited and not a general-purpose public developer API. Use a gateway you control or have permission to access. Never put provider secrets in browser code. Do not circumvent CORS or rate limits. No npm registry publication yet.

## License and status

MIT applies only to the new SDK code and tests in this directory. Website, artwork, branding and other repository material are not included in that license. Beta research software, not investment advice.
