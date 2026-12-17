import fs from 'fs';
import { Contract, formatEther, formatUnits, parseEther, parseUnits, MaxUint256 } from 'ethers';
import { CHAINS, providerFor, loadWallet, artifacts, deployment, BURNER, sleep } from './common.mjs';

// NEUS fuel runway + auto top-up ladder (testnet only, approved 2026-12-17).
// Usage:
//   node scripts/fuel.mjs runway [--json]
//   node scripts/fuel.mjs topup [--dry-run|--live] [--chain <chain>]
// Ladder per parked chain (wallet < sniper floor):
//   1) NeusBridge vault refill (deposit from dogeos, 1:1 numeric, capped)
//   2) Partial LP removal, max 20% of owned LP per event, only if it lifts
//      wallet above floor; unstakes only the needed shortfall.
// Kill switches: ~/workspace/neus/STOP-fuel-topup (all), STOP-<chain> (per chain).
// Cooldowns: bridge 1h/chain, LP removal 6h/chain (logs/fuel-topup-state.json).
// Every action logged to logs/fuel-topup.log (JSONL) + printed for chat report.

const CHAIN_LIST = ['sepolia','litvm','dogeos','celoSepolia','robinhood','elyon','hoodi','arc','tempo'];
const arts = artifacts();
const bridgeDeps = JSON.parse(fs.readFileSync(new URL('../bridge/deployments/all.json', import.meta.url), 'utf8'));
const bridgeArt = JSON.parse(fs.readFileSync(new URL('../bridge/artifacts.json', import.meta.url), 'utf8'));
const stateFile = new URL('../logs/fuel-topup-state.json', import.meta.url).pathname;
const logFile = new URL('../logs/fuel-topup.log', import.meta.url).pathname;
const killFile = new URL('../STOP-fuel-topup', import.meta.url).pathname;

const dec = c => CHAINS[c].quoteDecimals ?? 18;
const fmt = (c, v) => formatUnits(v, dec(c));
const num = (c, v) => Number(fmt(c, v));
const floorOf = c => parseUnits(CHAINS[c].sniperFloor, dec(c));

function log(obj) {
  const line = { t: new Date().toISOString(), ...obj };
  fs.appendFileSync(logFile, JSON.stringify(line) + '\n');
  console.log(JSON.stringify(line));
}
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } }
function saveState(s) { fs.writeFileSync(stateFile, JSON.stringify(s, null, 1)); }

// Burn/day from sniper log cycle-done points: controlled = wallet balance +
// wrapped pool reserve (reserve[1], or reserve[0] for tempo quote-first pair).
// Decline of controlled over window = gas+fee leak, minus external inflows
// (faucet/bridge refills make it underestimate; clamped at >=0, flagged).
function burnEstimate(chain) {
  const f = new URL(`../logs/sniper-${chain}.log`, import.meta.url).pathname;
  let lines = [];
  try { lines = fs.readFileSync(f, 'utf8').trim().split('\n'); } catch { return null; }
  const pts = [];
  for (const l of lines) {
    try {
      const o = JSON.parse(l);
      if (o.ev !== 'cycle-done') continue;
      const wrappedRes = chain === 'tempo' ? Number(o.reserves[0]) * 1e12 : Number(o.reserves[1]);
      pts.push({ t: Date.parse(o.t), controlled: Number(o.balance) + wrappedRes, balance: Number(o.balance) });
    } catch {}
  }
  if (pts.length < 2) return null;
  const last = pts[pts.length - 1];
  for (const winH of [24, 48, 1e9]) {
    const seg = pts.filter(p => last.t - p.t <= winH * 3600e3);
    if (seg.length < 2) continue;
    const hours = (last.t - seg[0].t) / 3600e3;
    if (hours < 1) continue;
    // Sum only declining segments; upward jumps = external inflows
    // (faucet/bridge refill) and are excluded rather than netted.
    let decline = 0, inflows = 0;
    for (let i = 1; i < seg.length; i++) {
      const d = seg[i - 1].controlled - seg[i].controlled;
      if (d > 0) decline += d; else inflows -= d;
    }
    return {
      windowHours: +hours.toFixed(1),
      burnPerDay: decline / hours * 24,
      netInflow: inflows > decline,
      points: seg.length,
    };
  }
  return null;
}

async function snapshot(chain) {
  for (let i = 0; ; i++) {
    try { return await snapshotOnce(chain); }
    catch (e) { if (i >= 2) throw e; await sleep(4000); }
  }
}
async function snapshotOnce(chain) {
  const cfg = CHAINS[chain], dep = deployment(chain), provider = providerFor(chain);
  const quoteMode = !!cfg.quoteToken;
  const walletBal = quoteMode
    ? await new Contract(cfg.quoteToken, ['function balanceOf(address) view returns(uint256)'], provider).balanceOf(BURNER)
    : await provider.getBalance(BURNER);
  const pair = new Contract(dep.contracts.NeusPair, arts.NeusPair.abi, provider);
  const staking = new Contract(dep.contracts.NeusStaking, arts.NeusStaking.abi, provider);
  const [token0, reserves, lpTotal, lpWallet, lpStaked] = await Promise.all([
    pair.token0(), pair.getReserves(), pair.totalSupply(), pair.balanceOf(BURNER), staking.staked(BURNER),
  ]);
  const wrappedAddr = quoteMode ? cfg.quoteToken : dep.contracts.WrappedNative;
  const wrappedReserve = token0.toLowerCase() === wrappedAddr.toLowerCase() ? reserves[0] : reserves[1];
  const lpOwned = lpWallet + lpStaked;
  const recoverable = lpTotal > 0n ? wrappedReserve * lpOwned / lpTotal : 0n;
  const vaultAddr = bridgeDeps[chain]?.vault;
  let vaultBal = 0n;
  if (vaultAddr) {
    vaultBal = quoteMode
      ? await new Contract(cfg.quoteToken, ['function balanceOf(address) view returns(uint256)'], provider).balanceOf(vaultAddr)
      : await provider.getBalance(vaultAddr);
  }
  const burn = burnEstimate(chain);
  const walletN = num(chain, walletBal), floorN = Number(cfg.sniperFloor);
  const totalControlled = walletN + num(chain, vaultBal) + num(chain, recoverable);
  const runway = amt => burn && burn.burnPerDay > 0 ? +(amt / burn.burnPerDay).toFixed(1) : null;
  return {
    chain, native: cfg.native, explorer: cfg.explorer,
    wallet: walletN, floor: floorN, parked: walletBal < floorOf(chain),
    vault: num(chain, vaultBal), poolWrappedReserve: num(chain, recoverable),
    lpWallet: formatEther(lpWallet), lpStaked: formatEther(lpStaked),
    burnPerDay: burn ? +burn.burnPerDay.toFixed(6) : null,
    burnWindowHours: burn?.windowHours ?? null, burnNetInflow: burn?.netInflow ?? null,
    runwayWalletDays: runway(Math.max(0, walletN - floorN)),
    runwayTotalDays: runway(Math.max(0, totalControlled - floorN)),
    _raw: { walletBal, vaultBal, recoverable, lpWallet, lpStaked, lpOwned, lpTotal, wrappedReserve },
  };
}

async function runway(json) {
  const rows = [];
  for (const c of CHAIN_LIST) {
    try { const { _raw, ...r } = await snapshot(c); rows.push(r); }
    catch (e) { rows.push({ chain: c, error: String(e.message || e).slice(0, 160) }); }
  }
  if (json) { console.log(JSON.stringify(rows, null, 1)); return rows; }
  console.log('| Chain | Wallet | Floor | Vault | Pool recoverable | Burn/day | Runway wallet | Runway total | State |');
  console.log('|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    if (r.error) { console.log(`| ${r.chain} | ERROR ${r.error} |`); continue; }
    const f = v => v == null ? 'n/a' : (+v).toPrecision(4);
    const rd = v => v == null ? 'n/a' : v > 365 ? '>1y' : v + 'd';
    console.log(`| ${r.chain} | ${f(r.wallet)} ${r.native} | ${r.floor} | ${f(r.vault)} | ${f(r.poolWrappedReserve)} | ${f(r.burnPerDay)} | ${rd(r.runwayWalletDays)} | ${rd(r.runwayTotalDays)} | ${r.parked ? 'PARKED' : 'trading'} |`);
  }
  console.log('\nBurn method: decline of (wallet + wrapped pool reserve) over sniper-log cycle-done window (<=24h preferred); external inflows (faucet/bridge) underestimate burn; net-inflow chains clamp to 0. Runway = (amount - floor)/burn. Estimates only.');
  return rows;
}

async function bridgeRefill(chain, snap, needed, dry) {
  // Cap: one floor-worth, and <=0.02 for ETH-native chains (standing approval).
  const capN = CHAINS[chain].native === 'ETH' ? Math.min(0.02, snap.floor) : snap.floor;
  const amtN = Math.min(num(chain, needed), capN);
  const amt = parseUnits(amtN.toFixed(dec(chain)), dec(chain));
  if (amt <= 0n) return { ok: false, why: 'amount zero' };
  if (snap._raw.vaultBal < amt) return { ok: false, why: `dest vault ${snap.vault} < needed ${amtN}` };
  const src = chain === 'dogeos' ? 'elyon' : 'dogeos';
  const srcProvider = providerFor(src);
  const srcBal = await srcProvider.getBalance(BURNER);
  // Bridge is 1:1 numeric in 18-dec native units; tempo quote is 6-dec.
  const depositWei = chain === 'tempo' ? amt * 10n ** 12n : amt;
  if (srcBal < depositWei + parseEther(CHAINS[src].sniperFloor)) return { ok: false, why: `source ${src} balance low` };
  if (dry) return { ok: true, dry: true, src, amount: amtN };
  const wallet = loadWallet(srcProvider);
  const vault = new Contract(bridgeDeps[src].vault, bridgeArt.abi, wallet);
  let tx;
  for (let i = 0; i < 3; i++) {
    try { tx = await vault.deposit(CHAINS[chain].chainId, BURNER, { value: depositWei }); break; }
    catch (e) { if (i === 2 || !/nonce/i.test(String(e.message))) throw e; await sleep(5000); }
  }
  const rc = await tx.wait();
  log({ ev: 'bridge-deposit', chain, src, amount: amtN, tx: tx.hash, link: `${CHAINS[src].explorer}/tx/${tx.hash}`, block: rc.blockNumber });
  const provider = providerFor(chain);
  const before = snap._raw.walletBal;
  for (let i = 0; i < 12; i++) {
    await sleep(10000);
    const now = CHAINS[chain].quoteToken
      ? await new Contract(CHAINS[chain].quoteToken, ['function balanceOf(address) view returns(uint256)'], provider).balanceOf(BURNER)
      : await provider.getBalance(BURNER);
    if (now > before) return { ok: true, src, amount: amtN, tx: tx.hash, link: `${CHAINS[src].explorer}/tx/${tx.hash}`, walletAfter: num(chain, now) };
  }
  return { ok: false, why: 'payout not observed in 120s (relayer may still pay)', tx: tx.hash, link: `${CHAINS[src].explorer}/tx/${tx.hash}` };
}

async function lpRemoval(chain, snap, needed, dry) {
  const { lpOwned, lpWallet, lpStaked, lpTotal, wrappedReserve } = snap._raw;
  if (lpOwned === 0n || wrappedReserve === 0n) return { ok: false, why: 'no LP/reserve' };
  const maxLp = lpOwned * 20n / 100n;
  const maxOut = wrappedReserve * maxLp / lpTotal;
  if (maxOut < needed) return { ok: false, why: `20% LP yields ${fmt(chain, maxOut)} < needed ${fmt(chain, needed)} (pointless, pool preserved)` };
  // LP needed for `needed` native, +5% buffer, capped at 20%.
  let lpAmt = needed * lpTotal / wrappedReserve * 105n / 100n;
  if (lpAmt > maxLp) lpAmt = maxLp;
  if (dry) return { ok: true, dry: true, lp: formatEther(lpAmt), expectedNative: fmt(chain, wrappedReserve * lpAmt / lpTotal) };
  const provider = providerFor(chain), wallet = loadWallet(provider), dep = deployment(chain);
  const pair = new Contract(dep.contracts.NeusPair, arts.NeusPair.abi, wallet);
  const staking = new Contract(dep.contracts.NeusStaking, arts.NeusStaking.abi, wallet);
  const routerAbi = CHAINS[chain].quoteToken
    ? JSON.parse(fs.readFileSync(new URL('../artifacts-tempo-router.json', import.meta.url), 'utf8')).abi
    : arts.NeusRouter.abi;
  const router = new Contract(dep.contracts.NeusRouter, routerAbi, wallet);
  const txs = [];
  const send = async (label, fn) => {
    for (let i = 0; i < 3; i++) {
      try { const tx = await fn(); const rc = await tx.wait(); txs.push({ label, tx: tx.hash, link: `${CHAINS[chain].explorer}/tx/${tx.hash}`, block: rc.blockNumber }); log({ ev: 'lp-' + label, chain, tx: tx.hash, link: `${CHAINS[chain].explorer}/tx/${tx.hash}` }); return; }
      catch (e) { if (i === 2 || !/nonce/i.test(String(e.message))) throw e; await sleep(5000); }
    }
  };
  if (lpWallet < lpAmt) await send('unstake', () => staking.withdraw(lpAmt - lpWallet));
  const allowance = await pair.allowance(BURNER, dep.contracts.NeusRouter);
  if (allowance < lpAmt) await send('approve', () => pair.approve(dep.contracts.NeusRouter, MaxUint256));
  await send('remove', () => CHAINS[chain].quoteToken ? router.removeLiquidity(lpAmt) : router.removeLiquidityETH(lpAmt));
  const after = await snapshot(chain);
  return { ok: true, lp: formatEther(lpAmt), txs, walletAfter: after.wallet, parkedAfter: after.parked };
}

async function topup({ dry, only }) {
  if (fs.existsSync(killFile)) { log({ ev: 'kill-switch', file: 'STOP-fuel-topup' }); return; }
  const state = loadState();
  for (const chain of CHAIN_LIST.filter(c => !only || c === only)) {
    if (fs.existsSync(new URL(`../STOP-${chain}`, import.meta.url).pathname)) { log({ ev: 'skip-stop-chain', chain }); continue; }
    let snap;
    try { snap = await snapshot(chain); } catch (e) { log({ ev: 'snapshot-error', chain, msg: String(e.message).slice(0, 200) }); continue; }
    if (!snap.parked) { console.log(`${chain}: trading wallet=${snap.wallet} floor=${snap.floor}`); continue; }
    const target = floorOf(chain) * 120n / 100n;
    const needed = target - snap._raw.walletBal;
    log({ ev: 'parked', chain, wallet: snap.wallet, floor: snap.floor, needed: fmt(chain, needed), vault: snap.vault, poolRecoverable: snap.poolWrappedReserve, dry });
    const now = Date.now();
    // 1) Bridge vault refill
    let done = false;
    if (!state[chain]?.bridgeAt || now - state[chain].bridgeAt > 3600e3) {
      try {
        const r = await bridgeRefill(chain, snap, needed, dry);
        log({ ev: 'bridge-result', chain, ...r });
        if (r.ok && !dry) { state[chain] = { ...state[chain], bridgeAt: now }; saveState(state); }
        if (r.ok) done = true;
      } catch (e) { log({ ev: 'bridge-error', chain, msg: String(e.message).slice(0, 250) }); }
    } else log({ ev: 'bridge-cooldown', chain });
    if (done && !dry) { const s2 = await snapshot(chain); if (!s2.parked) continue; snap = s2; }
    if (done && dry) continue;
    // 2) Partial LP removal (max 20%, only if it clears floor)
    if (state[chain]?.lpAt && now - state[chain].lpAt < 6 * 3600e3) { log({ ev: 'lp-cooldown', chain }); continue; }
    try {
      const stillNeeded = floorOf(chain) * 105n / 100n - snap._raw.walletBal;
      const r = await lpRemoval(chain, snap, stillNeeded > 0n ? stillNeeded : needed, dry);
      log({ ev: 'lp-result', chain, ...r });
      if (r.ok && !dry) { state[chain] = { ...state[chain], lpAt: now }; saveState(state); }
    } catch (e) { log({ ev: 'lp-error', chain, msg: String(e.message).slice(0, 250) }); }
  }
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'runway') await runway(args.includes('--json'));
else if (cmd === 'topup') {
  const dry = !args.includes('--live');
  const ci = args.indexOf('--chain');
  await topup({ dry, only: ci >= 0 ? args[ci + 1] : null });
} else { console.error('usage: fuel.mjs runway [--json] | topup [--dry-run|--live] [--chain <chain>]'); process.exit(1); }
