#!/usr/bin/env node
// Deploy OrbitPay WASM to Stellar testnet via the JS SDK
// (upload wasm -> create contract instance). Writes config.json.
import { readFileSync } from "node:fs";
import * as StellarSdk from "@stellar/stellar-sdk";
import { loadOrCreateKeys, RPC_URL, NETWORK_PASSPHRASE, EXPLORER, saveConfig } from "./lib.mjs";

const server = new StellarSdk.rpc.Server(RPC_URL);
const keys = loadOrCreateKeys();
const signer = StellarSdk.Keypair.fromSecret(keys.sponsor.secret);
const wasm = readFileSync(new URL("../contracts/orbitpay/target/wasm32v1-none/release/orbitpay.wasm", import.meta.url));

async function submit(op, label) {
  const account = await server.getAccount(signer.publicKey());
  let tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE,
  }).addOperation(op).setTimeout(120).build();
  tx = await server.prepareTransaction(tx);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`${label}: ${JSON.stringify(sent)}`);
  let res = await server.getTransaction(sent.hash);
  for (let i = 0; i < 40 && res.status === "NOT_FOUND"; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    res = await server.getTransaction(sent.hash);
  }
  if (res.status !== "SUCCESS") throw new Error(`${label} tx ${sent.hash} ${res.status}`);
  console.log(`${label} tx ${sent.hash} ${EXPLORER}/tx/${sent.hash}`);
  return { ...res, hash: sent.hash };
}

const upload = await submit(
  StellarSdk.Operation.uploadContractWasm({ wasm }),
  "upload_wasm",
);
const wasmHash = StellarSdk.scValToNative(upload.returnValue);
console.log("wasm hash", Buffer.from(wasmHash).toString("hex"));

const create = await submit(
  StellarSdk.Operation.createCustomContract({
    address: StellarSdk.Address.fromString(signer.publicKey()),
    wasmHash,
    salt: StellarSdk.hash(Buffer.from("orbitpay-v1")),
  }),
  "create_contract",
);
const contractId = StellarSdk.Address.fromScVal(create.returnValue).toString();
console.log("contract id", contractId);

// Native XLM SAC on testnet
const tokenId = StellarSdk.Asset.native().contractId(NETWORK_PASSPHRASE);
console.log("native token SAC", tokenId);

saveConfig({
  network: "testnet",
  contractId,
  tokenId,
  deployTx: create.hash ?? null,
  initialized: false,
});
