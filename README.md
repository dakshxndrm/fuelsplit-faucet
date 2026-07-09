# FuelSplitContracts 📜

**Solidity smart contracts powering [FuelSplit](https://github.com/dakshxndrm/Fuel_split)** — an Android expense-splitting app with an invisible blockchain backend.

Contracts are written in **Solidity 0.8.24** and deployed with **Hardhat v3** to **Ethereum Sepolia**.

---

## Table of Contents

- [Contracts overview](#contracts-overview)
- [Deployed addresses (Sepolia)](#deployed-addresses-sepolia)
- [Contract responsibilities](#contract-responsibilities)
- [Design decisions](#design-decisions)
- [Getting started](#getting-started)
- [Hardhat v3 notes (important!)](#hardhat-v3-notes-important)
- [Deployment](#deployment)
- [Local development](#local-development)
- [Known bugs (deferred)](#known-bugs-deferred)
- [Security notes](#security-notes)
- [License](#license)

---

## Contracts overview

```
UserRegistry        — identity: wallet ↔ friend-code registration
ReferralRegistry    — referral tracking between registered users
GroupFactory        — deploys a fresh ExpenseLedger per group
ExpenseLedger       — per-group pairwise net-balance ledger + settlements
                      (never deployed standalone; factory-only)
```

## Deployed addresses (Sepolia)

| Contract | Address | Explorer |
|---|---|---|
| `UserRegistry` | `0x445cdcFB111AbFfA5b239098B04178D6b5e94240` | [Etherscan](https://sepolia.etherscan.io/address/0x445cdcFB111AbFfA5b239098B04178D6b5e94240) |
| `ReferralRegistry` | `0xAEe80837cF44C013cBBc22dDb585d0E7AD84509B` | [Etherscan](https://sepolia.etherscan.io/address/0xAEe80837cF44C013cBBc22dDb585d0E7AD84509B) |
| `GroupFactory` | `0xC8304EBe6B179BA9C2B1A9aEBC311c82008431d2` | [Etherscan](https://sepolia.etherscan.io/address/0xC8304EBe6B179BA9C2B1A9aEBC311c82008431d2) |

Treasury/deployer wallet: `0xA4cF58d66554684450A55f0dD702f1CeDfA47C57`

> `ExpenseLedger` instances are deployed dynamically by `GroupFactory` — one per group. Find them via the factory's group-creation events.

## Contract responsibilities

### `UserRegistry`
- Registers a wallet address and assigns an auto-generated **8-character friend code**
- Charset excludes ambiguous characters (`0/O/1/I/L`) for human readability
- Membership/identity checks for other contracts

### `ReferralRegistry`
- Records who referred whom, keyed by registered users

### `GroupFactory`
- `createGroup(...)` deploys a new `ExpenseLedger` and registers members
- Emits creation events the app uses to discover groups

### `ExpenseLedger` (per group)
- **Expense recording** — payer, amount, split members stored on-chain
- **Pairwise net balances** — new debt cancels reverse debt first (A owes B ₹200, B incurs ₹500 to A → stored as B owes A ₹300)
- **Settlements** — recorded permanently; actual money moves off-chain (UPI/cash)
- **Events** for every action — the app rebuilds state from events, no polling

## Design decisions

| Decision | Choice | Why |
|---|---|---|
| Chain | Ethereum Sepolia | Superior faucet ecosystem vs. Base Sepolia — esp. the [PoW faucet](https://sepolia-faucet.pk910.de) (no mainnet balance required) |
| Group model | Contract-per-group via factory | Isolated state + event streams per group |
| Debt simplification | Off-chain (in the Android app) | Graph algorithms on-chain are prohibitively gas-expensive |
| Settlement | Record-only (no token transfer) | Users pay via UPI/cash; crypto stays invisible |
| Redeployments | Batched | All contract fixes ship in a single gas-paying deployment run |

## Getting started

### Prerequisites

- Node.js 18+
- npm

### Install

```powershell
cd C:\Users\Daksh\FuelSplitContracts
npm install
```

### Environment

Create a `.env` (gitignored — **never** hardcode keys in `hardhat.config.ts`):

```
SEPOLIA_RPC_URL=<your RPC endpoint>
DEPLOYER_PRIVATE_KEY=<treasury wallet key>
DEPLOY_NETWORK=sepolia
```

## Hardhat v3 notes (important!)

This project uses **Hardhat v3**, which has **breaking changes from v2**:

- ❌ No `--network` CLI flag for scripts
- ✅ Target network is selected **in code** via `network.connect(targetNetwork)`, driven by the `DEPLOY_NETWORK` environment variable
- ✅ Project uses **ESM** module format (`.mjs` / `"type": "module"`)

Example pattern used by the deploy scripts:

```js
const targetNetwork = process.env.DEPLOY_NETWORK ?? "hardhatMainnet";
const { ethers } = await network.connect(targetNetwork);
```

## Deployment

```powershell
# Sepolia
$env:DEPLOY_NETWORK="sepolia"
node scripts/deploy.mjs   # or: npx hardhat run scripts/deploy.mjs
```

After deploying:

1. Copy the printed addresses into the Android app's `Config.java`
2. Update the faucet backend if the treasury/contracts changed
3. Verify on Etherscan

> **Batching rule:** redeployments cost gas. All pending contract changes (see [Known bugs](#known-bugs-deferred)) ship together in one run.

## Local development

```powershell
# Terminal 1 — local chain
npx hardhat node

# Terminal 2 — deploy to it
$env:DEPLOY_NETWORK="localhost"
node scripts/deploy.mjs

# Re-seed test users (friend codes persist in Redis, chain state doesn't)
node seed-users.mjs
```

The Android device reaches the local node through `adb reverse tcp:8545 tcp:8545`.

## Known bugs (deferred)

Documented and intentionally deferred to a **single bundled redeployment** (to avoid paying deployment gas twice):

1. **`ExpenseLedger.addExpense`** — does not verify the payer is present in `_splitMembers`. If the payer is omitted from the split list, the payer's own share silently drops to zero, skewing balances.
2. **`UserRegistry._generateCode`** — no collision guard on the 8-hex-char code. A collision is improbable but would overwrite/conflict identity mappings.

**Planned fix:** both patches land in one deployment run; app config updated in the same commit.

## Security notes

- 🔐 Private keys live only in `.env` (gitignored). A previously exposed key led to full retirement of that wallet — the current treasury wallet (`0xA4cF...7C57`) was created fresh and has never touched the repo.
- Contracts are unaudited testnet code — do not deploy to mainnet as-is.
- All balances are publicly readable on-chain (acceptable for a testnet demo).

## License

MIT — see [LICENSE](LICENSE).

---

*Part of the FuelSplit project by Daksh ([@dakshxndrm](https://github.com/dakshxndrm)).*
