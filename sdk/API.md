# NEUS API Docs (testnet)

Frontend: https://needoeramoq.github.io/neus/ · Repo: https://github.com/NeedoeramoQ/neus · SDK: `sdk/`

**Rules:** testnet only · no monetary value · no profit promises · SDK never signs ·
NEUS/NFT soulbound · check destination vault before bridging.

## Chains
| Key | ChainId | Native | Explorer |
|---|---|---|---|
| sepolia | 11155111 | ETH | https://sepolia.etherscan.io |
| hoodi | 560048 | ETH | https://hoodi.etherscan.io |
| litvm | 4441 | zkLTC | https://explorer.testnet.liteforge.zeeve.net |
| dogeos | 6281971 | DOGE | https://dogeos-testnet.l2scan.co |
| celoSepolia | 11142220 | CELO | https://celo-sepolia.blockscout.com |
| robinhood | 46630 | ETH | https://explorer.testnet.chain.robinhood.com |
| elyon | 51516216 | ELN | https://explorer.elyon.network |
| arc | 5042002 | USDC | https://explorer.testnet.arc.io |
| tempo | 42431 | pathUSD (6 dec) | https://explore.testnet.tempo.xyz |

Contract addresses per chain (NEUS, NEUSNFT, WrappedNative, NeusFactory, NeusPair,
NeusRouter, NeusStaking, NeusBridgeVault) are in `sdk/src/chains.json`, generated
from `deployments/*.json` + `bridge/deployments/all.json` — never hand-type them.

## Reads (no wallet needed)
```js
import { getReserves, getBalances, getVaultBalance, quoteSwap } from "./sdk/src/index.js";
await getReserves("arc");
await getBalances("litvm", "0xYourAddress");
await getVaultBalance("tempo");
await quoteSwap("dogeos", "sell", "1000"); // 1000 NEUS -> DOGE quote
```

## Writes (unsigned builders — you sign)
```js
import { buildSwapTx, buildApproveTx, buildStakeTx, buildClaimRewardsTx, buildBridgeTx, CHAINS } from "./sdk/src/index.js";
// Buy: native in (Tempo: approve pathUSD to router first)
const buy = await buildSwapTx("sepolia", "buy", "0.001", { slippageBps: 100 });
// Sell: approve NEUS to router first
const approve = buildApproveTx("sepolia", CHAINS.sepolia.contracts.NEUS, CHAINS.sepolia.contracts.NeusRouter, "1000");
const sell = await buildSwapTx("sepolia", "sell", "1000");
// Stake LP: approve LP (pair token) to staking first
const stake = buildStakeTx("arc", "0.1");
const claim = buildClaimRewardsTx("arc");
// Bridge: payout <= destination vault, 0.1% fee
const bridge = buildBridgeTx("dogeos", "elyon", "1", "0xRecipient");
// Send any of these with your wallet: signer.sendTransaction({ to, value, data })
```

## Errors / limits
- Unknown chain key throws with the known list.
- Quotes use live reserves; price moves between quote and execution — slippage guard is `minOut`.
- Bridge deposits above destination vault balance cannot fully pay out. No refunds are promised by the SDK; the relayer is best-effort testnet infrastructure.
- Public RPCs rate-limit; pass your own RPC via `getProvider(key, url)` / provider argument.
