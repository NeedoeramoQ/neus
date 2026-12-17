import fs from 'fs';
import { Contract, formatEther } from 'ethers';
import { CHAINS, providerFor, loadWallet } from '../../scripts/common.mjs';

// NeusBridge relayer: polls Deposit events on every vault, pays out on the
// destination chain from that vault's liquidity. Fee: 0.1% of amount,
// retained in destination vault. (Dest gas is paid by relayer wallet, not
// deducted — testnet amounts are tiny; documented in README.)
// Safety: state file persists intent BEFORE payout and result after;
// on-chain released[id] replay check before every payout; anomaly or
// insufficient liquidity -> mark blocked, log, skip (never double-pay).
// Kill switch: touch ~/workspace/neus/bridge/STOP  (or kill process).

const FEE_BPS = 10n; // 0.1%
const POLL_MS = 20000;
// eth_getLogs range cap per query. LitVM LiteForge rejects ranges over
// 3000 blocks ("eth_getLogs range exceeds 3000 blocks; split the range"),
// and at ~253ms/block any downtime over ~13 min made the backlog range
// permanently unqueryable (2968 litvm poll_errors by 2026-12-17). Chunk
// every chain's scan and persist progress per chunk so catch-up resumes.
const MAX_LOG_RANGE = 2000;
const MAX_CHUNKS_PER_POLL = 25; // bounds catch-up work per chain per poll
// Fallback deposit detection via Blockscout explorer API when a chain's
// RPC poll fails (LitVM has only one public RPC; old Caldera endpoint is
// dead). Explorer logs are decoded with the vault ABI and fed through the
// same handleDeposit path, so replay protection is identical.
const EXPLORER_FALLBACK = {
  litvm: 'https://explorer.testnet.liteforge.zeeve.net/api/v2',
};
const STATE_FILE = new URL('../state.json', import.meta.url);
const LOG_FILE = new URL('../logs/relayer.log', import.meta.url);
const STOP_FILE = new URL('../STOP', import.meta.url);
const art = JSON.parse(fs.readFileSync(new URL('../artifacts.json', import.meta.url), 'utf8'));
const tempoArt = fs.existsSync(new URL('../artifacts-tempo.json', import.meta.url))
  ? JSON.parse(fs.readFileSync(new URL('../artifacts-tempo.json', import.meta.url), 'utf8')) : art;
const SCALE = 10n ** 12n; // tempo pathUSD 6dec <-> 18dec native units
const deployments = JSON.parse(fs.readFileSync(new URL('../deployments/all.json', import.meta.url), 'utf8'));
const byChainId = {};
for (const [name, d] of Object.entries(deployments)) byChainId[d.chainId] = { name, ...d };

function log(obj) {
  const line = JSON.stringify({ t: new Date().toISOString(), ...obj });
  fs.appendFileSync(LOG_FILE, line + '\n');
  console.log(line);
}
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
  catch { return { processed: {}, lastBlock: {} }; }
}
function saveState(s) {
  const tmp = new URL('../state.json.tmp', import.meta.url);
  fs.writeFileSync(tmp, JSON.stringify(s, null, 1));
  fs.renameSync(tmp, STATE_FILE);
}

const state = loadState();
const chains = {};
for (const [name, d] of Object.entries(deployments)) {
  const provider = providerFor(name);
  const wallet = loadWallet(provider);
  const isTempo = name === 'tempo';
  chains[name] = { ...d, provider, wallet, isTempo,
    vault: new Contract(d.vault, isTempo ? tempoArt.abi : art.abi, wallet),
    quote: isTempo ? new Contract(d.quoteToken, ['function balanceOf(address) view returns(uint256)'], provider) : null };
  if (state.lastBlock[name] == null) state.lastBlock[name] = null; // set on first poll
}
log({ event: 'relayer_start', chains: Object.keys(chains), feeBps: Number(FEE_BPS) });

async function handleDeposit(srcName, ev) {
  const { id, sender, recipient, amount, destChainId } = ev.args;
  const key = `${srcName}:${id}`;
  if (state.processed[key]?.status === 'paid') return;
  const dest = byChainId[Number(destChainId)];
  if (!dest) {
    state.processed[key] = { status: 'blocked', reason: `no vault for destChainId ${destChainId}`, src: srcName, amount: amount.toString(), recipient, at: new Date().toISOString() };
    saveState(state); log({ event: 'blocked', key, reason: state.processed[key].reason }); return;
  }
  const d = chains[dest.name];
  // normalize to 18-dec units (tempo deposits are 6-dec pathUSD)
  const amount18 = chains[srcName].isTempo ? amount * SCALE : amount;
  const fee = (amount18 * FEE_BPS) / 10000n;
  const payout18 = amount18 - fee;
  const payout = d.isTempo ? payout18 / SCALE : payout18;
  // replay + liquidity checks
  if (await d.vault.released(id)) {
    state.processed[key] = { status: 'paid', note: 'already released on-chain', dest: dest.name, at: new Date().toISOString() };
    saveState(state); log({ event: 'already_released', key, dest: dest.name }); return;
  }
  const liq = d.isTempo ? await d.quote.balanceOf(d.vault.target ?? d.vault) : await d.provider.getBalance(d.vault.target ?? d.vault);
  if (payout > liq) {
    state.processed[key] = { status: 'blocked', reason: `insufficient liquidity on ${dest.name}: need ${formatEther(payout)} have ${formatEther(liq)}`, src: srcName, dest: dest.name, amount: amount.toString(), recipient, at: new Date().toISOString() };
    saveState(state); log({ event: 'blocked', key, reason: state.processed[key].reason }); return;
  }
  // persist intent BEFORE payout
  state.processed[key] = { status: 'paying', src: srcName, dest: dest.name, sender, recipient, amount: amount.toString(), fee: fee.toString(), payout: payout.toString(), at: new Date().toISOString() };
  saveState(state);
  log({ event: 'paying', key, src: srcName, dest: dest.name, recipient, amount: formatEther(amount), fee: formatEther(fee), payout: formatEther(payout) });
  try {
    let tx;
    for (let attempt = 1; ; attempt++) {
      try { tx = await d.vault.release(id, recipient, payout); break; }
      catch (e) {
        if (await d.vault.released(id).catch(() => false)) throw e;
        if (attempt >= 6 || !/nonce|replacement|underpriced|timeout/i.test(e.message)) throw e;
        log({ event: 'payout_retry', key, attempt, error: String(e.message).slice(0, 120) });
        await new Promise(r => setTimeout(r, 8000));
      }
    }
    const rc = await tx.wait();
    state.processed[key] = { ...state.processed[key], status: 'paid', releaseTx: tx.hash, block: rc.blockNumber, paidAt: new Date().toISOString() };
    saveState(state);
    log({ event: 'paid', key, dest: dest.name, releaseTx: tx.hash, explorer: `${d.explorer}/tx/${tx.hash}` });
  } catch (e) {
    // unknown outcome: check on-chain before any retry
    let releasedNow = false;
    try { releasedNow = await d.vault.released(id); } catch {}
    state.processed[key] = { ...state.processed[key], status: releasedNow ? 'paid' : 'blocked', reason: releasedNow ? 'released despite error' : `payout error: ${String(e.message).slice(0, 200)}`, at: new Date().toISOString() };
    saveState(state);
    log({ event: releasedNow ? 'paid' : 'blocked', key, reason: state.processed[key].reason });
  }
}

async function explorerFallback(name, ch, rpcError) {
  const api = EXPLORER_FALLBACK[name];
  if (!api) return false;
  try {
    const vaultAddr = ch.vault.target ?? ch.vault.address;
    const res = await fetch(`${api}/addresses/${vaultAddr}/logs`, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`explorer HTTP ${res.status}`);
    const data = await res.json();
    const depositTopic = ch.vault.interface.getEvent('Deposit').topicHash;
    let found = 0;
    const items = (data.items || [])
      .filter(it => it.topics?.[0] === depositTopic && it.block_number > (state.lastBlock[name] ?? 0))
      .sort((a, b) => a.block_number - b.block_number);
    for (const it of items) {
      const parsed = ch.vault.interface.parseLog({ topics: it.topics, data: it.data });
      await handleDeposit(name, { args: parsed.args });
      found++;
    }
    log({ event: 'detection_fallback_used', chain: name, via: 'explorer_api', depositsFound: found,
      note: 'RPC poll failed; deposits (if any) handled via explorer logs, lastBlock not advanced past RPC-verified range',
      rpcError: String(rpcError.message).slice(0, 160) });
    return true;
  } catch (e2) {
    log({ event: 'detection_impaired', chain: name,
      error: `RPC and explorer fallback both failed; retrying next poll. rpc: ${String(rpcError.message).slice(0, 120)} | explorer: ${String(e2.message).slice(0, 120)}` });
    return false;
  }
}

async function poll() {
  for (const [name, ch] of Object.entries(chains)) {
    try {
      const head = await ch.provider.getBlockNumber();
      if (state.lastBlock[name] == null) { state.lastBlock[name] = head - 5; }
      let chunks = 0;
      while (state.lastBlock[name] < head && chunks < MAX_CHUNKS_PER_POLL) {
        const from = state.lastBlock[name] + 1;
        const to = Math.min(head, from + MAX_LOG_RANGE - 1);
        const events = await ch.vault.queryFilter(ch.vault.filters.Deposit(), from, to);
        for (const ev of events) await handleDeposit(name, ev);
        state.lastBlock[name] = to;
        saveState(state);
        chunks++;
      }
      if (state.lastBlock[name] < head) {
        log({ event: 'catching_up', chain: name, lastBlock: state.lastBlock[name], head, behind: head - state.lastBlock[name] });
      }
    } catch (e) {
      log({ event: 'poll_error', chain: name, error: String(e.message).slice(0, 200) });
      await explorerFallback(name, ch, e);
    }
  }
}

while (true) {
  if (fs.existsSync(STOP_FILE)) { log({ event: 'stop_file_seen_exiting' }); process.exit(0); }
  await poll();
  await new Promise(r => setTimeout(r, POLL_MS));
}
