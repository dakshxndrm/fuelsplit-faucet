# fuelsplit-faucet ⛽🔌

**Serverless gas faucet + identity backend for [FuelSplit](https://github.com/dakshxndrm/Fuel_split).**

This is the piece that makes the blockchain *invisible*: it sponsors gas for every user from a treasury wallet and maps human-friendly friend codes to wallet addresses — so app users never buy ETH, never see an address, and never know a chain is involved.

Built on **Vercel serverless functions** with **Upstash Redis** for persistence.

---

## Table of Contents

- [What this service does](#what-this-service-does)
- [API endpoints](#api-endpoints)
- [Architecture](#architecture)
- [Spend-cap design (the important part)](#spend-cap-design-the-important-part)
- [Data model (Redis)](#data-model-redis)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Local development](#local-development)
- [Deployment](#deployment)
- [Security](#security)
- [Failure modes & handling](#failure-modes--handling)
- [License](#license)

---

## What this service does

| Job | How |
|---|---|
| **Sponsor gas** | `/api/fund` sends Sepolia ETH from a treasury wallet to freshly created app wallets so they can transact |
| **Identity** | `/api/profile` and `/api/lookup` store and resolve friend-code ↔ address mappings in Redis |
| **Abuse control** | Redis-backed **daily spend caps** with an atomic reservation/rollback pattern |

The Android app calls `/api/fund` right after generating a wallet, then polls the wallet balance (`waitForGas()`, up to 15 × 2s) before sending its first transaction.

## API endpoints

### `POST /api/fund`
Funds a wallet with a fixed amount of Sepolia ETH from the treasury.

- **Input:** target wallet address
- **Checks:** daily spend cap (Redis), address validity
- **Output:** tx hash on success; structured error otherwise

### `POST /api/profile`
Creates/updates a user profile: friend code, display name, wallet address.

### `GET /api/lookup`
Resolves a friend code to its wallet address (used when adding members to groups).

## Architecture

```
Android app
    │  HTTPS
    ▼
┌─────────────────────────────────────┐
│ Vercel serverless functions         │
│  /api/fund     /api/profile         │
│  /api/lookup                        │
└──────┬───────────────────┬──────────┘
       │                   │
       ▼                   ▼
 Upstash Redis       Ethereum Sepolia
 • friend codes      • treasury wallet
 • daily caps          sends gas ETH
```

**Key property:** friend-code data in Redis **persists even when the local dev chain resets** — which is why `seed-users.mjs` only re-seeds on-chain registrations, not identities.

## Spend-cap design (the important part)

A naive implementation reserves quota *before* sending — and a failed send then permanently burns daily quota. This service uses an **atomic reservation/rollback pattern**:

```
1. Atomically reserve amount against today's cap (Redis)
2. Attempt the on-chain send
3a. Send confirmed  → reservation stands
3b. ANY failure     → roll back the reservation
```

The invariant: **quota is only consumed by ETH that actually left the treasury.** Every failure path — RPC error, timeout, nonce clash, invalid address — releases the reservation, so failed requests never eat the day's budget.

## Data model (Redis)

| Key pattern | Value | Purpose |
|---|---|---|
| `profile:<friendCode>` | JSON (name, address, …) | Identity lookup |
| `spend:<YYYY-MM-DD>` | integer (wei spent) | Daily cap accounting |

*(Adjust names to match your actual keys if they differ.)*

## Getting started

### Prerequisites

- Node.js 18+
- Vercel CLI (`npm i -g vercel`)
- An Upstash Redis database
- A funded Sepolia treasury wallet (top up via the [PoW faucet](https://sepolia-faucet.pk910.de))

### Install

```powershell
cd C:\Users\Daksh\fuelsplit-faucet
npm install
```

## Environment variables

Set in Vercel dashboard (Production) and `.env.local` (dev):

```
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
SEPOLIA_RPC_URL=...
TREASURY_PRIVATE_KEY=...        # treasury: 0xA4cF58d66554684450A55f0dD702f1CeDfA47C57
FUND_AMOUNT_WEI=...             # per-request grant
DAILY_CAP_WEI=...               # total treasury spend per day
```

**Never commit `TREASURY_PRIVATE_KEY`.** (See [Security](#security) — this project has scar tissue here.)

## Local development

```powershell
vercel dev --listen 3000
```

Expose it to the physical Android device:

```powershell
adb reverse tcp:3000 tcp:3000
```

The app (with `USE_LOCAL = true` in `Config.java`) then hits `http://localhost:3000` from the device.

## Deployment

```powershell
vercel --prod
```

Post-deploy checklist:

- [ ] Env vars set in Vercel for Production
- [ ] Treasury wallet has enough Sepolia ETH
- [ ] `DAILY_CAP_WEI` sane for expected demo traffic
- [ ] Test `/api/fund` with a throwaway address; confirm tx on Etherscan
- [ ] Confirm rollback: point at a bad RPC URL, verify quota isn't consumed

## Security

- 🔑 **Key hygiene:** a private key was once hardcoded in a config file and potentially exposed. That wallet is fully retired; the current treasury wallet was created fresh in MetaMask and exists only in env vars.
- 🧢 **Daily caps** bound worst-case treasury drain even under abuse.
- 🧾 Treasury holds *testnet* ETH only — blast radius is bounded by design.
- Consider adding per-address cooldowns and simple request signing if this ever fronts real value.

## Failure modes & handling

| Failure | Behavior |
|---|---|
| RPC timeout / node lag | Send fails → cap reservation rolled back → app retries |
| Daily cap reached | `/api/fund` returns structured error; app surfaces a friendly message |
| Duplicate fund request | Wallet already funded → app's `waitForGas()` finds balance, proceeds |
| Redis unavailable | Fund requests refused (fail-closed) — treasury never spends unaccounted |

## License

MIT — see [LICENSE](LICENSE).

---

*Part of the FuelSplit project by Daksh ([@dakshxndrm](https://github.com/dakshxndrm)).*
