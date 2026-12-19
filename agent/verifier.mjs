#!/usr/bin/env node
// OrbitPay verifier agent (rule-based, transparent — not an LLM on-chain).
//
// Watches the OrbitPay escrow contract for campaigns in "Proof submitted"
// state, checks the proof against public rules, and if every rule passes,
// calls approve_release with the agent's testnet keypair so the escrow
// pays the creator. Every decision is logged with its reasons.
//
// Rules:
//   1. proof contains a valid https URL
//   2. proof contains the campaign's required hashtag (case-insensitive)
//   3. campaign deadline has not passed
//
// Usage: node agent/verifier.mjs [--once]
import {
  loadConfig, loadOrCreateKeys, simulateContract, invokeContract,
  u64, addr, STATUS, xlm, EXPLORER,
} from "../scripts/lib.mjs";

const once = process.argv.includes("--once");
const cfg = loadConfig();
const keys = loadOrCreateKeys();

function judge(campaign, nowSec) {
  const reasons = [];
  const proof = String(campaign.proof ?? "");
  const hasUrl = /https:\/\/[^\s]+/.test(proof);
  reasons.push(`url: ${hasUrl ? "ok" : "missing"}`);
  const tag = String(campaign.hashtag ?? "");
  const hasTag = tag.length > 0 && proof.toLowerCase().includes(tag.toLowerCase());
  reasons.push(`hashtag ${tag}: ${hasTag ? "ok" : "missing"}`);
  const inTime = nowSec <= Number(campaign.deadline);
  reasons.push(`deadline: ${inTime ? "ok" : "passed"}`);
  return { pass: hasUrl && hasTag && inTime, reasons };
}

async function sweep() {
  const count = Number(await simulateContract({
    contractId: cfg.contractId, method: "campaign_count",
    sourcePublicKey: keys.agent.publicKey,
  }));
  const nowSec = Math.floor(Date.now() / 1000);
  console.log(`[agent] ${new Date().toISOString()} scanning ${count} campaign(s)`);
  for (let id = 0; id < count; id++) {
    const c = await simulateContract({
      contractId: cfg.contractId, method: "get_campaign", args: [u64(id)],
      sourcePublicKey: keys.agent.publicKey,
    });
    console.log(`[agent] #${id} "${c.title}" ${xlm(c.amount)} XLM status=${STATUS[Number(c.status)]}`);
    if (Number(c.status) !== 1) continue;
    const { pass, reasons } = judge(c, nowSec);
    console.log(`[agent]   proof="${c.proof}" -> ${pass ? "APPROVE" : "HOLD"} (${reasons.join(", ")})`);
    if (!pass) continue;
    const { hash } = await invokeContract({
      contractId: cfg.contractId, method: "approve_release",
      args: [addr(keys.agent.publicKey), u64(id)],
      signerSecret: keys.agent.secret,
    });
    console.log(`[agent]   released ${xlm(c.amount)} XLM to ${c.creator}`);
    console.log(`[agent]   tx ${hash} ${EXPLORER}/tx/${hash}`);
  }
}

await sweep();
if (!once) {
  console.log("[agent] watching every 30s (Ctrl-C to stop)");
  setInterval(() => sweep().catch((e) => console.error("[agent]", e.message)), 30_000);
}
