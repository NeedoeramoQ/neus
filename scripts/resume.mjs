import fs from 'fs';
import { Contract, ContractFactory, parseEther, formatEther, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, BURNER, sleep } from './common.mjs';
// usage: resume.mjs <chain> <partial.json {contracts, txs}>
const chain = process.argv[2], cfg = CHAINS[chain];
const partial = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
const A = partial.contracts, txs = partial.txs || {};
const provider = providerFor(chain), wallet = loadWallet(provider), arts = artifacts();
async function send(label, fn) {
  for (let i = 0; i < 8; i++) {
    try {
      const tx = await fn(); const rc = await tx.wait();
      txs[label] = rc.hash; console.log(label, rc.hash, 'status', rc.status);
      if (rc.status !== 1) throw new Error('reverted');
      return rc;
    } catch (e) {
      console.log(label, 'attempt', i, 'err', String(e.shortMessage || e.message).slice(0, 140));
      if (i === 7) throw e;
      await sleep(10000);
    }
  }
}
const neus = new Contract(A.NEUS, arts.NEUS.abi, wallet);
const nft = new Contract(A.NEUSNFT, arts.NEUSNFT.abi, wallet);
const router = new Contract(A.NeusRouter, arts.NeusRouter.abi, wallet);
const pair = new Contract(A.NeusPair, arts.NeusPair.abi, wallet);
console.log(chain, 'balance', formatEther(await provider.getBalance(BURNER)), cfg.native,
  'NEUS', formatEther(await neus.balanceOf(BURNER)), 'NFTs', (await nft.balanceOf(BURNER)).toString());
if (!A.NeusStaking) {
  for (let i = 0; ; i++) {
    try {
      const sf = new ContractFactory(arts.NeusStaking.abi, arts.NeusStaking.bytecode, wallet);
      const staking = await sf.deploy(A.NeusPair, A.NEUS, parseEther('0.01'));
      const rc = await staking.deploymentTransaction().wait();
      A.NeusStaking = await staking.getAddress(); txs.deploy_NeusStaking = rc.hash;
      console.log('NeusStaking', A.NeusStaking, rc.hash);
      break;
    } catch (e) {
      console.log('deploy staking attempt', i, String(e.shortMessage || e.message).slice(0, 140));
      if (i > 7) throw e;
      await sleep(12000);
    }
  }
}
const staking = new Contract(A.NeusStaking, arts.NeusStaking.abi, wallet);
for (const [label, a] of [['pair', A.NeusPair], ['router', A.NeusRouter], ['staking', A.NeusStaking]]) {
  if (!(await neus.whitelisted(a))) await send('whitelist_' + label, () => neus.setWhitelisted(a, true));
}
if ((await neus.balanceOf(BURNER)) === 0n) await send('mint_NEUS_1M', () => neus.mint(BURNER, parseEther('1000000')));
if ((await neus.balanceOf(A.NeusStaking)) === 0n) await send('mint_rewards_100k', () => neus.mint(A.NeusStaking, parseEther('100000')));
if ((await nft.balanceOf(BURNER)) === 0n) {
  const meta = JSON.parse(fs.readFileSync(new URL(`../assets/metadata-${chain}.json`, import.meta.url), 'utf8').replaceAll('"chain"', '"chain"'));
  const uri = 'data:application/json;base64,' + Buffer.from(JSON.stringify(meta)).toString('base64');
  await send('mint_NFT', () => nft.mint(BURNER, uri));
}
await send('approve_router_NEUS', () => neus.approve(A.NeusRouter, MaxUint256));
let lpBal = await pair.balanceOf(BURNER);
if (lpBal === 0n) {
  await send('addLiquidity', () => router.addLiquidityETH(parseEther('100000'), { value: parseEther(cfg.liqNative) }));
  lpBal = await pair.balanceOf(BURNER);
}
const reserves = await pair.getReserves();
console.log('LP', formatEther(lpBal), 'reserves', reserves.map(x => formatEther(x)));
const stakeAmt = lpBal / 2n;
if ((await staking.staked(BURNER)) === 0n) {
  await send('approve_staking_LP', () => pair.approve(A.NeusStaking, MaxUint256));
  await send('stake_LP', () => staking.stake(stakeAmt));
}
await send('smoke_buy', () => router.buyNEUS(0, { value: parseEther(cfg.liqNative) / 100n }));
await send('smoke_sell', () => router.sellNEUS(parseEther('100'), 0));
const dep = {
  chain, chainId: cfg.chainId, native: cfg.native, explorer: cfg.explorer,
  deployedAt: new Date().toISOString(), deployer: BURNER, contracts: A, txs,
  liqNative: cfg.liqNative, lpBalance: formatEther(lpBal), stakedLP: formatEther(stakeAmt),
  reserves: reserves.map(x => formatEther(x)),
  balanceAfter: formatEther(await provider.getBalance(BURNER)),
};
fs.mkdirSync(new URL('../deployments', import.meta.url), { recursive: true });
fs.writeFileSync(new URL(`../deployments/${chain}.json`, import.meta.url), JSON.stringify(dep, null, 1));
console.log('DEPLOYED', chain, JSON.stringify(A), 'balanceAfter', dep.balanceAfter);
