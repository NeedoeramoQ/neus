import fs from 'fs';
import solc from 'solc';
const src = fs.readFileSync(new URL('../contracts/Neus.sol', import.meta.url), 'utf8');
const input = {
  language: 'Solidity',
  sources: { 'Neus.sol': { content: src } },
  settings: { evmVersion: process.env.EVM_VERSION || 'cancun', optimizer: { enabled: true, runs: 200 }, outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
};
const out = JSON.parse(solc.compile(JSON.stringify(input)));
if (out.errors) for (const e of out.errors) console.log(e.severity, e.formattedMessage);
const arts = {};
for (const [name, c] of Object.entries(out.contracts['Neus.sol'])) {
  arts[name] = { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
  console.log(name, 'bytecode bytes', c.evm.bytecode.object.length / 2);
}
fs.writeFileSync(new URL(process.env.OUT || '../artifacts.json', import.meta.url), JSON.stringify(arts, null, 1));
console.log('artifacts.json written');
