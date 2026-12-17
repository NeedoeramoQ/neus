import fs from 'fs';
import { Contract, formatEther, parseEther, formatUnits, parseUnits, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, deployment, BURNER, sleep, logLine } from './common.mjs';

// NEUS spam buy/sell sniper — own pool only, testnet only.
// Quota: cumulative native spent per cycle <= 25% of wallet balance at cycle start.
// Exception (Nee 2026-12-17): celoSepolia quota = min(2% balance, 0.02 CELO) —
// pool holds only ~0.06 WCELO, 25% quota leaked ~0.11 CELO/cycle vs depth.
// Celo also 2 buys + 2 sells/cycle (was 10+10): gas ~0.00574 CELO/tx dominated
// burn (~0.115/cycle at 20 tx); 4 tx targets ~0.023/cycle. Others unchanged.
// Gas floor reserve always kept. Kill switch: touch ~/workspace/neus/STOP-<chain>
const chain = process.argv[2];
if (!CHAINS[chain]) { console.error('usage: sniper.mjs <chain>'); process.exit(1); }
const cfg = CHAINS[chain];
const dep = deployment(chain);
const provider = providerFor(chain);
const wallet = loadWallet(provider);
const arts = artifacts();
const quoteMode = !!cfg.quoteToken;
const routerAbi = quoteMode ? JSON.parse(fs.readFileSync(new URL('../artifacts-tempo-router.json', import.meta.url), 'utf8')).abi : arts.NeusRouter.abi;
const router = new Contract(dep.contracts.NeusRouter, routerAbi, wallet);
const quote = quoteMode ? new Contract(cfg.quoteToken, ['function balanceOf(address) view returns(uint256)','function approve(address,uint256) returns(bool)'], wallet) : null;
const qDec = cfg.quoteDecimals ?? 18;
const fmtQ = v => quoteMode ? formatUnits(v, qDec) : formatEther(v);
const neus = new Contract(dep.contracts.NEUS, arts.NEUS.abi, wallet);
const pair = new Contract(dep.contracts.NeusPair, arts.NeusPair.abi, wallet);
const logFile = new URL(`../logs/sniper-${chain}.log`, import.meta.url).pathname;
const stopFile = new URL(`../STOP-${chain}`, import.meta.url).pathname;
const floor = quoteMode ? parseUnits(cfg.sniperFloor, qDec) : parseEther(cfg.sniperFloor);
let cycle = 0, trades = 0;

if (quoteMode) { try { await (await quote.approve(dep.contracts.NeusRouter, MaxUint256)).wait(); await (await neus.approve(dep.contracts.NeusRouter, MaxUint256)).wait(); } catch(e) { console.log('approve err', String(e.message).slice(0,200)); } }
logLine(logFile, { ev: 'start', chain, pid: process.pid, pair: dep.contracts.NeusPair });
console.log('sniper', chain, 'pid', process.pid, 'log', logFile);

while (true) {
  if (fs.existsSync(stopFile)) { logLine(logFile, { ev: 'stop-file' }); console.log('STOP file, exiting'); break; }
  try {
    const bal = quoteMode ? await quote.balanceOf(BURNER) : await provider.getBalance(BURNER);
    let quota = bal / 4n; // 25% balance quota
    if (chain === 'celoSepolia') { const cap = parseEther('0.02'); const pct = bal / 50n; quota = pct < cap ? pct : cap; }
    const spendable = bal > floor ? bal - floor : 0n;
    const cycleBudget = quota < spendable ? quota : spendable;
    if (cycleBudget <= 0n) {
      logLine(logFile, { ev: 'wait-gas', balance: fmtQ(bal), floor: cfg.sniperFloor });
      await sleep(60000); continue;
    }
    cycle++;
    let spent = 0n;
    const buysPerCycle = chain === 'celoSepolia' ? 2 : 10;
    const sellsPerCycle = chain === 'celoSepolia' ? 2 : 10;
    // Slice sized so total buy spend/cycle stays ~half the quota at any trade
    // count (10 buys: budget/20 each; Celo 2 buys: budget/4 each).
    const sliceDenom = BigInt(buysPerCycle * 2);
    const slice = cycleBudget / sliceDenom > 0n ? cycleBudget / sliceDenom : cycleBudget;
    // BUY spam
    for (let i = 0; i < buysPerCycle && spent + slice <= cycleBudget; i++) {
      if (fs.existsSync(stopFile)) break;
      const before = await neus.balanceOf(BURNER);
      const tx = quoteMode ? await router.buyNEUS(slice, 0) : await router.buyNEUS(0, { value: slice });
      const rc = await tx.wait();
      spent += slice; trades++;
      const after = await neus.balanceOf(BURNER);
      logLine(logFile, { ev: 'buy', cycle, i, nativeIn: fmtQ(slice), neusOut: formatEther(after - before), tx: rc.hash, spentCycle: fmtQ(spent), quota: fmtQ(quota) });
      await sleep(3000);
    }
    // SELL spam: sell back in slices (keep 50% of NEUS holdings as soulbound stash)
    const neusBal = await neus.balanceOf(BURNER);
    const sellTotal = neusBal / 2n;
    const sellSlice = sellTotal / BigInt(sellsPerCycle);
    for (let i = 0; i < sellsPerCycle && sellSlice > 0n; i++) {
      if (fs.existsSync(stopFile)) break;
      const tx = await router.sellNEUS(sellSlice, 0);
      const rc = await tx.wait();
      trades++;
      logLine(logFile, { ev: 'sell', cycle, i, neusIn: formatEther(sellSlice), tx: rc.hash });
      await sleep(3000);
    }
    const [r0, r1] = await pair.getReserves();
    logLine(logFile, { ev: 'cycle-done', cycle, trades, balance: fmtQ(quoteMode ? await quote.balanceOf(BURNER) : await provider.getBalance(BURNER)), reserves: [formatEther(r0), formatEther(r1)] });
    // Celo: pace cycles ~3min like the old 20-tx cycle, else 4-tx cycles spin
    // ~3x faster and gas/hour barely drops despite fewer trades/cycle.
    await sleep(chain === 'celoSepolia' ? 120000 : 15000);
  } catch (e) {
    logLine(logFile, { ev: 'error', msg: String(e.message || e).slice(0, 300) });
    await sleep(30000);
  }
}
