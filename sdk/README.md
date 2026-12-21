# NEUS SDK (testnet)

Read helpers + **unsigned** transaction builders for NEUS contracts on 9 testnets:
Sepolia, Hoodi, LitVM, DogeOS, Celo Sepolia, Robinhood, Elyon, Arc, Tempo Moderato.

> **Testnet only.** NEUS is an experiment with no monetary value. No profit promises.
> This SDK never holds keys and never signs — you review every tx and sign with your own wallet.
> NEUS token + NFT are soulbound (non-transferable between wallets).

## Install
```bash
npm install ethers   # peer dependency
# SDK lives in this repo: github.com/NeedoeramoQ/neus/tree/main/sdk
```

## Quick start
```js
import { getReserves, quoteSwap, buildSwapTx, getVaultBalance, buildBridgeTx } from "./sdk/src/index.js";

console.log(await getReserves("sepolia"));
console.log(await quoteSwap("sepolia", "buy", "0.001"));       // quote only
const unsigned = await buildSwapTx("sepolia", "buy", "0.001"); // sign it yourself
console.log(await getVaultBalance("hoodi"));                    // max bridge payout into Hoodi
console.log(buildBridgeTx("sepolia", "hoodi", "0.001", "0xYourAddress"));
```

Run examples: `node sdk/examples/read-reserves.mjs` · `node sdk/examples/quote-and-build.mjs`
Test: `node sdk/test/smoke.mjs` (live public-RPC dry run, sends nothing)

## API
| Function | What |
|---|---|
| `CHAINS`, `CHAIN_KEYS`, `getChain(key)` | 9 chain configs: chainId, RPC, explorer, native symbol, all contract addresses |
| `getProvider(key, rpcUrl?)` | ethers `JsonRpcProvider` (bring your own RPC to override) |
| `getReserves(key)` | Pair reserves oriented NEUS / quote (wrapped native; pathUSD on Tempo) |
| `getBalances(key, address)` | Native, NEUS, LP, staked LP, pending staking rewards |
| `getVaultBalance(key)` | NeusBridge vault balance = max payout into that chain |
| `quoteSwap(key, "buy"\|"sell", amountIn)` | Constant-product quote, 0.3% fee |
| `buildSwapTx(key, dir, amountIn, {slippageBps})` | Unsigned buy/sell tx (default 1% slippage) |
| `buildApproveTx(key, token, spender, amount, decimals?)` | Unsigned ERC20 approve (needed before sell, Tempo buy, stake, Tempo bridge) |
| `buildStakeTx / buildUnstakeTx / buildClaimRewardsTx(key, …)` | Unsigned staking txs |
| `buildBridgeTx(fromKey, toKey, amount, recipient)` | Unsigned NeusBridge deposit (0.1% fee, payout capped by destination vault) |
| `explorerAddressUrl / explorerTxUrl(key, …)` | Explorer links |

## Notes for builders
- Tempo has no native token: quote/fees are pathUSD (6 decimals); router/vault are ERC20-in variants — the SDK handles this.
- Arc native is USDC (18 decimals on-chain).
- Bridge is a liquidity-pool relay, not mint/burn: if the destination vault is short, the deposit cannot pay out in full — always check `getVaultBalance(dest)` first.
- Mainnet-grade standards, testnet reality: verified contracts (63/71; Elyon explorer has no verification API), public frontend https://needoeramoq.github.io/neus/ , wash-trading snipers stopped 2026-12-21, organic activity only.
- Full docs: [API.md](API.md)
