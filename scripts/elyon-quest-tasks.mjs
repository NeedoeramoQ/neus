// Elyon quest chain tasks (testnet 55452774) — Nee approved 2026-12-17.
// claim() faucet +20 daily, send 1 ELN +15 daily, delegate(self) 10 ELN +150 once, mint() badge +75 once.
// Usage: node scripts/elyon-quest-tasks.mjs [all|daily]
import { Contract, JsonRpcProvider, parseEther, formatEther } from 'ethers';
import { loadWallet, BURNER } from './common.mjs';

const RPC = 'https://testnet.elyon.network/rpc';
const CAMPAIGN = '0xa73d15a71fe3e267169e3c773074c5addffd14a1';
const EXPLORER = 'https://explorertestnet.elyon.network/tx/';
const SEND_TO = '0x703c0ca3e21df5012019784734486d57d817831c'; // activation gas sender EOA, not self
const ABI = ['function claim()', 'function mint()', 'function delegate(address validator) payable', 'function undelegate()'];
const mode = process.argv[2] || 'all';
const fees = { maxPriorityFeePerGas: 1100000000n, maxFeePerGas: 5000000000n };

const provider = new JsonRpcProvider(RPC, 55452774, { staticNetwork: true });
const wallet = loadWallet(provider);
const c = new Contract(CAMPAIGN, ABI, wallet);
const bal = async () => formatEther(await provider.getBalance(BURNER));

async function step(name, fn) {
  console.log(`\n== ${name} == balance ${await bal()} ELN`);
  try {
    const tx = await fn();
    console.log('tx', tx.hash, EXPLORER + tx.hash);
    const rc = await tx.wait();
    console.log('confirmed block', rc.blockNumber, 'status', rc.status, 'balance', await bal(), 'ELN');
    return { name, hash: tx.hash, block: rc.blockNumber, status: rc.status };
  } catch (e) {
    const m = (e.info?.error?.message || e.shortMessage || e.message || '').slice(0, 300);
    console.log('FAILED/SKIPPED', name, m);
    return { name, error: m };
  }
}

const results = [];
if (!process.env.SKIP_CLAIM) results.push(await step('claim faucet', () => c.claim(fees)));
const sends = Number(process.env.SENDS || 3); // send_tx cap is 3/day (+15 each)
for (let i = 0; i < sends; i++)
  results.push(await step(`send 1 ELN #${i + 1}`, () => wallet.sendTransaction({ to: SEND_TO, value: parseEther('1'), ...fees })));
if (mode === 'all') {
  results.push(await step('delegate 10 ELN', () => c.delegate(BURNER, { value: parseEther('10'), ...fees })));
  results.push(await step('mint badge', () => c.mint(fees)));
}
console.log('\nRESULTS', JSON.stringify(results));
console.log('final balance', await bal(), 'ELN');
