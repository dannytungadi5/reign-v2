// reasoningHash = keccak256 of a canonical reasoning record that is also published on HCS (topic E proposal: why, model, riskA, dataA).
import { ethers } from 'ethers';
export const traceRecord = ({ why, model, riskA, dataA }) => JSON.stringify({ why: String(why), model: String(model), riskA: Number(riskA), dataA: String(dataA) });
export const traceHash = (o) => ethers.keccak256(ethers.toUtf8Bytes(traceRecord(o)));
