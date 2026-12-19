// Shared helpers: testnet config, demo keypairs, Soroban invocation.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import * as StellarSdk from "@stellar/stellar-sdk";

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
export const EXPLORER = "https://stellar.expert/explorer/testnet";

const CONFIG_PATH = new URL("../config.json", import.meta.url);
const KEYS_PATH = new URL("../.demo-keys.json", import.meta.url);

export function loadConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
}
export function saveConfig(cfg) {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + "\n");
}

// Demo keypairs are TESTNET-ONLY throwaway keys, generated locally and
// funded by friendbot. Never use them on mainnet.
export function loadOrCreateKeys() {
  if (existsSync(KEYS_PATH)) return JSON.parse(readFileSync(KEYS_PATH, "utf8"));
  const keys = {};
  for (const role of ["sponsor", "creator", "agent"]) {
    const kp = StellarSdk.Keypair.random();
    keys[role] = { publicKey: kp.publicKey(), secret: kp.secret() };
  }
  writeFileSync(KEYS_PATH, JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
  return keys;
}

export async function friendbot(publicKey) {
  const res = await fetch(`https://friendbot.stellar.org/?addr=${publicKey}`);
  if (!res.ok) throw new Error(`friendbot failed for ${publicKey}: ${res.status}`);
  return res.json();
}

export async function balanceXlm(publicKey) {
  const res = await fetch(`${HORIZON_URL}/accounts/${publicKey}`);
  if (!res.ok) return "0";
  const acct = await res.json();
  const native = acct.balances.find((b) => b.asset_type === "native");
  return native ? native.balance : "0";
}

const server = new StellarSdk.rpc.Server(RPC_URL);

export async function invokeContract({ contractId, method, args = [], signerSecret }) {
  const signer = StellarSdk.Keypair.fromSecret(signerSecret);
  const account = await server.getAccount(signer.publicKey());
  const contract = new StellarSdk.Contract(contractId);
  let tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();
  tx = await server.prepareTransaction(tx);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`send ${method} failed: ${JSON.stringify(sent)}`);
  let result = await server.getTransaction(sent.hash);
  for (let i = 0; i < 30 && result.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    result = await server.getTransaction(sent.hash);
  }
  if (result.status !== "SUCCESS") {
    throw new Error(`${method} tx ${sent.hash} status ${result.status}`);
  }
  return { hash: sent.hash, returnValue: result.returnValue };
}

export async function simulateContract({ contractId, method, args = [], sourcePublicKey }) {
  const account = await server.getAccount(sourcePublicKey);
  const contract = new StellarSdk.Contract(contractId);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) {
    throw new Error(`simulate ${method}: ${sim.error}`);
  }
  return StellarSdk.scValToNative(sim.result.retval);
}

export const addr = (pk) => StellarSdk.nativeToScVal(pk, { type: "address" });
export const str = (s) => StellarSdk.nativeToScVal(s, { type: "string" });
export const i128 = (n) => StellarSdk.nativeToScVal(BigInt(n), { type: "i128" });
export const u64 = (n) => StellarSdk.nativeToScVal(BigInt(n), { type: "u64" });

export const STATUS = ["Funded", "Proof submitted", "Released", "Refunded"];
export const xlm = (stroops) => (Number(stroops) / 1e7).toString();
