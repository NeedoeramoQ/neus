import { CHAIN_KEYS, getReserves, getVaultBalance } from "../src/index.js";
for (const key of CHAIN_KEYS) {
  try {
    const r = await getReserves(key);
    const v = await getVaultBalance(key);
    console.log(`${key.padEnd(12)} NEUS ${r.neusReserveFormatted} | quote ${r.quoteReserveFormatted} ${r.quoteSymbol} | vault ${v.balanceFormatted} ${v.symbol}`);
  } catch (e) { console.log(`${key.padEnd(12)} RPC error: ${e.shortMessage ?? e.message}`); }
}
