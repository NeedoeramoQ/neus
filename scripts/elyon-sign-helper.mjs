import fs from 'fs';
import { Wallet, getBytes, toUtf8String } from 'ethers';

const txt = fs.readFileSync('/home/hatch/workspace/airdrop-testnet-toolkit/WALLET-BACKUP.txt', 'utf8');
const m = txt.match(/private key \(hex, MetaMask import\)\s*:\s*([0-9a-fA-F]{64})/);
if (!m) { console.error('key not found'); process.exit(1); }
const w = new Wallet('0x' + m[1]);
let input = '';
process.stdin.on('data', d => input += d);
process.stdin.on('end', async () => {
  const raw = input.trim();
  // personal_sign params[0] is usually hex-encoded message
  const msg = raw.startsWith('0x') ? toUtf8String(getBytes(raw)) : raw;
  if (!msg.includes('sign in with your wallet') && !msg.includes('Elyon')) {
    console.error('refusing to sign non-login message');
    process.exit(2);
  }
  const sig = await w.signMessage(msg);
  process.stdout.write(sig);
});
