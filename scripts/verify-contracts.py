#!/usr/bin/env python3
"""Verify NEUS testnet contracts via Sourcify (no API key) + Blockscout standard-input.
Testnet only. Reports honestly per contract; writes frontend/verification.json."""
import json, os, sys, time, urllib.request, urllib.error

BASE = os.path.join(os.path.dirname(__file__), '..')
COMPILER = '0.8.26+commit.8a97fa7a'
WRAPPED = {  # from scripts/common.mjs
 'sepolia': ('Wrapped Ether','WETH'), 'hoodi': ('Wrapped Ether','WETH'),
 'litvm': ('Wrapped zkLTC','WzkLTC'), 'dogeos': ('Wrapped DOGE','WDOGE'),
 'celoSepolia': ('Wrapped CELO','WCELO'), 'robinhood': ('Wrapped Ether','WETH'),
 'elyon': ('Wrapped ELN','WELN'), 'arc': ('Wrapped USDC','WUSDC')}
ORDER = ['sepolia','hoodi','litvm','dogeos','celoSepolia','robinhood','elyon','arc','tempo']
SOURCIFY_CHAINS = {11155111,560048,5042002,11142220,6281971,46630,42431}  # from sourcify.dev/server/chains
BLOCKSCOUT = {'litvm':'https://explorer.testnet.liteforge.zeeve.net',
              'celoSepolia':'https://celo-sepolia.blockscout.com',
              'robinhood':'https://explorer.testnet.chain.robinhood.com',
              'arc':'https://explorer.testnet.arc.io'}

def src(path): return open(os.path.join(BASE, path)).read()
def std_input(file, evm='cancun'):
    return {'language':'Solidity','sources':{file:{'content':src('contracts/'+file) if not file.startswith('NeusBridge') else src('bridge/contracts/'+file)}},
            'settings':{'evmVersion':evm,'optimizer':{'enabled':True,'runs':200},
                        'outputSelection':{'*':{'*':['abi','evm.bytecode','evm.deployedBytecode','metadata']}}}}

def enc_addr(a): return a.lower().replace('0x','').rjust(64,'0')
def enc_uint(n): return format(n,'064x')
def enc_strings(ss):
    heads=[]; tails=b''; off=32*len(ss)
    for s in ss:
        b=s.encode(); heads.append(enc_uint(off)); tail=enc_uint(len(b))+b.hex().ljust(((len(b)+31)//32)*64,'0')
        tails+=bytes.fromhex(tail); off+=len(tail)//2
    return ''.join(heads)+tails.hex()

def http(method,url,data=None,ctype='application/json'):
    req=urllib.request.Request(url,method=method,
        data=json.dumps(data).encode() if isinstance(data,(dict,list)) else data,
        headers={'User-Agent':'neus-verify/1.0','Content-Type':ctype})
    try:
        with urllib.request.urlopen(req,timeout=60) as r:
            return r.status, r.read().decode('utf8','replace')
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf8','replace')
    except Exception as e:
        return 0, str(e)

def sourcify(chain_id, addr, file, contract, creation_tx=None):
    body={'stdJsonInput':std_input(file),'compilerVersion':COMPILER,
          'contractIdentifier':f'{file}:{contract}'}
    if creation_tx: body['creationTransactionHash']=creation_tx
    st,txt=http('POST',f'https://sourcify.dev/server/v2/verify/{chain_id}/{addr}',body)
    try: j=json.loads(txt)
    except: return f'sourcify HTTP {st}: {txt[:200]}'
    if j.get('isVerified') or j.get('match') or j.get('runtimeMatch'):
        return f"sourcify verified {j.get('match') or j.get('runtimeMatch') or ''}".strip()
    vid=j.get('verificationId')
    if not vid: return f'sourcify HTTP {st}: {txt[:300]}'
    for _ in range(20):
        time.sleep(3)
        st2,txt2=http('GET',f'https://sourcify.dev/server/v2/verify/{vid}')
        try: j2=json.loads(txt2)
        except: continue
        contract=j2.get('contract') or {}
        if contract.get('match') or j2.get('isVerified') or j2.get('match'):
            ext=','.join((j2.get('externalVerifications') or {}).keys())
            return f"sourcify verified {contract.get('match') or j2.get('match') or ''} external:{ext}".strip()
        if j2.get('isJobCompleted'):
            return f"sourcify not verified: {txt2[:300]}"
    return f'sourcify pending verificationId={vid}'

def blockscout(explorer, addr, file, contract, ctor_args=''):
    # legacy Etherscan-style API supported by Blockscout, no key
    import urllib.parse
    data=urllib.parse.urlencode({
        'module':'contract','action':'verifysourcecode','codeformat':'solidity-standard-json-input',
        'contractaddress':addr,'contractname':f'{file}:{contract}',
        'compilerversion':'v'+COMPILER,'optimizationUsed':'1','runs':'200',
        'constructorArguements':ctor_args,
        'sourceCode':json.dumps(std_input(file))}).encode()
    st,txt=http('POST',explorer+'/api',data,'application/x-www-form-urlencoded')
    return f'blockscout HTTP {st}: {txt[:300]}'

def jobs():
    vaults=json.load(open(os.path.join(BASE,'bridge/deployments/all.json')))
    for chain in ORDER:
        d=json.load(open(os.path.join(BASE,f'deployments/{chain}.json')))
        c=d['contracts']; txs=d.get('txs',{})
        evm='paris' if chain=='elyon' else 'cancun'
        items=[
            ('NEUS','Neus.sol',c['NEUS'],'',txs.get('deploy_NEUS')),
            ('NEUSNFT','Neus.sol',c['NEUSNFT'],'',txs.get('deploy_NEUSNFT')),
            ('NeusFactory','Neus.sol',c['NeusFactory'],'',txs.get('deploy_NeusFactory')),
            ('NeusPair','Neus.sol',c['NeusPair'],'',txs.get('createPair')),
            ('NeusStaking','Neus.sol',c['NeusStaking'],
             enc_addr(c['NeusPair'])+enc_addr(c['NEUS'])+enc_uint(10**16),txs.get('deploy_NeusStaking')),
        ]
        if chain=='tempo':
            items.append(('NeusTempoRouter','NeusTempoRouter.sol',c['NeusRouter'],
                enc_addr(c['NeusFactory'])+enc_addr(d['quoteToken'])+enc_addr(c['NEUS']),
                txs.get('deploy_NeusTempoRouter')))
            items.append(('NeusBridgeVaultTempo','NeusBridgeVaultTempo.sol',vaults[chain]['vault'],
                enc_addr(d['quoteToken']),vaults[chain].get('deployTx')))
        else:
            items.append(('WrappedNative','Neus.sol',c['WrappedNative'],
                enc_strings(WRAPPED[chain]),txs.get('deploy_WrappedNative')))
            items.append(('NeusRouter','Neus.sol',c['NeusRouter'],
                enc_addr(c['NeusFactory'])+enc_addr(c['WrappedNative'])+enc_addr(c['NEUS']),
                txs.get('deploy_NeusRouter')))
            items.append(('NeusBridgeVault','NeusBridgeVault.sol',vaults[chain]['vault'],'',
                vaults[chain].get('deployTx')))
        for contract,file,addr,args,ctx in items:
            yield chain,d['chainId'],contract,file,addr,args,ctx,evm

if __name__=='__main__':
    only=sys.argv[1] if len(sys.argv)>1 else None
    results={}
    out_path=os.path.join(BASE,'frontend/verification.json')
    if os.path.exists(out_path):
        try: results=json.load(open(out_path))
        except: results={}
    for chain,chain_id,contract,file,addr,args,ctx,evm in jobs():
        if only and only not in (chain,contract,f'{chain}:{contract}'): continue
        key=f'{chain}:{contract}'
        if 'verified' in str(results.get(key,'')) and not only:
            print(key,'already',results[key]); continue
        if chain_id in SOURCIFY_CHAINS:
            # sourcify std input must match evm version used at deploy (cancun for these)
            res=sourcify(chain_id,addr,file,contract,ctx)
        elif chain in BLOCKSCOUT:
            res=blockscout(BLOCKSCOUT[chain],addr,file,contract,args)
        else:
            res=f'no keyless verifier known (chain {chain_id} not on Sourcify, explorer has no Blockscout API)'
        print(key,addr,res,flush=True)
        results[key]=res
        json.dump(results,open(out_path,'w'),indent=1)
    print(json.dumps(results,indent=1))
