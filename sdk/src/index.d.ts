import type { JsonRpcProvider } from "ethers";
export interface NeusChain { key: string; chainId: number; nativeSymbol: string; nativeDecimals: number; rpcUrl: string; explorerUrl: string; quoteToken?: string; quoteDecimals?: number;
  contracts: { NEUS: string; NEUSNFT: string; WrappedNative: string; NeusFactory: string; NeusPair: string; NeusRouter: string; NeusStaking: string; NeusBridgeVault: string }; }
export interface UnsignedTx { chainId: number; to: string; value: bigint; data: string; note: string; }
export declare const CHAINS: Record<string, NeusChain>;
export declare const CHAIN_KEYS: string[];
export declare const ABIS: Record<string, string[]>;
export declare function getChain(key: string): NeusChain;
export declare function getProvider(key: string, rpcUrl?: string): JsonRpcProvider;
export declare function getReserves(key: string, provider?: JsonRpcProvider): Promise<{ chain: string; neusReserve: bigint; quoteReserve: bigint; quoteSymbol: string; neusReserveFormatted: string; quoteReserveFormatted: string }>;
export declare function getBalances(key: string, address: string, provider?: JsonRpcProvider): Promise<Record<string, unknown>>;
export declare function getVaultBalance(key: string, provider?: JsonRpcProvider): Promise<{ chain: string; vault: string; balance: bigint; balanceFormatted: string; symbol: string }>;
export declare function quoteSwap(key: string, direction: "buy" | "sell", amountIn: string, provider?: JsonRpcProvider): Promise<{ chain: string; direction: string; amountIn: bigint; amountOut: bigint; amountOutFormatted: string; outSymbol: string }>;
export declare function buildSwapTx(key: string, direction: "buy" | "sell", amountIn: string, opts?: { slippageBps?: number; provider?: JsonRpcProvider }): Promise<UnsignedTx & { minOut: bigint }>;
export declare function buildApproveTx(key: string, tokenAddress: string, spender: string, amountHuman: string, decimals?: number): UnsignedTx;
export declare function buildStakeTx(key: string, amountHuman: string): UnsignedTx;
export declare function buildUnstakeTx(key: string, amountHuman: string): UnsignedTx;
export declare function buildClaimRewardsTx(key: string): UnsignedTx;
export declare function buildBridgeTx(fromKey: string, toKey: string, amountHuman: string, recipient: string): UnsignedTx;
export declare function explorerAddressUrl(key: string, addr: string): string;
export declare function explorerTxUrl(key: string, hash: string): string;
