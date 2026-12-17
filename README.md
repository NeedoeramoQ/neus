# NEUS — NEE Muse 🐯🦞 (testnet only)

Built 2026-12-15 night on Nee's order. Testnet activity only, no real value.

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

## Snipers
scripts/sniper.mjs <chain> — spam buy/sell own pool non-stop, detached (setsid).
Quota: cumulative native spent per cycle <= 25% of wallet balance at cycle start;
gas-floor reserve per chain (common.mjs sniperFloor); 10 buy slices + 10 sell slices/cycle.
Logs: logs/sniper-<chain>.log (JSON lines, every tx). Kill switch: touch STOP-<chain>.
Relaunch after reboot: for c in sepolia litvm dogeos celoSepolia robinhood elyon hoodi arc tempo;
do setsid nohup node scripts/sniper.mjs $c >> logs/sniper-$c.out 2>&1 < /dev/null & done
(Watchdog-check auto-restart approved 2026-12-15 23:32 WIB for original 7 + relayer;
arc/tempo need adding to watchdog-check + neus-daily-progress chain lists — main-agent owned.)
Standing rule (Nee 2026-12-15): after building, straight to running — launch sniper +
relayer inclusion immediately, verify trades, never wait for command.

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
