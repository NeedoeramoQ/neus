import fs from 'fs';
import { Contract, parseEther, formatEther } from 'ethers';
import { providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';
const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const deployments = JSON.parse(fs.readFileSync(new URL('../deployments/all.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Celo vault holds only ~0.1007 CELO; deposit 0.1 DOGE -> payout 0.0999 CELO (0.1% fee)
const [src, dest, amt] = ['dogeos','celoSepolia','0.1'];
const s = deployments[src], d = deployments[dest];
const sp = providerFor(src), dp = providerFor(dest);
const wallet = loadWallet(sp);
const vault = new Contract(s.vault, art.abi, wallet);
const destBalBefore = await dp.getBalance(BURNER);
const destVaultBefore = await dp.getBalance(d.vault);
console.log(`=== ${src} -> ${dest} ${amt} === dest wallet ${formatEther(destBalBefore)} vault ${formatEther(destVaultBefore)}`);
if (destVaultBefore < parseEther(amt)) { console.log('SKIP insufficient vault'); process.exit(2); }
const tx = await vault.deposit(d.chainId, BURNER, { value: parseEther(amt) });
const rc = await tx.wait();
console.log('deposit', tx.hash, `${s.explorer}/tx/${tx.hash}`, 'block', rc.blockNumber);
let paid=false, payoutTx=null;
for (let i=0;i<36;i++){ await sleep(10000); const vb=await dp.getBalance(d.vault); if(vb<destVaultBefore){paid=true;break;} console.log(' waiting',i+1); }
const destBalAfter = await dp.getBalance(BURNER);
const destVaultAfter = await dp.getBalance(d.vault);
console.log('dest wallet after', formatEther(destBalAfter), 'vault after', formatEther(destVaultAfter), 'paid', paid);
fs.writeFileSync(new URL('../refill-celo-20261217.json', import.meta.url), JSON.stringify({src,dest,amount:amt,depositTx:tx.hash,depositLink:`${s.explorer}/tx/${tx.hash}`,destWalletBefore:formatEther(destBalBefore),destWalletAfter:formatEther(destBalAfter),destVaultBefore:formatEther(destVaultBefore),destVaultAfter:formatEther(destVaultAfter),payoutObserved:paid,at:new Date().toISOString()},null,1));
console.log('DONE');
