// Register <label>.eth on ENSv2 Sepolia (commit, wait, register). Fee is paid in the permissionless MockUSDC (no real cost).
// KEYS=... node ens/register.mjs <label>
import { createPublicClient, createWalletClient, http, parseAbi, keccak256, toHex, zeroAddress, zeroHash } from 'viem';
import { privateKeyToAccount } from 'viem/accounts'; import { sepolia } from 'viem/chains'; import fs from 'fs';
const keys = JSON.parse(fs.readFileSync(process.env.KEYS, 'utf8')).keys; const label = process.argv[2] || 'reign-regent';
// Current Sepolia ENSv2 deployment (root registry 0xb458..., read through the canonical UniversalResolver proxy 0xeEeE...). An earlier registration was made in the superseded deployment (registrar 0xa4449a0d...), see ens-public-old-deployment.json.
const R = '0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3', USDC = '0x240b0316df57887dbbe58b586508b19e633a14aa', PUBRES = zeroAddress;
const transport = http('https://ethereum-sepolia-rpc.publicnode.com'); const pub = createPublicClient({ chain: sepolia, transport });
const acct = privateKeyToAccount(keys.ensOwner.privateKey); const w = createWalletClient({ account: acct, chain: sepolia, transport });
const reg = parseAbi(['function isAvailable(string) view returns (bool)', 'function getRegisterPrice(string,uint64,address) view returns (uint256,uint256)', 'function makeCommitment(string,address,bytes32,address,address,uint64,bytes32) view returns (bytes32)', 'function commit(bytes32)', 'function register(string,address,bytes32,address,address,uint64,address,bytes32) returns (uint256)']);
const usdc = parseAbi(['function mint(address,uint256)', 'function approve(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)']);
const send = async (name, req) => { const h = await w.writeContract(req); const rc = await pub.waitForTransactionReceipt({ hash: h }); console.log(name, h, rc.status); if (rc.status !== 'success') throw new Error(name + ' failed'); return h; };
if (!(await pub.readContract({ address: R, abi: reg, functionName: 'isAvailable', args: [label] }))) throw new Error(label + ' not available');
const DUR = 31556952n; const [base, prem] = await pub.readContract({ address: R, abi: reg, functionName: 'getRegisterPrice', args: [label, DUR, USDC] }); const price = base + prem; console.log('price (USDC units)', price);
const SF = '/tmp/ens-secret-' + label + '.txt'; const stage = process.argv[3] || 'commit';
const secret = stage === 'register' ? fs.readFileSync(SF, 'utf8').trim() : keccak256(toHex(label + Date.now()));
if (stage === 'commit') fs.writeFileSync(SF, secret);
const c = await pub.readContract({ address: R, abi: reg, functionName: 'makeCommitment', args: [label, acct.address, secret, zeroAddress, PUBRES, DUR, zeroHash] });
if (stage === 'commit') {
await send('mint', { address: USDC, abi: usdc, functionName: 'mint', args: [acct.address, price * 2n] });
await send('approve', { address: USDC, abi: usdc, functionName: 'approve', args: [R, price * 2n] });
await send('commit', { address: R, abi: reg, functionName: 'commit', args: [c] });
}
if (stage === 'register') await send('register', { address: R, abi: reg, functionName: 'register', args: [label, acct.address, secret, zeroAddress, PUBRES, DUR, USDC, zeroHash] });
if (stage === 'register') console.log('registered', label + '.eth');
