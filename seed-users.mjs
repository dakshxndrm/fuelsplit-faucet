import { ethers } from "ethers";

// Seed test users on a network: fund a fresh wallet, create its profile (for a
// friend code), and register it on-chain. Usage:
//
//   node seed-users.mjs            # local (default)
//   node seed-users.mjs sepolia
//
// Local funds from Hardhat account #0 (publicly known key, local only). Sepolia
// funds from the treasury wallet in TREASURY_PRIVATE_KEY.
const PROFILE_URL = "https://fuelsplit-faucet.vercel.app/api/profile";

const NETWORKS = {
  local: {
    rpc: "http://127.0.0.1:8545",
    userRegistry: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
    fundAmount: "1.0", // fake POL — plenty locally
    funderKey: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
    users: ["Arjun", "Priya", "Ravi", "Neha", "Rohit"],
  },
  sepolia: {
    rpc: "https://ethereum-sepolia-rpc.publicnode.com",
    userRegistry: "0x445cdcFB111AbFfA5b239098B04178D6b5e94240",
    fundAmount: "0.03", // SepETH — enough to register on-chain
    funderKey: process.env.TREASURY_PRIVATE_KEY,
    users: ["Arjun", "Priya"],
  },
};

const net = process.argv[2] || "local";
const cfg = NETWORKS[net];
if (!cfg) {
  console.error(`Unknown network "${net}". Use "local" or "sepolia".`);
  process.exit(1);
}
if (!cfg.funderKey) {
  console.error("Missing funder key (set TREASURY_PRIVATE_KEY for sepolia).");
  process.exit(1);
}

const ABI = ["function register(string username, string referralCode) external"];
const provider = new ethers.JsonRpcProvider(cfg.rpc);
const funder   = new ethers.Wallet(cfg.funderKey, provider);

async function createProfile(address, displayName) {
  const res = await fetch(PROFILE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, displayName }),
  });
  const j = await res.json();
  if (j.error) throw new Error("Profile API: " + j.error);
  return j.code; // 6-char code
}

async function main() {
  try {
    await provider.getBlockNumber();
  } catch {
    console.error(`Cannot reach ${net} RPC at`, cfg.rpc);
    if (net === "local") console.error("    Is `npx hardhat node` running?");
    process.exit(1);
  }

  const bal = await provider.getBalance(funder.address);
  console.log("Funder:", funder.address, "|", ethers.formatEther(bal), "ETH\n");

  const registry = new ethers.Contract(cfg.userRegistry, ABI, funder);
  const results  = [];

  for (const displayName of cfg.users) {
    console.log(`=== ${displayName} ===`);
    const wallet = ethers.Wallet.createRandom().connect(provider);

    const ftx = await funder.sendTransaction({
      to: wallet.address,
      value: ethers.parseEther(cfg.fundAmount),
    });
    await ftx.wait();
    console.log("funded:", wallet.address);

    let code;
    try {
      code = await createProfile(wallet.address, displayName);
      console.log("code:", code);
    } catch (e) {
      console.log("profile failed:", e.message, "— using displayName as username");
      code = displayName.toLowerCase();
    }

    try {
      const rtx = await registry.connect(wallet).register(code, "");
      await rtx.wait();
      console.log("registered on-chain\n");
      results.push({ displayName, code, address: wallet.address });
    } catch (e) {
      console.log("register failed:", e.shortMessage || e.message, "\n");
    }
  }

  console.log("\n===== USERS READY — add them by CODE =====");
  for (const u of results) {
    console.log(`${u.displayName.padEnd(8)} code: ${u.code.padEnd(8)} wallet: ${u.address}`);
  }
}

main().catch(console.error);
