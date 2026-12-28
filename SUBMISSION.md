# DoraHacks submission — Stellar Hacks: Full Orbit

**Title:** OrbitPay — AI agent payroll for creators on Stellar

**Track:** Open / payments + AI agents (pick the closest track in the form)

**GitHub repo:** https://github.com/insan165/stellar-orbitpay

**Demo video:** `<optional — record npm run demo + dashboard, paste link>`

## Description (paste-ready)

Indonesian creators are paid by brands and agencies across borders —
slowly, expensively, and with endless invoice chasing. OrbitPay turns a
content milestone into an on-chain escrow on Stellar.

A sponsor funds a milestone (amount, required hashtag, deadline) into a
Soroban escrow contract. The creator submits proof of work — a post link.
A verifier AI agent checks the proof against transparent rules (valid link,
required hashtag, before deadline), logs its reasoning, and calls
`approve_release` on-chain; the escrow pays the creator in seconds. If the
deadline passes unreleased, the sponsor refunds. No invoices, no 30-day
waits, no wire fees.

Working on Stellar testnet today, end to end:

- Soroban contract (Rust, tested): `CDY5AZPHQPAE4QID2TTWSAYFOSBPXD5Y6WPHSTAJBMQ335J2GX5HLKSR`
- Deploy tx: `5db77e1bced02996c355b1353aeabd03a5998f4977e4aa1bc8ef4f8edb79a78c`
- 250 XLM milestone created: `e802e30b4bb2fb1e7619df3a298e8e4244517f2778233e356a92b53e2666016d`
- Creator proof submitted: `dded54471381a706ed5ebfe8c88c6b1658b206971402b62dbdc1b630c617ac7f`
- Agent approved, escrow released: `545b0fa3ede8a8c7b01a5d87848e0134182cbbea37e0496bf16b64ae30f21f0c`

Run it: `npm install && npm run demo` (full flow with tx links), then
`npm run web` for the dashboard. The verifier agent is honestly rule-based
today; roadmap is mainnet USDC escrow with IDR off-ramp, x402
machine-to-machine agent payments, and content-aware LLM verification with
the decision anchored on-chain.

## Checklist before submitting (deadline 30 Dec 2026, 03:00 WIB)

- [x] Push this repo to a public GitHub repo, paste URL above
- [ ] Optional: record a 60–90s demo video, paste link above
- [x] Submit on DoraHacks with title/description/track above (submitted before 28 Dec 2026 check; deadline 30 Dec 03:00 WIB)
