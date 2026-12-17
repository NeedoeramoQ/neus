import fs from 'fs';
import { ContractFactory, parseEther, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';
// usage: node deploy-one.mjs <chain> <seed>
const chain = process.argv[2], seedAmt = process.argv[3];
const c = CHAINS[chain]; if (!c) { console.error('unknown chain'); process.exit(1); }
const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const file = new URL(`../deployments/${chain}.json`, import.meta.url);
if (fs.existsSync(file)) { console.log(chain, 'already', JSON.parse(fs.readFileSync(file,'utf8')).vault); process.exit(0); }
const provider = providerFor(chain);
const wallet = loadWallet(provider);
console.log(chain, 'balance', formatEther(await provider.getBalance(BURNER)), c.native);
const factory = new ContractFactory(art.abi, art.bytecode, wallet);
const vault = await factory.deploy();
const deployTx = vault.deploymentTransaction();
await vault.waitForDeployment();
const addr = await vault.getAddress();
console.log(chain, 'vault', addr, 'deployTx', deployTx.hash);
let seedTx = null;
const seed = parseEther(seedAmt);
if (seed > 0n) { const tx = await vault.seed({ value: seed }); await tx.wait(); seedTx = tx.hash; console.log(chain,'seeded',seedAmt,'tx',seedTx); }
const rec = { chain, chainId: c.chainId, native: c.native, rpc: c.rpc, explorer: c.explorer, vault: addr,
  deployTx: deployTx.hash, seedTx, seeded: seedAmt,
  vaultBalance: formatEther(await provider.getBalance(addr)),
  walletBalanceAfter: formatEther(await provider.getBalance(BURNER)),
  deployedAt: new Date().toISOString() };
fs.writeFileSync(file, JSON.stringify(rec, null, 1));
const allFile = new URL('../deployments/all.json', import.meta.url);
const all = JSON.parse(fs.readFileSync(allFile, 'utf8')); all[chain] = rec;
fs.writeFileSync(allFile, JSON.stringify(all, null, 1));
console.log('DONE', JSON.stringify(rec));
