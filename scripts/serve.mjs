#!/usr/bin/env node
// Tiny static server for the OrbitPay demo dashboard.
// Serves web/, config.json, and the TESTNET-ONLY demo keys so the page can
// sign demo transactions. Never run this pattern with mainnet keys.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { loadConfig, loadOrCreateKeys, balanceXlm, simulateContract, u64 } from "./lib.mjs";

const root = new URL("..", import.meta.url);
const files = {
  "/": ["web/index.html", "text/html"],
  "/config.json": ["config.json", "application/json"],
  "/app.bundle.js": ["web/app.bundle.js", "text/javascript"],
  "/demo-keys.json": [".demo-keys.json", "application/json"],
};
const port = process.env.PORT || 4173;
createServer(async (req, res) => {
  if (req.url === "/api/state") {
    try {
      const cfg = loadConfig(); const keys = loadOrCreateKeys();
      const balances = {};
      for (const [role, k] of Object.entries(keys)) balances[role] = await balanceXlm(k.publicKey);
      const count = Number(await simulateContract({ contractId: cfg.contractId, method: "campaign_count", sourcePublicKey: keys.sponsor.publicKey }));
      const campaigns = [];
      for (let id = 0; id < count; id++) {
        const c = await simulateContract({ contractId: cfg.contractId, method: "get_campaign", args: [u64(id)], sourcePublicKey: keys.sponsor.publicKey });
        campaigns.push({ id, title: c.title, hashtag: c.hashtag, amount: String(c.amount), deadline: Number(c.deadline), status: Number(c.status), creator: c.creator, proof: c.proof });
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ balances, campaigns }));
    } catch (e) { res.writeHead(500).end(String(e)); }
    return;
  }
  const entry = files[req.url];
  if (!entry) { res.writeHead(404).end("not found"); return; }
  const path = new URL(entry[0], root);
  if (!existsSync(path)) { res.writeHead(404).end("missing — run npm run demo first"); return; }
  res.writeHead(200, { "content-type": entry[1] });
  res.end(readFileSync(path));
}).listen(port, () => console.log(`OrbitPay dashboard http://localhost:${port}`));
