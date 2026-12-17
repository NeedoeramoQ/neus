// Bridge 0.01 SepETH -> Robinhood testnet via official Delayed Inbox depositEth()
// Approved by Nee 2026-12-17 08:36 WIB. Testnet only.
import { Contract, formatEther, parseEther } from 'ethers';
import { BURNER, CHAINS, loadWallet, providerFor, sleep } from './common.mjs';

const INBOX = '0xF2939afA86F6f933A3CE17fCAB007907B6b0B7a4'; // docs.robinhood.com/chain/protocol-contracts, testnet column, re-verified 2026-12-17
const AMOUNT = parseEther('0.01');

async function rhBalance() {
  const r = await fetch(`https://explorer.testnet.chain.robinhood.com/api/v2/addresses/${BURNER}`);
  const j = await r.json();
  return BigInt(j.coin_balance);
}

const provider = providerFor('sepolia');
const net = await provider.getNetwork();
if (Number(net.chainId) !== 11155111) throw new Error('wrong chain ' + net.chainId);
const wallet = loadWallet(provider);
const sepBefore = await provider.getBalance(BURNER);
const rhBefore = await rhBalance();
console.log(JSON.stringify({ ev: 'before', sepolia: formatEther(sepBefore), robinhood: formatEther(rhBefore) }));
if (sepBefore < AMOUNT + parseEther('0.001')) throw new Error('insufficient Sepolia balance');

const inbox = new Contract(INBOX, ['function depositEth() payable returns (uint256)'], wallet);
// Simulate first
const sim = await inbox.depositEth.staticCall({ value: AMOUNT });
console.log(JSON.stringify({ ev: 'simulated_ok', returns: sim.toString() }));
const gasEst = await inbox.depositEth.estimateGas({ value: AMOUNT });
console.log(JSON.stringify({ ev: 'gas_estimate', gas: gasEst.toString() }));

const tx = await inbox.depositEth({ value: AMOUNT });
console.log(JSON.stringify({ ev: 'sent', hash: tx.hash, link: `https://sepolia.etherscan.io/tx/${tx.hash}` }));
const receipt = await tx.wait(1);
const gasCost = receipt.gasUsed * receipt.gasPrice;
console.log(JSON.stringify({ ev: 'confirmed', block: receipt.blockNumber, status: receipt.status, gasUsed: receipt.gasUsed.toString(), gasCostEth: formatEther(gasCost) }));
if (receipt.status !== 1) throw new Error('L1 tx failed');

const sepAfter = await provider.getBalance(BURNER);
console.log(JSON.stringify({ ev: 'sepolia_after', sepolia: formatEther(sepAfter) }));

// Poll Robinhood credit (~9 min last time; sniper spends meanwhile, so look for jump >= 0.009)
let rhPrev = rhBefore;
for (let i = 0; i < 40; i++) {
  await sleep(30000);
  let bal;
  try { bal = await rhBalance(); } catch { continue; }
  console.log(JSON.stringify({ ev: 'poll', i, robinhood: formatEther(bal), deltaFromBefore: formatEther(bal - rhBefore) }));
  if (bal - rhPrev >= parseEther('0.009')) {
    console.log(JSON.stringify({ ev: 'credited', robinhoodAfter: formatEther(bal), jump: formatEther(bal - rhPrev), hash: tx.hash }));
    process.exit(0);
  }
  rhPrev = bal;
}
console.log(JSON.stringify({ ev: 'credit_not_seen_yet', hash: tx.hash, robinhood: formatEther(rhPrev) }));
process.exit(2);
