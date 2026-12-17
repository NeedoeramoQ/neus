import fs from 'fs';
import { Contract, parseEther, formatEther } from 'ethers';
import { providerFor, loadWallet, BURNER } from '../../scripts/common.mjs';
const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const deployments = JSON.parse(fs.readFileSync(new URL('../deployments/all.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const [src, dest, amt] = ['dogeos','hoodi','0.019'];
const s = deployments[src], d = deployments[dest];
const sp = providerFor(src), dp = providerFor(dest);
const wallet = loadWallet(sp);
const vault = new Contract(s.vault, art.abi, wallet);
const destBalBefore = await dp.getBalance(BURNER);
const destVaultBefore = await dp.getBalance(d.vault);
const srcBalBefore = await sp.getBalance(BURNER);
console.log(`=== ${src} -> ${dest} ${amt} === src wallet ${formatEther(srcBalBefore)} dest wallet ${formatEther(destBalBefore)} dest vault ${formatEther(destVaultBefore)}`);
if (destVaultBefore < parseEther(amt)) { console.log('SKIP insufficient vault'); process.exit(2); }
const tx = await vault.deposit(d.chainId, BURNER, { value: parseEther(amt) });
const rc = await tx.wait();
console.log('deposit', tx.hash, `${s.explorer}/tx/${tx.hash}`, 'block', rc.blockNumber);
let paid=false;
for (let i=0;i<36;i++){ await sleep(10000); const vb=await dp.getBalance(d.vault); if(vb<destVaultBefore){paid=true;break;} console.log(' waiting',i+1); }
await sleep(5000);
const destBalAfter = await dp.getBalance(BURNER);
const destVaultAfter = await dp.getBalance(d.vault);
// find payout releaseTx in relayer state.json matching this deposit
let releaseTx=null, payout=null;
try {
  const st = JSON.parse(fs.readFileSync(new URL('../state.json', import.meta.url),'utf8'));
  for (const v of Object.values(st.processed||st.deposits||{})) {
    if (v && (v.depositTx===tx.hash || v.srcTx===tx.hash || v.tx===tx.hash)) { releaseTx=v.releaseTx||null; payout=v.payout||null; }
  }
  if (!releaseTx) { // fallback: most recent hoodi payout
    const all = Object.values(st.processed||st.deposits||{}).filter(v=>v&&v.releaseTx);
    all.sort((a,b)=>String(b.paidAt||'').localeCompare(String(a.paidAt||'')));
    if (all[0] && all[0].dest==='hoodi') { releaseTx=all[0].releaseTx; payout=all[0].payout; }
  }
} catch(e){ console.log('state read err', e.message); }
console.log('dest wallet after', formatEther(destBalAfter), 'vault after', formatEther(destVaultAfter), 'paid', paid, 'releaseTx', releaseTx);
fs.writeFileSync(new URL('../refill-hoodi-20261217.json', import.meta.url), JSON.stringify({src,dest,amount:amt,depositTx:tx.hash,depositLink:`${s.explorer}/tx/${tx.hash}`,releaseTx,releaseLink:releaseTx?`${d.explorer}/tx/${releaseTx}`:null,payoutWei:payout,srcWalletBefore:formatEther(srcBalBefore),destWalletBefore:formatEther(destBalBefore),destWalletAfter:formatEther(destBalAfter),destVaultBefore:formatEther(destVaultBefore),destVaultAfter:formatEther(destVaultAfter),payoutObserved:paid,at:new Date().toISOString()},null,1));
console.log('DONE');
