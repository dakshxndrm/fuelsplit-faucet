import { ethers } from "ethers";

const RPC_URL = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/";
const TREASURY_PRIVATE_KEY = process.env.TREASURY_PRIVATE_KEY;

const FUND_AMOUNT = "0.1";
const SKIP_IF_ABOVE = "0.05";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, message: "FuelSplit faucet is running." });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });

  if (!TREASURY_PRIVATE_KEY) {
    return res.status(500).json({ error: "Server is missing TREASURY_PRIVATE_KEY." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const address = body?.address;

  if (!address || !ethers.isAddress(address)) {
    return res.status(400).json({ error: "Provide a valid 'address'." });
  }

  try {
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const treasury = new ethers.Wallet(TREASURY_PRIVATE_KEY, provider);

    const balance = await provider.getBalance(address);
    if (balance > ethers.parseEther(SKIP_IF_ABOVE)) {
      return res.status(200).json({
        funded: false,
        reason: "Wallet already has gas.",
        balance: ethers.formatEther(balance),
      });
    }

    const treasuryBalance = await provider.getBalance(treasury.address);
    if (treasuryBalance < ethers.parseEther(FUND_AMOUNT)) {
      return res.status(503).json({
        error: "Treasury wallet is empty. Top it up from the Amoy faucet.",
        treasury: treasury.address,
      });
    }

    const tx = await treasury.sendTransaction({
      to: address,
      value: ethers.parseEther(FUND_AMOUNT),
    });
    await tx.wait();

    return res.status(200).json({ funded: true, txHash: tx.hash, amount: FUND_AMOUNT });
  } catch (err) {
    return res.status(500).json({ error: String(err?.message || err) });
  }
}
