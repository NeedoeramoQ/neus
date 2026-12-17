import fs from 'fs';
import { ContractFactory, Contract, parseEther, formatEther, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, BURNER } from './common.mjs';

const chain = process.argv[2];
if (!CHAINS[chain]) { console.error('usage: deploy.mjs <chain>'); process.exit(1); }
const cfg = CHAINS[chain];
const provider = providerFor(chain);
const wallet = loadWallet(provider);
const arts = artifacts();
const txs = {};
async function deploy(name, args = []) {
  const f = new ContractFactory(arts[name].abi, arts[name].bytecode, wallet);
  const c = await f.deploy(...args);
  const rc = await c.deploymentTransaction().wait();
  txs['deploy_' + name] = rc.hash;
  console.log(name, await c.getAddress(), 'tx', rc.hash, 'gas', rc.gasUsed.toString());
  return c;
}
async function send(label, promise) {
  // promise may be a thunk for retryable sends
  for (let i = 0; i < 6; i++) {
    try {
      const tx = await (typeof promise === 'function' ? promise() : promise);
      const rc = await tx.wait();
      txs[label] = rc.hash;
      console.log(label, 'tx', rc.hash, 'gas', rc.gasUsed.toString(), 'status', rc.status);
      if (rc.status !== 1) throw new Error(label + ' reverted');
      return rc;
    } catch (e) {
      console.log(label, 'attempt', i, 'err', String(e.shortMessage || e.message).slice(0, 140));
      if (typeof promise !== 'function' || i === 5) throw e;
      await new Promise(r => setTimeout(r, 8000));
    }
  }
}

const bal0 = await provider.getBalance(BURNER);
const net = await provider.getNetwork();
console.log(chain, 'chainId', net.chainId.toString(), 'balance', formatEther(bal0), cfg.native);
if (bal0 === 0n) { console.error('NO GAS — queued'); process.exit(2); }

const neus = await deploy('NEUS');
const nft = await deploy('NEUSNFT');
const wrapped = await deploy('WrappedNative', [cfg.wrappedName, cfg.wrappedSymbol]);
const factory = await deploy('NeusFactory');
const cpRc = await send('createPair', async () => factory.createPair(await neus.getAddress(), await wrapped.getAddress()));
let pairAddr = null;
for (const log of cpRc.logs) {
  try { const p = factory.interface.parseLog(log); if (p && p.name === 'PairCreated') pairAddr = p.args.pair; } catch {}
}
for (let i = 0; i < 10 && (!pairAddr || pairAddr === '0x0000000000000000000000000000000000000000'); i++) {
  pairAddr = await factory.getPair(await neus.getAddress(), await wrapped.getAddress());
  if (!pairAddr || pairAddr === '0x0000000000000000000000000000000000000000') await new Promise(r => setTimeout(r, 5000));
}
if (!pairAddr || pairAddr === '0x0000000000000000000000000000000000000000') throw new Error('pair address unresolved');
console.log('pair', pairAddr);
const router = await deploy('NeusRouter', [await factory.getAddress(), await wrapped.getAddress(), await neus.getAddress()]);
const staking = await deploy('NeusStaking', [pairAddr, await neus.getAddress(), parseEther('0.01')]); // 0.01 NEUS/sec

for (const [label, a] of [['pair', pairAddr], ['router', await router.getAddress()], ['staking', await staking.getAddress()]]) {
  await send('whitelist_' + label, async () => neus.setWhitelisted(a, true));
}
await send('mint_NEUS_1M', async () => neus.mint(BURNER, parseEther('1000000')));
await send('mint_rewards_100k', async () => neus.mint(await staking.getAddress(), parseEther('100000')));

// NFT metadata: compact SVG logo data URI inside JSON data URI (no IPFS pinning available)
const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512'><rect width='512' height='512' fill='#08080a'/><circle cx='256' cy='226' r='190' fill='none' stroke='#d4af37' stroke-width='14'/><circle cx='256' cy='240' r='120' fill='#d4af37'/><polygon points='160,170 190,90 240,150' fill='#d4af37'/><polygon points='352,170 322,90 272,150' fill='#d4af37'/><circle cx='205' cy='230' r='16' fill='#08080a'/><circle cx='307' cy='230' r='16' fill='#08080a'/><polygon points='232,285 280,285 256,315' fill='#08080a'/><ellipse cx='92' cy='400' rx='52' ry='40' fill='#dc3c1e'/><ellipse cx='420' cy='400' rx='52' ry='40' fill='#dc3c1e'/><text x='256' y='478' font-family='sans-serif' font-size='54' font-weight='bold' fill='#d4af37' text-anchor='middle'>NEUS</text></svg>`;
const metadata = {
  name: 'NEE Muse - NEUS',
  description: 'Soulbound NEUS NFT of NEE Muse (tiger/lobster). Testnet only, non-transferable.',
  image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
  attributes: [{ trait_type: 'Soulbound', value: 'Yes' }, { trait_type: 'Chain', value: chain }],
};
fs.mkdirSync(new URL('../assets', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../assets/metadata-${chain}.json`, import.meta.url), JSON.stringify(metadata, null, 1));
const uri = 'data:application/json;base64,' + Buffer.from(JSON.stringify(metadata)).toString('base64');
await send('mint_NFT', async () => nft.mint(BURNER, uri));

// Liquidity: 100,000 NEUS + liqNative (withdrawable/removable via router)
await send('approve_router_NEUS', async () => neus.approve(await router.getAddress(), MaxUint256));
await send('addLiquidity', async () => router.addLiquidityETH(parseEther('100000'), { value: parseEther(cfg.liqNative) }));
const pair = new Contract(pairAddr, arts.NeusPair.abi, wallet);
const lpBal = await pair.balanceOf(BURNER);
const reserves = await pair.getReserves();
console.log('LP balance', formatEther(lpBal), 'reserves', reserves.map(x => formatEther(x)));

// Stake 50% of LP (stackable)
const stakeAmt = lpBal / 2n;
await send('approve_staking_LP', async () => pair.approve(await staking.getAddress(), MaxUint256));
await send('stake_LP', async () => staking.stake(stakeAmt));

// Smoke test: tiny buy then sell via router (sniper does the spam loop)
const balNow = await provider.getBalance(BURNER);
const smoke = balNow / 1000n > 0n ? balNow / 1000n : 1n;
await send('smoke_buy', async () => router.buyNEUS(0, { value: smoke }));
const neusBal = await neus.balanceOf(BURNER);
console.log('NEUS balance after smoke buy', formatEther(neusBal));

const dep = {
  chain, chainId: Number(net.chainId), native: cfg.native, explorer: cfg.explorer,
  deployedAt: new Date().toISOString(), deployer: BURNER,
  contracts: {
    NEUS: await neus.getAddress(), NEUSNFT: await nft.getAddress(),
    WrappedNative: await wrapped.getAddress(), NeusFactory: await factory.getAddress(),
    NeusPair: pairAddr, NeusRouter: await router.getAddress(), NeusStaking: await staking.getAddress(),
  },
  txs, liqNative: cfg.liqNative, lpBalance: formatEther(lpBal), stakedLP: formatEther(stakeAmt),
  balanceAfter: formatEther(await provider.getBalance(BURNER)),
};
fs.mkdirSync(new URL('../deployments', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../deployments/${chain}.json`, import.meta.url), JSON.stringify(dep, null, 1));
console.log('DEPLOYED', chain, JSON.stringify(dep.contracts));
console.log('balance after', dep.balanceAfter, cfg.native);
