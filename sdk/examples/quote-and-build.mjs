import { quoteSwap, buildSwapTx, buildBridgeTx, getVaultBalance } from "../src/index.js";
// Quote only — nothing is signed or sent.
console.log(await quoteSwap("sepolia", "buy", "0.001"));
const unsigned = await buildSwapTx("sepolia", "buy", "0.001", { slippageBps: 100 });
console.log("Unsigned swap tx (sign with your own wallet):", unsigned);
console.log("Hoodi vault (max bridge payout):", await getVaultBalance("hoodi"));
console.log("Unsigned bridge tx:", buildBridgeTx("sepolia", "hoodi", "0.001", "0x0000000000000000000000000000000000000000"));
