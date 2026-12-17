import fs from 'fs';
import { Wallet } from 'ethers';

const txt = fs.readFileSync('/home/hatch/workspace/airdrop-testnet-toolkit/WALLET-BACKUP.txt', 'utf8');
const m = txt.match(/private key \(hex, MetaMask import\)\s*:\s*([0-9a-fA-F]{64})/);
if (!m) { console.error('key not found in backup'); process.exit(1); }
const w = new Wallet('0x' + m[1]);
console.log('address', w.address);

const base = 'https://airdrop.elyon.network';
let cookie = '';
async function api(path, opts = {}) {
  const r = await fetch(base + path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...(opts.headers || {}) },
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  const body = await r.text();
  let json; try { json = JSON.parse(body); } catch { json = body.slice(0, 500); }
  console.log(path, r.status, JSON.stringify(json).slice(0, 800));
  return { status: r.status, json };
}

const { json: n } = await api('/v1/auth/nonce');
if (!n.nonce) process.exit(0);
const msg = `${n.domain} wants you to sign in with your wallet.\n\n${n.statement}\n\nAddress: ${w.address}\nNonce: ${n.nonce}\nIssued At: ${new Date().toISOString()}`;
const signature = await w.signMessage(msg);
const vr = await api('/v1/auth/verify', { method: 'POST', body: JSON.stringify({ message: msg, signature }) });
if (vr.status === 200) {
  await api('/v1/me');
  await api('/v1/me/points');
  await api('/v1/tasks');
}
