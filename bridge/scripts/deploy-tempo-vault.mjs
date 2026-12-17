import fs from 'fs';
import solc from 'solc';
import { ContractFactory, Contract, parseUnits, formatUnits, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';
const chain = 'tempo', c = CHAINS[chain], SEED = '20';
const src = fs.readFileSync(new URL('../contracts/NeusBridgeVaultTempo.sol', import.meta.url), 'utf8');
const out = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity',
  sources: { 'NeusBridgeVaultTempo.sol': { content: src } },
  settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 },
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } })));
for (const e of out.errors || []) console.log(e.severity, e.formattedMessage);
const art = out.contracts['NeusBridgeVaultTempo.sol'].NeusBridgeVaultTempo;
fs.writeFileSync(new URL('../artifacts-tempo.json', import.meta.url),
  JSON.stringify({ abi: art.abi, bytecode: '0x' + art.evm.bytecode.object }, null, 1));
const provider = providerFor(chain), wallet = loadWallet(provider);
const quote = new Contract(c.quoteToken, ['function balanceOf(address) view returns(uint256)','function approve(address,uint256) returns(bool)'], wallet);
console.log('pathUSD balance', formatUnits(await quote.balanceOf(BURNER), 6));
const vault = await new ContractFactory(art.abi, '0x' + art.evm.bytecode.object, wallet).deploy(c.quoteToken);
const deployTx = vault.deploymentTransaction(); await vault.waitForDeployment();
const addr = await vault.getAddress();
console.log('vault', addr, 'deployTx', deployTx.hash);
await (await quote.approve(addr, MaxUint256)).wait();
const seedTx = await vault.seed(parseUnits(SEED, 6)); await seedTx.wait();
console.log('seeded', SEED, 'tx', seedTx.hash);
const rec = { chain, chainId: c.chainId, native: c.native, rpc: c.rpc, explorer: c.explorer, vault: addr,
  deployTx: deployTx.hash, seedTx: seedTx.hash, seeded: SEED, quoteToken: c.quoteToken, quoteDecimals: 6,
  vaultBalance: formatUnits(await quote.balanceOf(addr), 6),
  walletBalanceAfter: formatUnits(await quote.balanceOf(BURNER), 6),
  deployedAt: new Date().toISOString(),
  note: 'Tempo vault holds pathUSD (6 dec); relayer scales x1e12 to 18-dec native units' };
fs.writeFileSync(new URL(`../deployments/${chain}.json`, import.meta.url), JSON.stringify(rec, null, 1));
const allFile = new URL('../deployments/all.json', import.meta.url);
const all = JSON.parse(fs.readFileSync(allFile, 'utf8')); all[chain] = rec;
fs.writeFileSync(allFile, JSON.stringify(all, null, 1));
console.log('DONE', JSON.stringify(rec));
