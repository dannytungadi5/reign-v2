import { createPublicClient, http, encodeFunctionData, parseAbi, toHex, keccak256, stringToBytes } from 'viem';
import { packetToBytes } from 'viem/ens';
import { sepolia } from 'viem/chains';
import fs from 'fs';
const c=createPublicClient({chain:sepolia,transport:http('https://ethereum-sepolia-rpc.publicnode.com')});
const R='0x55d835FD2b0FFB55f7A50Aa686eDD68E26Bc2a8b';
const owner=JSON.parse(fs.readFileSync(new URL('./ens-public.json',import.meta.url))).owner;
const ks=JSON.parse(fs.readFileSync(process.env.KEYS)).keys;
// find evm address of executor/agent (public addresses only)
const addrs={};for(const [k,v] of Object.entries(ks)){const a=(v&&(v.evmAddress||v.address));if(a&&String(a).startsWith('0x')&&String(a).length==42)addrs[k]=a;}
console.log('owner(ens-public.json)',owner,'accounts-known',Object.keys(addrs).join(','));
const abi=parseAbi(['function hasRootRoles(uint256,address) view returns (bool)','function hasRoles(uint256,uint256,address) view returns (bool)','function grantSetterRoles(bytes,address) returns (bool)','function setText(bytes,string,string)','function roleCount(uint256) view returns (uint256)']);
const ROLE_SET_TEXT=1n<<4n;
for(const [n,a] of Object.entries({owner,...addrs})){try{const r=await c.readContract({address:R,abi,functionName:'hasRootRoles',args:[ROLE_SET_TEXT,a]});console.log(n,a.slice(0,10),'rootSetText',r)}catch(e){console.log(n,'hasRootRoles err',e.shortMessage||e.message.slice(0,120))}}
const setter=encodeFunctionData({abi,functionName:'setText',args:['0x','reign.status','']});
const agent=Object.values(addrs)[0];
try{const sim=await c.simulateContract({address:R,abi,functionName:'grantSetterRoles',args:[setter,agent],account:owner});console.log('simulate grantSetterRoles from owner OK (no tx sent), result',sim.result)}catch(e){console.log('simulate grantSetterRoles err',(e.shortMessage||e.message).slice(0,200))}
// can agent write now? simulate setText from agent
const dns=toHex(packetToBytes('reign-regent.eth'));
try{await c.simulateContract({address:R,abi,functionName:'setText',args:[dns,'reign.status','x'],account:agent});console.log('agent setText simulate: allowed')}catch(e){console.log('agent setText simulate (before grant):',(e.shortMessage||e.message).slice(0,160))}
