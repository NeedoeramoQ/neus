import fs from 'fs';
import solc from 'solc';
import { ContractFactory, Contract, parseEther, parseUnits, formatEther, formatUnits, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, BURNER } from './common.mjs';
// Tempo: no native token, value transfers revert, fees in pathUSD (TIP-20, 6 dec).
// Stack = NEUS + NFT + factory + NEUS/pathUSD pair + NeusTempoRouter + staking.
const chain = 'tempo', cfg = CHAINS[chain];
const provider = providerFor(chain);
const wallet = loadWallet(provider);
const arts = artifacts();
const txs = {};
const quote = new Contract(cfg.quoteToken, ['function balanceOf(address) view returns(uint256)','function approve(address,uint256) returns(bool)','function symbol() view returns(string)'], wallet);

// compile tempo router (Osaka target chain; cancun bytecode fine)
const src = fs.readFileSync(new URL('../contracts/NeusTempoRouter.sol', import.meta.url), 'utf8');
const out = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity',
  sources: { 'NeusTempoRouter.sol': { content: src } },
  settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
for (const e of out.errors || []) console.log(e.severity, e.formattedMessage);
const rArt = out.contracts['NeusTempoRouter.sol'].NeusTempoRouter;
fs.writeFileSync(new URL('../artifacts-tempo-router.json', import.meta.url),
  JSON.stringify({ abi: rArt.abi, bytecode: '0x' + rArt.evm.bytecode.object }, null, 1));

async function deploy(name, abi, bytecode, args = []) {
  const f = new ContractFactory(abi, bytecode, wallet);
  const c = await f.deploy(...args);
  const rc = await c.deploymentTransaction().wait();
  txs['deploy_' + name] = rc.hash;
  console.log(name, await c.getAddress(), 'tx', rc.hash, 'gas', rc.gasUsed.toString());
  return c;
}
async function send(label, fn) {
  for (let i = 0; i < 6; i++) {
    try { const tx = await fn(); const rc = await tx.wait(); txs[label] = rc.hash;
      console.log(label, 'tx', rc.hash, 'gas', rc.gasUsed.toString(), 'status', rc.status);
      if (rc.status !== 1) throw new Error(label + ' reverted'); return rc;
    } catch (e) { console.log(label, 'attempt', i, 'err', String(e.shortMessage || e.message).slice(0, 160));
      if (i === 5) throw e; await new Promise(r => setTimeout(r, 8000)); }
  }
}
const net = await provider.getNetwork();
console.log(chain, 'chainId', net.chainId.toString(), 'pathUSD', formatUnits(await quote.balanceOf(BURNER), 6));
const neus = await deploy('NEUS', arts.NEUS.abi, arts.NEUS.bytecode);
const nft = await deploy('NEUSNFT', arts.NEUSNFT.abi, arts.NEUSNFT.bytecode);
const factory = await deploy('NeusFactory', arts.NeusFactory.abi, arts.NeusFactory.bytecode);
const cpRc = await send('createPair', async () => factory.createPair(await neus.getAddress(), cfg.quoteToken));
let pairAddr = null;
for (const log of cpRc.logs) { try { const p = factory.interface.parseLog(log); if (p?.name === 'PairCreated') pairAddr = p.args.pair; } catch {} }
for (let i = 0; i < 10 && (!pairAddr || pairAddr === '0x0000000000000000000000000000000000000000'); i++) {
  pairAddr = await factory.getPair(await neus.getAddress(), cfg.quoteToken);
  if (!pairAddr || pairAddr.endsWith('0000000000000000000000000000000000000000')) await new Promise(r => setTimeout(r, 5000));
}
console.log('pair', pairAddr);
const router = await deploy('NeusTempoRouter', rArt.abi, '0x' + rArt.evm.bytecode.object,
  [await factory.getAddress(), cfg.quoteToken, await neus.getAddress()]);
const staking = await deploy('NeusStaking', arts.NeusStaking.abi, arts.NeusStaking.bytecode,
  [pairAddr, await neus.getAddress(), parseEther('0.01')]);
for (const [label, a] of [['pair', pairAddr], ['router', await router.getAddress()], ['staking', await staking.getAddress()]])
  await send('whitelist_' + label, async () => neus.setWhitelisted(a, true));
await send('mint_NEUS_1M', async () => neus.mint(BURNER, parseEther('1000000')));
await send('mint_rewards_100k', async () => neus.mint(await staking.getAddress(), parseEther('100000')));
const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512'><rect width='512' height='512' fill='#08080a'/><circle cx='256' cy='226' r='190' fill='none' stroke='#d4af37' stroke-width='14'/><circle cx='256' cy='240' r='120' fill='#d4af37'/><polygon points='160,170 190,90 240,150' fill='#d4af37'/><polygon points='352,170 322,90 272,150' fill='#d4af37'/><circle cx='205' cy='230' r='16' fill='#08080a'/><circle cx='307' cy='230' r='16' fill='#08080a'/><polygon points='232,285 280,285 256,315' fill='#08080a'/><ellipse cx='92' cy='400' rx='52' ry='40' fill='#dc3c1e'/><ellipse cx='420' cy='400' rx='52' ry='40' fill='#dc3c1e'/><text x='256' y='478' font-family='sans-serif' font-size='54' font-weight='bold' fill='#d4af37' text-anchor='middle'>NEUS</text></svg>`;
const metadata = { name: 'NEE Muse - NEUS', description: 'Soulbound NEUS NFT of NEE Muse (tiger/lobster). Testnet only, non-transferable.',
  image: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
  attributes: [{ trait_type: 'Soulbound', value: 'Yes' }, { trait_type: 'Chain', value: chain }] };
fs.writeFileSync(new URL(`../assets/metadata-${chain}.json`, import.meta.url), JSON.stringify(metadata, null, 1));
await send('mint_NFT', async () => nft.mint(BURNER, 'data:application/json;base64,' + Buffer.from(JSON.stringify(metadata)).toString('base64')));
await send('approve_router_NEUS', async () => neus.approve(await router.getAddress(), MaxUint256));
await send('approve_router_pathUSD', async () => quote.approve(await router.getAddress(), MaxUint256));
await send('addLiquidity', async () => router.addLiquidity(parseEther('100000'), parseUnits(cfg.liqNative, 6)));
const pair = new Contract(pairAddr, arts.NeusPair.abi, wallet);
const lpBal = await pair.balanceOf(BURNER);
const reserves = await pair.getReserves();
console.log('LP balance', formatEther(lpBal), 'reserves raw', reserves.map(x => x.toString()));
const stakeAmt = lpBal / 2n;
await send('approve_staking_LP', async () => pair.approve(await staking.getAddress(), MaxUint256));
await send('stake_LP', async () => staking.stake(stakeAmt));
await send('smoke_buy', async () => router.buyNEUS(parseUnits('0.01', 6), 0));
console.log('NEUS balance after smoke', formatEther(await neus.balanceOf(BURNER)));
const dep = { chain, chainId: Number(net.chainId), native: cfg.native, explorer: cfg.explorer,
  deployedAt: new Date().toISOString(), deployer: BURNER, quoteToken: cfg.quoteToken, quoteDecimals: 6,
  note: 'Tempo has no native token; pair is NEUS/pathUSD, router NeusTempoRouter (ERC20-in), fees paid in pathUSD',
  contracts: { NEUS: await neus.getAddress(), NEUSNFT: await nft.getAddress(), WrappedNative: cfg.quoteToken,
    NeusFactory: await factory.getAddress(), NeusPair: pairAddr, NeusRouter: await router.getAddress(),
    NeusStaking: await staking.getAddress() },
  txs, liqNative: cfg.liqNative, lpBalance: formatEther(lpBal), stakedLP: formatEther(stakeAmt),
  balanceAfter: formatUnits(await quote.balanceOf(BURNER), 6) };
fs.writeFileSync(new URL(`../deployments/${chain}.json`, import.meta.url), JSON.stringify(dep, null, 1));
console.log('DEPLOYED', chain, JSON.stringify(dep.contracts), 'pathUSD after', dep.balanceAfter);
