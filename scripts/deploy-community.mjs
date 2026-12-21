// Deploy NeusCommunity (public mint + signaling vote) to NEUS testnets.
// Testnet only. Skips chains below gas floor headroom; records results JSON.
import fs from 'fs';
import solc from 'solc';
import { ContractFactory, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from './common.mjs';

const src = fs.readFileSync(new URL('../contracts/NeusCommunity.sol', import.meta.url), 'utf8');
function compile(evmVersion) {
  const input = { language: 'Solidity', sources: { 'NeusCommunity.sol': { content: src } },
    settings: { evmVersion, optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  for (const e of out.errors || []) if (e.severity === 'error') throw new Error(e.formattedMessage);
  const c = out.contracts['NeusCommunity.sol'].NeusCommunity;
  return { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
}
const cancun = compile('cancun'), paris = compile('paris');
console.log('bytecode bytes cancun', (cancun.bytecode.length - 2) / 2, 'paris', (paris.bytecode.length - 2) / 2);
fs.writeFileSync(new URL('../artifacts-community.json', import.meta.url),
  JSON.stringify({ NeusCommunity: cancun, NeusCommunityParis: paris }, null, 1));

const outFile = new URL('../deployments/community.json', import.meta.url);
const results = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
const chains = process.argv[2] ? process.argv[2].split(',') :
  ['sepolia','hoodi','litvm','dogeos','celoSepolia','robinhood','elyon','arc','tempo'];
for (const chain of chains) {
  if (results[chain]?.address) { console.log(chain, 'already', results[chain].address); continue; }
  try {
    const provider = providerFor(chain);
    const wallet = loadWallet(provider);
    const bal = await provider.getBalance(BURNER);
    console.log(chain, 'balance', formatEther(bal), CHAINS[chain].native);
    const art = chain === 'elyon' ? paris : cancun;
    const factory = new ContractFactory(art.abi, art.bytecode, wallet);
    const contract = await factory.deploy();
    const tx = contract.deploymentTransaction();
    await contract.waitForDeployment();
    const address = await contract.getAddress();
    results[chain] = { address, tx: tx.hash, chainId: CHAINS[chain].chainId,
      explorer: CHAINS[chain].explorer, deployedAt: new Date().toISOString() };
    console.log(chain, 'DEPLOYED', address, tx.hash);
  } catch (e) {
    results[chain] = { error: String(e.message || e).slice(0, 300), at: new Date().toISOString() };
    console.log(chain, 'FAILED', results[chain].error);
  }
  fs.writeFileSync(outFile, JSON.stringify(results, null, 1));
}
console.log(JSON.stringify(results, null, 1));
