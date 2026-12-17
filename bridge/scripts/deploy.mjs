import fs from 'fs';
import solc from 'solc';
import { ContractFactory, parseEther, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';

// conservative seeds; always keep deploy+relayer+sniper gas reserve
const SEEDS = {
  sepolia: '0.02', hoodi: '0.2', robinhood: '0.003', litvm: '0.02',
  dogeos: '15', celoSepolia: '0.8', elyon: '7', dac: '0.15',
};
const FLOORS = { // min wallet balance to keep after seed
  sepolia: '0.03', hoodi: '0.3', robinhood: '0.004', litvm: '0.05',
  dogeos: '20', celoSepolia: '1.5', elyon: '10', dac: '0.3',
};

const src = fs.readFileSync(new URL('../contracts/NeusBridgeVault.sol', import.meta.url), 'utf8');
const input = {
  language: 'Solidity',
  sources: { 'NeusBridgeVault.sol': { content: src } },
  settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of out.errors || []) console.log(e.severity, e.formattedMessage);
const art = out.contracts['NeusBridgeVault.sol'].NeusBridgeVault;
fs.writeFileSync(new URL('../artifacts.json', import.meta.url),
  JSON.stringify({ abi: art.abi, bytecode: '0x' + art.evm.bytecode.object }, null, 1));
console.log('compiled, bytecode bytes', art.evm.bytecode.object.length / 2);

const results = {};
for (const chain of Object.keys(SEEDS)) {
  const c = CHAINS[chain];
  const file = new URL(`../deployments/${chain}.json`, import.meta.url);
  if (fs.existsSync(file)) { results[chain] = JSON.parse(fs.readFileSync(file, 'utf8')); console.log(chain, 'already deployed', results[chain].vault); continue; }
  try {
    const provider = providerFor(chain);
    const wallet = loadWallet(provider);
    const balBefore = await provider.getBalance(BURNER);
    console.log(chain, 'balance', formatEther(balBefore), c.native);
    const factory = new ContractFactory(art.abi, '0x' + art.evm.bytecode.object, wallet);
    const vault = await factory.deploy();
    const deployTx = vault.deploymentTransaction();
    await vault.waitForDeployment();
    const addr = await vault.getAddress();
    console.log(chain, 'vault', addr, 'deployTx', deployTx.hash);
    // seed, respecting floor
    const balNow = await provider.getBalance(BURNER);
    let seed = parseEther(SEEDS[chain]);
    const maxSeed = balNow - parseEther(FLOORS[chain]);
    if (seed > maxSeed) seed = maxSeed;
    let seedTx = null;
    if (seed > 0n) {
      const tx = await vault.seed({ value: seed });
      await tx.wait();
      seedTx = tx.hash;
      console.log(chain, 'seeded', formatEther(seed), c.native, 'tx', seedTx);
    } else console.log(chain, 'seed skipped (floor)');
    const vaultBal = await provider.getBalance(addr);
    const walletBal = await provider.getBalance(BURNER);
    results[chain] = {
      chain, chainId: c.chainId, native: c.native, rpc: c.rpc, explorer: c.explorer,
      vault: addr, deployTx: deployTx.hash, seedTx,
      seeded: formatEther(seed > 0n ? seed : 0n),
      vaultBalance: formatEther(vaultBal), walletBalanceAfter: formatEther(walletBal),
      deployedAt: new Date().toISOString(),
    };
    fs.writeFileSync(file, JSON.stringify(results[chain], null, 1));
  } catch (e) {
    console.log(chain, 'FAILED', String(e.message).slice(0, 300));
    results[chain] = { chain, error: String(e.message).slice(0, 300) };
  }
}
fs.writeFileSync(new URL('../deployments/all.json', import.meta.url), JSON.stringify(results, null, 1));
console.log('DONE');
