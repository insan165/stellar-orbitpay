# OrbitPay — AI agent payroll for creators on Stellar

Indonesian creators get paid by brands and agencies across borders — slowly,
expensively, and with endless invoice chasing. OrbitPay turns a content
milestone into an on-chain escrow on Stellar: the sponsor funds it up front,
the creator submits proof of work, and a verifier **AI agent** checks the
proof and releases payment in seconds. No 30-day waits, no wire fees, no
"payment is processing" screenshots.

Built for **Stellar Hacks: Full Orbit** (Dec 2026). Everything below runs on
**Stellar testnet** today.

![OrbitPay dashboard](screenshot.png)

## How it works

```
Sponsor ──create_campaign(amount, hashtag, deadline)──▶ Soroban escrow
Creator ──submit_proof(post link + hashtag)──────────▶ escrow (Submitted)
Agent   ──judges proof (URL? hashtag? in time?)──────▶ approve_release
Escrow  ──250 XLM────────────────────────────────────▶ Creator
        └── refund to sponsor if deadline passes unreleased
```

1. **Escrow contract (Soroban, Rust)** — `contracts/orbitpay/src/lib.rs`.
   Milestone campaigns with sponsor, creator, title, required hashtag,
   amount, deadline, status (`Funded → Proof submitted → Released`, or
   `Refunded` after deadline). Funds move into the contract at creation and
   only leave via `approve_release` (agent or sponsor) or `refund`.
2. **Verifier agent** — `agent/verifier.mjs`. A transparent rule-based agent
   (honestly: not an LLM on-chain). It scans submitted campaigns, checks
   three public rules — valid https proof link, required hashtag present,
   before deadline — logs its reasoning, and calls `approve_release` with
   its own keypair when all pass.
3. **Web dashboard** — `web/index.html`. Sponsor / creator / agent balances,
   create-milestone form, submit-proof form, run-agent button, live
   on-chain campaign list with explorer links. Freighter connect if
   installed; otherwise clearly-labelled testnet demo keys sign locally.

## Live on testnet (verifiable)

| Thing | Value |
|---|---|
| Contract ID | `CDY5AZPHQPAE4QID2TTWSAYFOSBPXD5Y6WPHSTAJBMQ335J2GX5HLKSR` |
| Asset | Native XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Upload WASM tx | [`f1c36767…`](https://stellar.expert/explorer/testnet/tx/f1c36767093f0bc07222222cc95384adedf9e1d0b926c35a774c7f9089274fd9) |
| Deploy tx | [`5db77e1b…`](https://stellar.expert/explorer/testnet/tx/5db77e1bced02996c355b1353aeabd03a5998f4977e4aa1bc8ef4f8edb79a78c) |
| Initialize tx | [`d7e49941…`](https://stellar.expert/explorer/testnet/tx/d7e4994170f8c2774e39c951eb9770357cd5763351f58fe870b8d1f61d4fbcbe) |
| Create campaign #0 (250 XLM escrow) | [`e802e30b…`](https://stellar.expert/explorer/testnet/tx/e802e30b4bb2fb1e7619df3a298e8e4244517f2778233e356a92b53e2666016d) |
| Creator submits proof | [`dded5447…`](https://stellar.expert/explorer/testnet/tx/dded54471381a706ed5ebfe8c88c6b1658b206971402b62dbdc1b630c617ac7f) |
| Agent approves → release | [`545b0fa3…`](https://stellar.expert/explorer/testnet/tx/545b0fa3ede8a8c7b01a5d87848e0134182cbbea37e0496bf16b64ae30f21f0c) |

Demo result: creator balance 10,000 → 10,249.995 XLM (250 XLM milestone
minus the proof-submission fee).

## Run it (one command each)

```bash
npm install
npm run demo    # friendbot-fund demo keys, create milestone, submit proof,
                # run verifier agent, release payment — prints every tx
npm run web     # dashboard at http://localhost:4173
npm run agent   # verifier agent in watch mode (30s sweep)
```

Contract tests (Rust + soroban-sdk):

```bash
cd contracts/orbitpay && cargo test   # full milestone flow + refund flow
```

Rebuild + redeploy the contract:

```bash
stellar contract build --manifest-path contracts/orbitpay/Cargo.toml
node scripts/deploy.mjs   # uploads WASM, creates instance, writes config.json
```

Demo keys are generated locally into `.demo-keys.json` (git-ignored,
testnet-only, friendbot-funded). **Never** use them on mainnet.

## What's real vs. mock

Real: the Soroban contract, testnet deployment, escrow funding, proof
submission, agent approval, release and refund paths, dashboard reading
live chain state. Mock/limited: the agent is rule-based (link + hashtag +
deadline), not content-aware; the asset is testnet XLM, not USDC; demo keys
sign in the browser instead of a production wallet flow (Freighter connect
is wired, signing via Freighter is next).

## Roadmap

- **Mainnet USDC** escrow (same contract, USDC SAC) with anchor off-ramp to
  IDR for Indonesian creators.
- **x402 agent payments**: let brands' AI agents discover, fund and verify
  creator milestones machine-to-machine, paying per verified post.
- Content-aware verification (fetch the post, check engagement + brand
  safety with an LLM, keep the on-chain decision + reasoning hash).
- Multi-milestone campaigns, partial releases, dispute window before refund.
- Freighter-first signing and creator profiles/reputation from release
  history.

## Layout

```
contracts/orbitpay/   Soroban escrow contract (Rust) + tests
agent/verifier.mjs    rule-based verifier agent
web/                  dashboard (static, bundled SDK)
scripts/              deploy, end-to-end demo, local server, shared lib
config.json           testnet contract + asset ids
SUBMISSION.md         DoraHacks submission text
```
