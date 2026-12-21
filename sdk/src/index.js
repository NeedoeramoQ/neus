// NEUS SDK — testnet only. Read helpers + UNSIGNED tx builders.
// This SDK never holds keys and never signs. You review and sign with your own wallet.
// NEUS is a testnet experiment with no monetary value and no profit promises.
import { Contract, Interface, JsonRpcProvider, formatUnits, parseUnits } from "ethers";
import chainsData from "./chains.json" with { type: "json" };

export const CHAINS = chainsData;
export const CHAIN_KEYS = Object.keys(chainsData);

export const ABIS = {
  erc20: ["function balanceOf(address) view returns (uint256)", "function totalSupply() view returns (uint256)", "function decimals() view returns (uint8)", "function approve(address,uint256) returns (bool)"],
  pair: ["function getReserves() view returns (uint112,uint112)", "function token0() view returns (address)", "function token1() view returns (address)", "function totalSupply() view returns (uint256)", "function balanceOf(address) view returns (uint256)"],
  router: ["function buyNEUS(uint256 minOut) payable returns (uint256)", "function sellNEUS(uint256 neusAmt,uint256 minNativeOut) returns (uint256)", "function getAmountOut(uint256 amtIn,uint256 rIn,uint256 rOut) pure returns (uint256)", "function addLiquidityETH(uint256 neusAmt) payable returns (uint256)", "function removeLiquidityETH(uint256 liq) returns (uint256,uint256)"],
  tempoRouter: ["function buyNEUS(uint256 quoteAmt,uint256 minOut) returns (uint256)", "function sellNEUS(uint256 neusAmt,uint256 minQuoteOut) returns (uint256)", "function getAmountOut(uint256 amtIn,uint256 rIn,uint256 rOut) pure returns (uint256)", "function addLiquidity(uint256 neusAmt,uint256 quoteAmt) returns (uint256)", "function removeLiquidity(uint256 liq) returns (uint256,uint256)"],
  staking: ["function stake(uint256 amt)", "function withdraw(uint256 amt)", "function claim() returns (uint256)", "function pending(address) view returns (uint256)", "function staked(address) view returns (uint256)"],
  bridgeVault: ["function deposit(uint256 destChainId,address recipient) payable", "event Deposit(bytes32 indexed id,address indexed sender,uint256 destChainId,address recipient,uint256 amount)"],
  tempoBridgeVault: ["function deposit(uint256 amount,uint256 destChainId,address recipient) returns (bytes32)"],
  nft: ["function balanceOf(address) view returns (uint256)", "function ownerOf(uint256) view returns (address)", "function mint(address,string) returns (uint256)"],
};

export function getChain(key) {
  const c = CHAINS[key];
  if (!c) throw new Error(`Unknown NEUS chain "${key}". Known: ${CHAIN_KEYS.join(", ")}`);
  return c;
}
export function getProvider(key, rpcUrl) {
  const c = getChain(key);
  return new JsonRpcProvider(rpcUrl ?? c.rpcUrl, c.chainId, { staticNetwork: true });
}
const isTempo = (key) => key === "tempo";

/** Pair reserves, oriented: neusReserve / quoteReserve (quote = wrapped native, pathUSD on Tempo). Raw bigints + formatted. */
export async function getReserves(key, provider = getProvider(key)) {
  const c = getChain(key);
  const pair = new Contract(c.contracts.NeusPair, ABIS.pair, provider);
  const [r0, r1, token0] = await Promise.all([pair.getReserves(), pair.token0()]).then(([r, t]) => [r[0], r[1], t]);
  const neusIsToken0 = token0.toLowerCase() === c.contracts.NEUS.toLowerCase();
  const neusReserve = neusIsToken0 ? r0 : r1;
  const quoteReserve = neusIsToken0 ? r1 : r0;
  const quoteDecimals = isTempo(key) ? 6 : 18;
  return { chain: key, neusReserve, quoteReserve, quoteSymbol: c.nativeSymbol,
    neusReserveFormatted: formatUnits(neusReserve, 18), quoteReserveFormatted: formatUnits(quoteReserve, quoteDecimals) };
}

export async function getBalances(key, address, provider = getProvider(key)) {
  const c = getChain(key);
  const neus = new Contract(c.contracts.NEUS, ABIS.erc20, provider);
  const pair = new Contract(c.contracts.NeusPair, ABIS.pair, provider);
  const staking = new Contract(c.contracts.NeusStaking, ABIS.staking, provider);
  const [native, neusBal, lp, staked, pending] = await Promise.all([
    isTempo(key)
      ? new Contract(c.quoteToken, ABIS.erc20, provider).balanceOf(address)
      : provider.getBalance(address),
    neus.balanceOf(address), pair.balanceOf(address), staking.staked(address), staking.pending(address),
  ]);
  return { chain: key, address, native, nativeSymbol: c.nativeSymbol,
    nativeFormatted: formatUnits(native, c.nativeDecimals),
    neus: neusBal, neusFormatted: formatUnits(neusBal, 18),
    lp, lpFormatted: formatUnits(lp, 18), staked, pendingRewards: pending };
}

/** NeusBridge destination-vault balance = max bridge payout into this chain. */
export async function getVaultBalance(key, provider = getProvider(key)) {
  const c = getChain(key);
  const bal = isTempo(key)
    ? await new Contract(c.quoteToken, ABIS.erc20, provider).balanceOf(c.contracts.NeusBridgeVault)
    : await provider.getBalance(c.contracts.NeusBridgeVault);
  return { chain: key, vault: c.contracts.NeusBridgeVault, balance: bal,
    balanceFormatted: formatUnits(bal, c.nativeDecimals), symbol: c.nativeSymbol };
}

/** Constant-product quote with the pair's 0.3% fee (matches router getAmountOut). direction: "buy" (quote->NEUS) | "sell" (NEUS->quote). amountIn: human string. */
export async function quoteSwap(key, direction, amountIn, provider = getProvider(key)) {
  if (!["buy", "sell"].includes(direction)) throw new Error('direction must be "buy" or "sell"');
  const c = getChain(key);
  const { neusReserve, quoteReserve } = await getReserves(key, provider);
  const inDec = direction === "buy" ? c.nativeDecimals : 18;
  const outDec = direction === "buy" ? 18 : c.nativeDecimals;
  const amtIn = parseUnits(String(amountIn), inDec);
  const [rIn, rOut] = direction === "buy" ? [quoteReserve, neusReserve] : [neusReserve, quoteReserve];
  const amtInWithFee = amtIn * 997n;
  const amountOut = (amtInWithFee * rOut) / (rIn * 1000n + amtInWithFee);
  return { chain: key, direction, amountIn: amtIn, amountOut,
    amountOutFormatted: formatUnits(amountOut, outDec),
    outSymbol: direction === "buy" ? "NEUS" : c.nativeSymbol };
}

const tx = (c, to, iface, fn, args, value = 0n) => ({
  chainId: c.chainId, to, value, data: new Interface(iface).encodeFunctionData(fn, args),
  note: "Unsigned. Review, then sign/send with your own wallet. Testnet only.",
});
const applySlippage = (amountOut, bps) => (amountOut * BigInt(10000 - bps)) / 10000n;

/** Build unsigned swap tx. Slippage default 1% (100 bps). Sell/Tempo-buy need a prior ERC20 approve to the router (see buildApproveTx). */
export async function buildSwapTx(key, direction, amountIn, { slippageBps = 100, provider } = {}) {
  const c = getChain(key);
  const q = await quoteSwap(key, direction, amountIn, provider ?? getProvider(key));
  const minOut = applySlippage(q.amountOut, slippageBps);
  if (isTempo(key)) {
    return direction === "buy"
      ? { ...tx(c, c.contracts.NeusRouter, ABIS.tempoRouter, "buyNEUS", [q.amountIn, minOut]), quote: q, minOut }
      : { ...tx(c, c.contracts.NeusRouter, ABIS.tempoRouter, "sellNEUS", [q.amountIn, minOut]), quote: q, minOut };
  }
  return direction === "buy"
    ? { ...tx(c, c.contracts.NeusRouter, ABIS.router, "buyNEUS", [minOut], q.amountIn), quote: q, minOut }
    : { ...tx(c, c.contracts.NeusRouter, ABIS.router, "sellNEUS", [q.amountIn, minOut]), quote: q, minOut };
}

export function buildApproveTx(key, tokenAddress, spender, amountHuman, decimals = 18) {
  const c = getChain(key);
  return tx(c, tokenAddress, ABIS.erc20, "approve", [spender, parseUnits(String(amountHuman), decimals)]);
}
/** Stake LP (approve LP -> staking first). amountHuman in LP units. */
export function buildStakeTx(key, amountHuman) {
  const c = getChain(key);
  return tx(c, c.contracts.NeusStaking, ABIS.staking, "stake", [parseUnits(String(amountHuman), 18)]);
}
export function buildUnstakeTx(key, amountHuman) {
  const c = getChain(key);
  return tx(c, c.contracts.NeusStaking, ABIS.staking, "withdraw", [parseUnits(String(amountHuman), 18)]);
}
export function buildClaimRewardsTx(key) {
  const c = getChain(key);
  return tx(c, c.contracts.NeusStaking, ABIS.staking, "claim", []);
}
/** Bridge native/quote from `fromKey` to `toKey`. Payout capped by destination vault (check getVaultBalance(toKey)); 0.1% fee; relayer pays recipient on destination. Tempo source needs pathUSD approve to vault first. */
export function buildBridgeTx(fromKey, toKey, amountHuman, recipient) {
  const from = getChain(fromKey), to = getChain(toKey);
  if (fromKey === toKey) throw new Error("Source and destination chains differ required");
  const amount = parseUnits(String(amountHuman), from.nativeDecimals);
  return isTempo(fromKey)
    ? tx(from, from.contracts.NeusBridgeVault, ABIS.tempoBridgeVault, "deposit", [amount, to.chainId, recipient])
    : tx(from, from.contracts.NeusBridgeVault, ABIS.bridgeVault, "deposit", [to.chainId, recipient], amount);
}
export const explorerAddressUrl = (key, addr) => `${getChain(key).explorerUrl}/address/${addr}`;
export const explorerTxUrl = (key, hash) => `${getChain(key).explorerUrl}/tx/${hash}`;
