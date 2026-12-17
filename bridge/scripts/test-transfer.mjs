import fs from 'fs';
import { Contract, parseEther, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';

const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const deployments = JSON.parse(fs.readFileSync(new URL('../deployments/all.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// [src, dest, amount]
const TESTS = [
  
  ['sepolia', 'hoodi', '0.001'],
  ['dogeos', 'celoSepolia', '0.1'],
];
const results = [];
for (const [src, dest, amt] of TESTS) {
  const s = deployments[src], d = deployments[dest];
  const sp = providerFor(src), dp = providerFor(dest);
  const wallet = loadWallet(sp);
  const vault = new Contract(s.vault, art.abi, wallet);
  const destBalBefore = await dp.getBalance(BURNER);
  const destVaultBefore = await dp.getBalance(d.vault);
  console.log(`\n=== ${src} -> ${dest} ${amt} ${s.native} ===`);
  console.log('dest wallet before', formatEther(destBalBefore), d.native, '| dest vault before', formatEther(destVaultBefore));
  const tx = await vault.deposit(d.chainId, BURNER, { value: parseEther(amt) });
  const rc = await tx.wait();
  console.log('deposit tx', tx.hash, `${s.explorer}/tx/${tx.hash}`, 'block', rc.blockNumber);
  // wait for relayer payout: dest vault balance drops
  let paid = null;
  for (let i = 0; i < 30; i++) {
    await sleep(10000);
    const vb = await dp.getBalance(d.vault);
    if (vb < destVaultBefore) { paid = vb; break; }
    console.log(' waiting relayer...', i + 1);
  }
  const destBalAfter = await dp.getBalance(BURNER);
  const destVaultAfter = await dp.getBalance(d.vault);
  console.log('dest wallet after', formatEther(destBalAfter), d.native, '| dest vault after', formatEther(destVaultAfter));
  console.log('payout observed:', paid !== null, '| vault delta', formatEther(destVaultBefore - destVaultAfter));
  results.push({ src, dest, amount: amt, depositTx: tx.hash, depositLink: `${s.explorer}/tx/${tx.hash}`,
    destWalletBefore: formatEther(destBalBefore), destWalletAfter: formatEther(destBalAfter),
    destVaultBefore: formatEther(destVaultBefore), destVaultAfter: formatEther(destVaultAfter),
    payoutObserved: paid !== null });
}
fs.writeFileSync(new URL('../test-results.json', import.meta.url), JSON.stringify(results, null, 1));
console.log('\nDONE');
