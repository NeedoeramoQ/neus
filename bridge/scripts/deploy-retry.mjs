import fs from 'fs';
import solc from 'solc';
import { ContractFactory, parseEther, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';

const SEEDS = { robinhood: '0.003', elyon: '7', dac: '0.15' };
const FLOORS = { robinhood: '0.004', elyon: '10', dac: '0.3' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function compile(evmVersion) {
  const src = fs.readFileSync(new URL('../contracts/NeusBridgeVault.sol', import.meta.url), 'utf8');
  const out = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity', sources: { 'NeusBridgeVault.sol': { content: src } },
    settings: { evmVersion, optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const a = out.contracts['NeusBridgeVault.sol'].NeusBridgeVault;
  return { abi: a.abi, bytecode: '0x' + a.evm.bytecode.object };
}

for (const chain of Object.keys(SEEDS)) {
  const c = CHAINS[chain];
  const file = new URL(`../deployments/${chain}.json`, import.meta.url);
  if (fs.existsSync(file)) { console.log(chain, 'already deployed'); continue; }
  const art = compile(chain === 'elyon' ? 'paris' : 'cancun');
  let done = false;
  for (let attempt = 1; attempt <= 6 && !done; attempt++) {
    try {
      const provider = providerFor(chain);
      const wallet = loadWallet(provider);
      const factory = new ContractFactory(art.abi, art.bytecode, wallet);
      const overrides = chain === 'dac' ? { type: 0, gasPrice: (await provider.getFeeData()).gasPrice } : {};
      const vault = await factory.deploy(overrides);
      const deployTx = vault.deploymentTransaction();
      await vault.waitForDeployment();
      const addr = await vault.getAddress();
      console.log(chain, 'vault', addr, 'deployTx', deployTx.hash);
      const balNow = await provider.getBalance(BURNER);
      let seed = parseEther(SEEDS[chain]);
      const maxSeed = balNow - parseEther(FLOORS[chain]);
      if (seed > maxSeed) seed = maxSeed;
      let seedTx = null;
      if (seed > 0n) {
        const tx = await vault.seed({ value: seed, ...overrides });
        await tx.wait(); seedTx = tx.hash;
        console.log(chain, 'seeded', formatEther(seed), c.native, 'tx', seedTx);
      }
      const rec = { chain, chainId: c.chainId, native: c.native, rpc: c.rpc, explorer: c.explorer,
        vault: addr, deployTx: deployTx.hash, seedTx,
        seeded: formatEther(seed > 0n ? seed : 0n),
        vaultBalance: formatEther(await provider.getBalance(addr)),
        walletBalanceAfter: formatEther(await provider.getBalance(BURNER)),
        deployedAt: new Date().toISOString(), note: chain === 'elyon' ? 'paris evm' : chain === 'dac' ? 'legacy tx' : 'retry after nonce race' };
      fs.writeFileSync(file, JSON.stringify(rec, null, 1));
      done = true;
    } catch (e) {
      console.log(chain, 'attempt', attempt, 'FAILED', String(e.message).slice(0, 200));
      await sleep(8000);
    }
  }
  if (!done) console.log(chain, 'GAVE UP');
}
// refresh all.json
const all = {};
for (const chain of Object.keys(CHAINS)) {
  const f = new URL(`../deployments/${chain}.json`, import.meta.url);
  if (fs.existsSync(f)) all[chain] = JSON.parse(fs.readFileSync(f, 'utf8'));
}
fs.writeFileSync(new URL('../deployments/all.json', import.meta.url), JSON.stringify(all, null, 1));
console.log('DONE', Object.keys(all).join(','));
