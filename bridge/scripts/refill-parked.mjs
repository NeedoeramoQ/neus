import fs from 'fs';
import { Contract, parseEther, formatEther } from 'ethers';
import { providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';
const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const deployments = JSON.parse(fs.readFileSync(new URL('../deployments/all.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const TESTS = [['dogeos','celoSepolia','0.6'],['dogeos','hoodi','0.05'],['dogeos','robinhood','0.0025']];
const results = [];
for (const [src, dest, amt] of TESTS) {
  const s = deployments[src], d = deployments[dest];
  const sp = providerFor(src), dp = providerFor(dest);
  const wallet = loadWallet(sp);
  const vault = new Contract(s.vault, art.abi, wallet);
  const destBalBefore = await dp.getBalance(BURNER);
  const destVaultBefore = await dp.getBalance(d.vault);
  console.log(`\n=== ${src} -> ${dest} ${amt} === dest wallet ${formatEther(destBalBefore)} vault ${formatEther(destVaultBefore)}`);
  if (destVaultBefore < parseEther(amt)) { console.log('SKIP insufficient vault'); results.push({src,dest,amount:amt,skipped:'vault'}); continue; }
  const tx = await vault.deposit(d.chainId, BURNER, { value: parseEther(amt) });
  const rc = await tx.wait();
  console.log('deposit', tx.hash, `${s.explorer}/tx/${tx.hash}`, 'block', rc.blockNumber);
  let paid=false;
  for (let i=0;i<36;i++){ await sleep(10000); const vb=await dp.getBalance(d.vault); if(vb<destVaultBefore){paid=true;break;} console.log(' waiting',i+1); }
  const destBalAfter = await dp.getBalance(BURNER);
  console.log('dest wallet after', formatEther(destBalAfter), 'paid', paid);
  results.push({src,dest,amount:amt,depositTx:tx.hash,depositLink:`${s.explorer}/tx/${tx.hash}`,destWalletBefore:formatEther(destBalBefore),destWalletAfter:formatEther(destBalAfter),payoutObserved:paid});
}
fs.writeFileSync(new URL('../refill-results.json', import.meta.url), JSON.stringify(results,null,1));
console.log('\nDONE');
