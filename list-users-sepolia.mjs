import { ethers } from "ethers";

// ── Config ──────────────────────────────────────────────
const RPC_URL       = "https://ethereum-sepolia-rpc.publicnode.com";
const USER_REGISTRY  = "0x445cdcFB111AbFfA5b239098B04178D6b5e94240";
const LOOKUP_URL     = "https://fuelsplit-faucet.vercel.app/api/lookup";
const CHUNK          = 45000; // stay under the 50k RPC limit

const ABI = [
  "event UserRegistered(address indexed wallet, string username, string referralCode)",
  "function getUser(address _wallet) view returns (tuple(string username, address walletAddress, string referralCode, address referredBy, bool isRegistered))"
];

const provider = new ethers.JsonRpcProvider(RPC_URL);
const registry = new ethers.Contract(USER_REGISTRY, ABI, provider);

async function lookupOffchain(address) {
  try {
    const res = await fetch(`${LOOKUP_URL}?address=${address}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Query UserRegistered events in 45k-block chunks to respect the RPC limit
async function getAllEvents() {
  const latest = await provider.getBlockNumber();
  const filter = registry.filters.UserRegistered();
  const all = [];

  // Scan the last ~500k blocks (plenty for a recently-deployed contract).
  // If your contract is older, raise this window.
  const WINDOW = 500000;
  let from = Math.max(0, latest - WINDOW);

  while (from <= latest) {
    const to = Math.min(from + CHUNK, latest);
    try {
      const evs = await registry.queryFilter(filter, from, to);
      all.push(...evs);
    } catch (e) {
      console.log(`  (skipped blocks ${from}-${to}: ${e.shortMessage || e.message})`);
    }
    from = to + 1;
  }
  return all;
}

async function main() {
  console.log("Reading registered users from UserRegistry on Sepolia...\n");

  const events = await getAllEvents();
  if (events.length === 0) {
    console.log("No registered users found in the scanned range.");
    return;
  }

  const seen = new Set();
  const rows = [];

  for (const ev of events) {
    const wallet = ev.args.wallet;
    if (seen.has(wallet.toLowerCase())) continue;
    seen.add(wallet.toLowerCase());

    let onchainName, onchainCode;
    try {
      const u = await registry.getUser(wallet);
      onchainName = u.username;
      onchainCode = u.referralCode;
    } catch {
      onchainName = ev.args.username;
      onchainCode = ev.args.referralCode;
    }

    const off = await lookupOffchain(wallet);

    rows.push({
      wallet,
      onchainName,
      onchainCode,
      displayName: off?.displayName ?? "—",
      friendCode:  off?.code ?? "—",
    });
  }

  console.log(`\nTotal registered users: ${rows.length}\n`);
  console.log(
    "DISPLAY NAME".padEnd(14) +
    "CODE".padEnd(8) +
    "ON-CHAIN NAME".padEnd(16) +
    "ON-CHAIN CODE".padEnd(14) +
    "WALLET"
  );
  console.log("-".repeat(100));
  for (const r of rows) {
    console.log(
      String(r.displayName).padEnd(14) +
      String(r.friendCode).padEnd(8) +
      String(r.onchainName).padEnd(16) +
      String(r.onchainCode).padEnd(14) +
      r.wallet
    );
  }

  console.log("\nNotes:");
  console.log("• DISPLAY NAME + CODE come from your Vercel/Redis profiles (6-char friend code).");
  console.log("• ON-CHAIN NAME + CODE come from the contract (8-char code).");
  console.log("• '—' means no matching Redis profile for that wallet.");
}

main().catch(console.error);