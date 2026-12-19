#!/usr/bin/env node
// End-to-end demo on Stellar testnet:
//   fund demo keys (friendbot) -> initialize contract (once) ->
//   sponsor creates + funds a milestone -> creator submits proof ->
//   verifier agent approves -> escrow releases to creator.
// Prints every tx hash with an explorer link.
import { execFileSync } from "node:child_process";
import {
  loadConfig, saveConfig, loadOrCreateKeys, friendbot, balanceXlm,
  simulateContract, invokeContract, addr, str, i128, u64, xlm, EXPLORER,
} from "./lib.mjs";

const cfg = loadConfig();
const keys = loadOrCreateKeys();
console.log("Roles (testnet-only demo keys):");
for (const [role, k] of Object.entries(keys)) console.log(`  ${role}: ${k.publicKey}`);

for (const [role, k] of Object.entries(keys)) {
  const bal = await balanceXlm(k.publicKey);
  if (Number(bal) < 100) {
    console.log(`friendbot -> ${role}`);
    await friendbot(k.publicKey);
  }
}

if (!cfg.initialized) {
  const { hash } = await invokeContract({
    contractId: cfg.contractId, method: "initialize",
    args: [addr(keys.sponsor.publicKey), addr(cfg.tokenId), addr(keys.agent.publicKey)],
    signerSecret: keys.sponsor.secret,
  });
  console.log(`initialize tx ${hash} ${EXPLORER}/tx/${hash}`);
  cfg.initialized = true;
  cfg.agent = keys.agent.publicKey;
  saveConfig(cfg);
}

const deadline = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
const amount = 250_0000000; // 250 XLM in stroops
const before = await balanceXlm(keys.creator.publicKey);

const created = await invokeContract({
  contractId: cfg.contractId, method: "create_campaign",
  args: [
    addr(keys.sponsor.publicKey), addr(keys.creator.publicKey),
    str("Launch reel for OrbitPay"), str("#OrbitPayDemo"),
    i128(amount), u64(deadline),
  ],
  signerSecret: keys.sponsor.secret,
});
console.log(`create_campaign tx ${created.hash} ${EXPLORER}/tx/${created.hash}`);

const count = Number(await simulateContract({
  contractId: cfg.contractId, method: "campaign_count",
  sourcePublicKey: keys.sponsor.publicKey,
}));
const id = count - 1;
console.log(`campaign id ${id}, escrow ${xlm(amount)} XLM, deadline ${new Date(deadline * 1000).toISOString()}`);

const proof = "https://x.com/nathanmy5321/status/2133759081261519292 #OrbitPayDemo";
const submitted = await invokeContract({
  contractId: cfg.contractId, method: "submit_proof",
  args: [addr(keys.creator.publicKey), u64(id), str(proof)],
  signerSecret: keys.creator.secret,
});
console.log(`submit_proof tx ${submitted.hash} ${EXPLORER}/tx/${submitted.hash}`);

console.log("running verifier agent...");
execFileSync("node", ["agent/verifier.mjs", "--once"], { stdio: "inherit" });

const after = await balanceXlm(keys.creator.publicKey);
console.log(`creator balance ${before} -> ${after} XLM`);
cfg.lastDemo = { campaignId: id, createTx: created.hash, submitTx: submitted.hash };
saveConfig(cfg);
