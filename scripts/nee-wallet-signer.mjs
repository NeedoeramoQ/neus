import fs from 'fs';
import http from 'http';
import { Wallet, getBytes, toUtf8String } from 'ethers';

const txt = fs.readFileSync('/home/hatch/workspace/airdrop-testnet-toolkit/WALLET-BACKUP.txt', 'utf8');
const m = txt.match(/private key \(hex, MetaMask import\)\s*:\s*([0-9a-fA-F]{64})/);
if (!m) { console.error('key not found in backup'); process.exit(1); }
const w = new Wallet('0x' + m[1]);
console.log('NEE Wallet signer for', w.address, 'on 127.0.0.1:8791');

async function handle(method, params) {
  console.log('[rpc]', method, JSON.stringify(params).slice(0, 160));
  switch (method) {
    case 'eth_requestAccounts':
    case 'eth_accounts':
      return [w.address];
    case 'eth_chainId':
      return '0x34e4b2e'; // 55452774 Elyon testnet
    case 'net_version':
      return '55452774';
    case 'wallet_switchEthereumChain':
    case 'wallet_addEthereumChain':
    case 'wallet_requestPermissions':
    case 'wallet_watchAsset':
      return null;
    case 'personal_sign': {
      const raw = params[0];
      const msg = raw.startsWith('0x') ? toUtf8String(getBytes(raw)) : raw;
      if (!msg.includes('sign in with your wallet')) {
        throw Object.assign(new Error('NEE Wallet only signs login messages'), { code: 4001 });
      }
      console.log('[rpc] signing login message');
      return await w.signMessage(msg);
    }
    case 'eth_signTypedData_v4':
    case 'eth_sendTransaction':
    case 'eth_signTransaction':
      throw Object.assign(new Error('NEE Wallet: transactions/typed-data disabled'), { code: 4200 });
    default: {
      // read-only chain calls proxied to Elyon testnet RPC
      const r = await fetch('https://testnet.elyon.network/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      const data = await r.json();
      if (data.error) throw Object.assign(new Error(JSON.stringify(data.error).slice(0, 200)), { code: -32603 });
      return data.result;
    }
  }
}

http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/rpc') { res.writeHead(404); return res.end(); }
  let body = '';
  req.on('data', d => body += d);
  req.on('end', async () => {
    try {
      const { method, params } = JSON.parse(body);
      const result = await handle(method, params || []);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ result }));
    } catch (e) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: e.message, code: e.code || -32603 } }));
    }
  });
}).listen(8791, '127.0.0.1');
