import fs from 'fs';
import { Contract, ContractFactory, parseEther, formatEther, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, BURNER, sleep } from './common.mjs';
const chain = 'sepolia', cfg = CHAINS[chain];
const provider = providerFor(chain), wallet = loadWallet(provider), arts = artifacts();
const A = {
  NEUS: '0x0f5fd1695bcd2784dEeAdBD643e958F98e2643Dc',
  NEUSNFT: '0x970655D215d16B5f1be23B805Ee49649f85A5A49',
  WrappedNative: '0x6dF558093413648c0c0cC312F0c7522935DB34ba',
  NeusFactory: '0x7c802EdDb67E063FB0Dbf5F1283c807B93AA317E',
  NeusPair: '0x6EcF8885b0fD590b61d86BeAe0955FfC2067AB46',
  NeusRouter: '0xAA28bd8Fc1817B4F4Bce8594d359B31989c106f3',
};
const txs = {
  deploy_NEUS: '0xa0f1c5c9d4fe0bdb138fd11fe05db2bcc526b79ae6fa617dc8a1722f9c866570',
  deploy_NEUSNFT: '0x2f0bc23df7e0000285cb83a1284c6adea1fb05eadb9c307c09215a0252a10c21',
  deploy_WrappedNative: '0xa90184154910cfc16b8569abb0bb88c1f8367220785d32b2cd2e6364ff86a38a',
  deploy_NeusFactory: '0x3c9e72635835f14df4c5d199a9e7740354436a71ecd65590a04aca69ff855464',
  createPair: '0xf7365c7380ab131adaaec8742752ddef90c55ec67c2f8a46a0bbb235dee47461',
  deploy_NeusRouter: '0x4b7c45c24d5a346858c46ef40bbe49edf3fbec16be2451834328133a940592d3',
  mint_NEUS_1M: '0xc37ea76132929db2c54fc52fe3b5a05d257db61056538a340d2bea66efa16ea7',
  mint_NFT: '0x7171493e2760bb90b6cf7189188b3f3ae8688dc642a552f657aeff1913efd37f',
};
async function send(label, fn) {
  for (let i = 0; i < 6; i++) {
    try {
      const tx = await fn(); const rc = await tx.wait();
      txs[label] = rc.hash; console.log(label, rc.hash, 'status', rc.status);
      if (rc.status !== 1) throw new Error('reverted');
      return rc;
    } catch (e) {
      console.log(label, 'attempt', i, 'err', String(e.shortMessage || e.message).slice(0, 140));
      if (i === 5) throw e;
      await sleep(8000);
    }
  }
}
const neus = new Contract(A.NEUS, arts.NEUS.abi, wallet);
const router = new Contract(A.NeusRouter, arts.NeusRouter.abi, wallet);
const pair = new Contract(A.NeusPair, arts.NeusPair.abi, wallet);
console.log('balance', formatEther(await provider.getBalance(BURNER)), 'NEUS', formatEther(await neus.balanceOf(BURNER)));
await send('whitelist_pair', () => neus.setWhitelisted(A.NeusPair, true));
const sf = new ContractFactory(arts.NeusStaking.abi, arts.NeusStaking.bytecode, wallet);
const staking = await sf.deploy(A.NeusPair, A.NEUS, parseEther('0.01'));
const src = await staking.deploymentTransaction().wait();
A.NeusStaking = await staking.getAddress(); txs.deploy_NeusStaking = src.hash;
console.log('NeusStaking', A.NeusStaking, src.hash);
await send('whitelist_staking', () => neus.setWhitelisted(A.NeusStaking, true));
await send('mint_rewards_100k', () => neus.mint(A.NeusStaking, parseEther('100000')));
await send('approve_router_NEUS', () => neus.approve(A.NeusRouter, MaxUint256));
await send('addLiquidity', () => router.addLiquidityETH(parseEther('100000'), { value: parseEther(cfg.liqNative) }));
const lpBal = await pair.balanceOf(BURNER);
const reserves = await pair.getReserves();
console.log('LP', formatEther(lpBal), 'reserves', reserves.map(x => formatEther(x)), 'token0', await pair.token0());
const stakeAmt = lpBal / 2n;
await send('approve_staking_LP', () => pair.approve(A.NeusStaking, MaxUint256));
await send('stake_LP', () => staking.stake(stakeAmt));
await send('smoke_buy', () => router.buyNEUS(0, { value: parseEther('0.0001') }));
await send('smoke_sell', () => router.sellNEUS(parseEther('100'), 0));
const dep = {
  chain, chainId: 11155111, native: cfg.native, explorer: cfg.explorer,
  deployedAt: new Date().toISOString(), deployer: BURNER, contracts: A, txs,
  liqNative: cfg.liqNative, lpBalance: formatEther(lpBal), stakedLP: formatEther(stakeAmt),
  reserves: reserves.map(x => formatEther(x)),
  balanceAfter: formatEther(await provider.getBalance(BURNER)),
  note: 'First staking 0x196512893e8c64Feed306701463021171165B502 abandoned (lp=0 due to stale RPC getPair read); replaced.',
};
fs.mkdirSync(new URL('../deployments', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../deployments/sepolia.json', import.meta.url), JSON.stringify(dep, null, 1));
console.log('DEPLOYED sepolia', JSON.stringify(A), 'balanceAfter', dep.balanceAfter);
