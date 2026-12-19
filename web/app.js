import * as StellarSdk from "@stellar/stellar-sdk";
const RPC = "https://soroban-testnet.stellar.org";
const server = new StellarSdk.rpc.Server(RPC);
const STATUS = ["Funded", "Proof submitted", "Released", "Refunded"];
let cfg, keys;
const $ = (id) => document.getElementById(id);
const log = (m) => { $("log").textContent = `${new Date().toLocaleTimeString()} ${m}\n` + $("log").textContent; };
const xlm = (s) => Number(s) / 1e7;

async function balance(pk) {
  const r = await fetch(`https://horizon-testnet.stellar.org/accounts/${pk}`);
  if (!r.ok) return "0";
  const a = await r.json();
  return a.balances.find(b => b.asset_type === "native")?.balance ?? "0";
}
async function simulate(method, args = []) {
  const acct = await server.getAccount(keys.sponsor.publicKey);
  const tx = new StellarSdk.TransactionBuilder(acct, { fee: StellarSdk.BASE_FEE, networkPassphrase: StellarSdk.Networks.TESTNET })
    .addOperation(new StellarSdk.Contract(cfg.contractId).call(method, ...args)).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return StellarSdk.scValToNative(sim.result.retval);
}
async function invoke(method, args, secret) {
  const signer = StellarSdk.Keypair.fromSecret(secret);
  const acct = await server.getAccount(signer.publicKey());
  let tx = new StellarSdk.TransactionBuilder(acct, { fee: StellarSdk.BASE_FEE, networkPassphrase: StellarSdk.Networks.TESTNET })
    .addOperation(new StellarSdk.Contract(cfg.contractId).call(method, ...args)).setTimeout(120).build();
  tx = await server.prepareTransaction(tx);
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  log(`${method} sent ${sent.hash}`);
  let res = await server.getTransaction(sent.hash);
  while (res.status === "NOT_FOUND") { await new Promise(r => setTimeout(r, 2000)); res = await server.getTransaction(sent.hash); }
  log(`${method} ${res.status} https://stellar.expert/explorer/testnet/tx/${sent.hash}`);
  return res;
}
const addr = pk => StellarSdk.nativeToScVal(pk, { type: "address" });
const str = s => StellarSdk.nativeToScVal(s, { type: "string" });
const i128 = n => StellarSdk.nativeToScVal(BigInt(n), { type: "i128" });
const u64 = n => StellarSdk.nativeToScVal(BigInt(n), { type: "u64" });

async function refresh() {
  try {
    const state = await (await fetch("/api/state")).json();
    for (const [role, balId, pkId] of [["sponsor","balSponsor","pkSponsor"],["creator","balCreator","pkCreator"],["agent","balAgent","pkAgent"]]) {
      $(pkId).textContent = keys[role].publicKey;
      $(balId).textContent = `${Number(state.balances[role]).toLocaleString()} XLM`;
    }
    $("campaigns").innerHTML = state.campaigns.slice().reverse().map(c => {
      const st = STATUS[c.status];
      return `<div class="camp"><b>#${c.id} ${c.title}</b> <span class="status ${st}">${st}</span>
        <div class="mut">${xlm(c.amount)} XLM · hashtag ${c.hashtag} · deadline ${new Date(c.deadline*1000).toLocaleString()}</div>
        <div class="mut">creator ${c.creator}</div>${c.proof ? `<div class="mut">proof: ${c.proof}</div>` : ""}</div>`;
    }).join("") || "No campaigns yet.";
    return;
  } catch (e) { log("state endpoint unavailable, reading chain directly"); }
  for (const [role, balId, pkId] of [["sponsor","balSponsor","pkSponsor"],["creator","balCreator","pkCreator"],["agent","balAgent","pkAgent"]]) {
    $(pkId).textContent = keys[role].publicKey;
    $(balId).textContent = `${Number(await balance(keys[role].publicKey)).toLocaleString()} XLM`;
  }
  const count = Number(await simulate("campaign_count"));
  const rows = [];
  for (let id = count - 1; id >= 0; id--) {
    const c = await simulate("get_campaign", [u64(id)]);
    const st = STATUS[Number(c.status)];
    rows.push(`<div class="camp"><b>#${id} ${c.title}</b> <span class="status ${st}">${st}</span>
      <div class="mut">${xlm(c.amount)} XLM · hashtag ${c.hashtag} · deadline ${new Date(Number(c.deadline)*1000).toLocaleString()}</div>
      <div class="mut">creator ${c.creator}</div>
      ${c.proof ? `<div class="mut">proof: ${c.proof}</div>` : ""}</div>`);
  }
  $("campaigns").innerHTML = rows.join("") || "No campaigns yet.";
}

cfg = await (await fetch("/config.json")).json();
keys = await (await fetch("/demo-keys.json")).json();
$("contractLine").innerHTML = `Contract <a target="_blank" href="https://stellar.expert/explorer/testnet/contract/${cfg.contractId}">${cfg.contractId}</a> · asset XLM (testnet SAC)`;
await refresh();

$("btnCreate").onclick = async () => {
  const deadline = Math.floor(Date.now()/1000) + Number($("fDays").value) * 86400;
  await invoke("create_campaign", [addr(keys.sponsor.publicKey), addr(keys.creator.publicKey),
    str($("fTitle").value), str($("fTag").value),
    i128(Math.round(Number($("fAmount").value) * 1e7)), u64(deadline)], keys.sponsor.secret);
  refresh();
};
$("btnSubmit").onclick = async () => {
  await invoke("submit_proof", [addr(keys.creator.publicKey), u64(Number($("fId").value)), str($("fProof").value)], keys.creator.secret);
  refresh();
};
$("btnAgent").onclick = async () => {
  const id = Number($("fId").value);
  const c = await simulate("get_campaign", [u64(id)]);
  const proof = String(c.proof || "");
  const pass = /https:\/\/[^\s]+/.test(proof)
    && proof.toLowerCase().includes(String(c.hashtag).toLowerCase())
    && Math.floor(Date.now()/1000) <= Number(c.deadline);
  log(`agent judged #${id}: ${pass ? "APPROVE" : "HOLD"}`);
  if (pass) { await invoke("approve_release", [addr(keys.agent.publicKey), u64(id)], keys.agent.secret); refresh(); }
};
$("btnFreighter").onclick = async () => {
  if (!window.freighterApi) { $("freighterState").textContent = "Freighter not detected — demo keys stay active (testnet only)."; return; }
  const { address } = await window.freighterApi.requestAccess();
  $("freighterState").textContent = `Freighter connected: ${address}`;
};