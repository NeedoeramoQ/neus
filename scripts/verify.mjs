import {providerFor, artifacts, deployment, BURNER} from './common.mjs';
import {Contract, formatEther} from 'ethers';
const arts=artifacts();
for(const c of ['sepolia','litvm','dogeos','celoSepolia','robinhood','elyon','hoodi']){
 const d=deployment(c), p=providerFor(c);
 const neus=new Contract(d.contracts.NEUS,arts.NEUS.abi,p);
 const nft=new Contract(d.contracts.NEUSNFT,arts.NEUSNFT.abi,p);
 const pair=new Contract(d.contracts.NeusPair,arts.NeusPair.abi,p);
 let sbt='?'; try{ await neus.transfer.staticCall('0x000000000000000000000000000000000000dEaD',1n,{from:BURNER}); sbt='TRANSFER ALLOWED (BAD)'; }catch(e){ sbt='soulbound revert: '+(e.reason||e.shortMessage||'revert'); }
 const [r0,r1]=await pair.getReserves();
 console.log(c,'bal',formatEther(await p.getBalance(BURNER)),d.native,'NEUS',formatEther(await neus.balanceOf(BURNER)),'NFT', (await nft.balanceOf(BURNER)).toString(), await nft.name(),'reserves',formatEther(r0),formatEther(r1),sbt);
}
