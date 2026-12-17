import fs from 'fs';
import { Wallet, JsonRpcProvider } from 'ethers';

export const BURNER = '0x27F3f617C96ab12e13E71e3a7FC283EE8fCeF2a5';

export function loadWallet(provider) {
  const txt = fs.readFileSync('/home/hatch/workspace/airdrop-testnet-toolkit/WALLET-BACKUP.txt', 'utf8');
  const m = txt.match(/private key \(hex, MetaMask import\)\s*:\s*([0-9a-fA-F]{64})/);
  if (!m) throw new Error('EVM key line not found in backup');
  const w = new Wallet('0x' + m[1], provider);
  if (w.address.toLowerCase() !== BURNER.toLowerCase()) throw new Error('address mismatch');
  return w;
}

export const CHAINS = {
  sepolia:   { rpc: 'https://ethereum-sepolia-rpc.publicnode.com', chainId: 11155111, native: 'ETH', wrappedName: 'Wrapped Ether', wrappedSymbol: 'WETH', explorer: 'https://sepolia.etherscan.io', liqNative: '0.002', sniperFloor: '0.005' },
  litvm:     { rpc: 'https://rpc.testnet.liteforge.zeeve.net', chainId: 4441, native: 'zkLTC', wrappedName: 'Wrapped zkLTC', wrappedSymbol: 'WzkLTC', explorer: 'https://explorer.testnet.liteforge.zeeve.net', liqNative: '0.01', sniperFloor: '0.02' },
  dogeos:    { rpc: 'https://rpc.testnet.dogeos.com', chainId: 6281971, native: 'DOGE', wrappedName: 'Wrapped DOGE', wrappedSymbol: 'WDOGE', explorer: 'https://dogeos-testnet.l2scan.co', liqNative: '1', sniperFloor: '5' },
  celoSepolia:{ rpc: 'https://forno.celo-sepolia.celo-testnet.org', chainId: 11142220, native: 'CELO', wrappedName: 'Wrapped CELO', wrappedSymbol: 'WCELO', explorer: 'https://celo-sepolia.blockscout.com', liqNative: '0.1', sniperFloor: '0.5' },
  robinhood: { rpc: 'https://rpc.testnet.chain.robinhood.com', chainId: 46630, native: 'ETH', wrappedName: 'Wrapped Ether', wrappedSymbol: 'WETH', explorer: 'https://explorer.testnet.chain.robinhood.com', liqNative: '0.001', sniperFloor: '0.002' },
  elyon:     { rpc: 'https://admintestnet.elyon.network/rpc', chainId: 51516216, native: 'ELN', wrappedName: 'Wrapped ELN', wrappedSymbol: 'WELN', explorer: 'https://explorer.elyon.network', liqNative: '1', sniperFloor: '5' },
  dac:       { rpc: 'https://rpctest.dachain.tech', chainId: 21830, native: 'tDACC', wrappedName: 'Wrapped tDACC', wrappedSymbol: 'WtDACC', explorer: 'https://faucet.dachain.tech', liqNative: '0.01', sniperFloor: '0.05' },
  hoodi:     { rpc: 'https://ethereum-hoodi-rpc.publicnode.com', chainId: 560048, native: 'ETH', wrappedName: 'Wrapped Ether', wrappedSymbol: 'WETH', explorer: 'https://hoodi.etherscan.io', liqNative: '0.01', sniperFloor: '0.05' },
  arc:       { rpc: 'https://rpc.testnet.arc.io', chainId: 5042002, native: 'USDC', wrappedName: 'Wrapped USDC', wrappedSymbol: 'WUSDC', explorer: 'https://explorer.testnet.arc.io', liqNative: '10', sniperFloor: '50' },
  tempo:     { rpc: 'https://rpc.moderato.tempo.xyz', chainId: 42431, native: 'pathUSD', wrappedName: 'PathUSD', wrappedSymbol: 'pathUSD', explorer: 'https://explore.testnet.tempo.xyz', liqNative: '10', sniperFloor: '50', quoteToken: '0x20c0000000000000000000000000000000000000', quoteDecimals: 6 },
};

export function providerFor(chain) {
  const c = CHAINS[chain];
  if (!c) throw new Error('unknown chain ' + chain);
  return new JsonRpcProvider(c.rpc, c.chainId ?? undefined, { staticNetwork: c.chainId != null });
}

export function artifacts() {
  return JSON.parse(fs.readFileSync(new URL(process.env.NEUS_ARTIFACTS || '../artifacts.json', import.meta.url), 'utf8'));
}
export function deployment(chain) {
  return JSON.parse(fs.readFileSync(new URL(`../deployments/${chain}.json`, import.meta.url), 'utf8'));
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export function logLine(file, obj) {
  fs.appendFileSync(file, JSON.stringify({ t: new Date().toISOString(), ...obj }) + '\n');
}
