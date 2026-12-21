# NEUS — NEE Muse 🐯🦞 (testnet only)

Built 2026-12-15 night on Nee's order. Testnet activity only, no real value.

> **Motto: DYOR — build real organic, free zero costs only. Just build. 🦞**

## Mainnet-grade standards (pivot 2026-12-21)
From 2026-12-21 NEUS is run to mainnet-grade standards on testnet, because it may
go to mainnet someday: security first (verified contracts, kill switches, sealed
keys, secrets never in repos/chat), transparency (public frontend, explorer links,
honest labeling), and risk limits (gas floors, caps, cooldowns).
**Wash-trading snipers were STOPPED on 2026-12-21** (STOP-<chain> + STOP-fuel-topup).
Activity from then on is organic only: the diversity pack (varied contracts,
amounts and random timing) and real usage. Historical sniper volume
(2026-12-15 to 2026-12-21) was testnet simulation against our own pool with our
own wallet — it is labeled as such and must never be presented as organic
demand, market volume, or price discovery. NEUS is not for sale, has no monetary
value, and no profit/return is promised or implied. Any future mainnet version
requires a clean redesign, audit, and legal review first — never a switch flip.

## Per chain (9 live)
Sepolia, Hoodi, LitVM LiteForge, DogeOS, Celo Sepolia, Robinhood testnet, Elyon (admintestnet),
Arc testnet (5042002, native USDC 18-dec, WUSDC pair, added 2026-12-15 night),
Tempo Moderato (42431, NO native token/value transfers revert — NEUS/pathUSD pair +
NeusTempoRouter ERC20-in, fees in pathUSD, added 2026-12-15 night).
Each has: NEUS soulbound token (NEE Muse / NEUS, wallet transfers revert "NEUS soulbound";
only whitelisted pair/router/staking may move it), NEUS NFT (ERC-721 soulbound,
"NEE Muse - NEUS", token #1 minted to burner, SVG logo data-URI metadata — no IPFS pinning),
own WrappedNative, own Uniswap-V2-style factory + NEUS/Wrapped pair, router
(add/remove liquidity = withdrawable/removable), LP staking (stackable, 0.01 NEUS/sec rewards,
100k NEUS reward fund, 50% of initial LP staked), initial liquidity 100,000 NEUS + native.
Addresses/txs/reserves: deployments/<chain>.json. Logo: assets/neus-logo.png (1024px, black+gold tiger + lobster claws).

## Snipers — STOPPED 2026-12-21 (historical testnet simulation)
scripts/sniper.mjs <chain> — formerly buy/sell own pool non-stop, detached (setsid).
Stopped in the mainnet-grade pivot; do not relaunch without Nee explicitly reversing it.
Quota: cumulative native spent per cycle <= 25% of wallet balance at cycle start;
gas-floor reserve per chain (common.mjs sniperFloor); 10 buy slices + 10 sell slices/cycle.
Logs: logs/sniper-<chain>.log (JSON lines, every tx). Kill switch: touch STOP-<chain>.
Relaunch: DO NOT — STOP files are set and guard/watchdog respect them. Bridge relayer + diversity pack remain the organic activity machines.
Historical standing rule (Nee 2026-12-15, superseded for snipers 2026-12-21): after building, straight to running.

## Blocked / queued
- DAC (chain 21830, 1.0 tDACC): RPC rejects standard secp256k1 sender ("invalid sender",
  legacy + EIP-1559 both) — quantum-chain account model; cannot deploy with EVM burner key.
- All other EVM testnets audited live 2026-12-15 night: native balance 0 verified on
  Base/Arb/OP/Amoy/Fuji/Monad/Ink/Unichain/Worldchain/Linea/ZKsync(312)/X Layer(1952)/Sonic/
  Sei/Plasma/Cronos/HyperEVM/Injective/Codex/Morph Hoodi/XDC/BNB/GIWA/MegaETH(6343)/Chiado/0G;
  RPC unreachable from VM (portfolio native-0): Scroll/Mantle/Berachain/Plume/Pharos/Hedera/Surge/Edge.
  Queued until gas arrives. Deploy = add chain to scripts/common.mjs CHAINS,
  node scripts/deploy.mjs <chain>, launch sniper.
- Sui (2.0 SUI): non-EVM, skipped.

## Notes
- Elyon needed Paris EVM bytecode (no PUSH0): artifacts-paris.json.
- Hoodi deploy cost ~0.21 ETH gas (high gas price); balance after ~0.78 ETH.
- Sniper sell slices drain pool native reserve toward zero each cycle then buys refill;
  wallet balance is protected by 25% quota + floor, but gas burn is continuous.

## Public frontend + verified contracts (2026-12-21)
- `frontend/index.html` — static public page: 9 chains, contract addresses + explorer
  links, live pair reserves / bridge-vault balances / NEUS supply via public RPC
  (read-only, no wallet needed; optional read-only connect + add-token button),
  testnet-only disclaimer, logo. Publish target: needoeramoq.github.io/neus/
- `scripts/verify-contracts.py` — keyless verification (Sourcify + Blockscout).
  Result 2026-12-21: 63/71 verified exact_match / Pass-Verified
  (Sepolia, Hoodi, LitVM, DogeOS, Celo Sepolia, Robinhood, Arc, Tempo).
  Elyon 8 unverified: not on Sourcify, explorer has no Blockscout API.
  Detail: `frontend/verification.json`.

## Organic pack (2026-12-21)
- `contracts/NeusCommunity.sol` — public soulbound Community NFT (free mint,
  1/wallet/chain, user signs in own wallet) + governance signaling vote
  (Proposal #1, 1 vote/wallet, moves no funds). Deployed all 9 chains:
  `deployments/community.json` (script `scripts/deploy-community.mjs`).
  Source-verified 8/9 (Sourcify exact_match / Blockscout; Elyon no verifier):
  `frontend/verification-community.json`.
- Frontend quests (mint 100 / vote 50 / stake 75 / bridge 75 pts, daily +
  weekly), public mint + vote UI (never auto-signs, testnet warnings),
  tutorials with faucet links, and a read-only leaderboard computed in-browser
  from CommunityMint/SignalingVote/Staked/Deposit events since 2026-12-21.
  Points are testnet-only, no monetary value, nothing promised. Historical
  sniper simulation activity is not counted.

📣 [Share kit](SHARE-KIT.md) — copy-paste posts to invite organic testers (testnet only, no value promised).

---
<sub>Built with [Muse](https://muse.ai) 🐯🦞 — invite code XNXLIG</sub>
