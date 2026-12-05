// Extra live context for the executor LLM (5 Dec 2026). It only adds facts to the prompt: the risk score,
// the guard limits and the analyst thresholds are unchanged. It does not change what the analyst will accept.
// Short-term data: Coinbase Exchange hourly candles (public), the same provider the analyst uses for its market read.
import { riskB } from './analyst.mjs';
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
export async function execContext(p, { coin = 'hedera-hashgraph', sizes = [5_000_000n, 10_000_000n, 20_000_000n, 50_000_000n] } = {}) {
  const out = { lines: [], fields: {} };
  try {
    const r = await fetch('https://api.exchange.coinbase.com/products/HBAR-USD/candles?granularity=3600', { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('coinbase candles ' + r.status);
    const px = (await r.json()).sort((x, y) => x[0] - y[0]).slice(-49).map((x) => x[4]);
    if (px.length < 30) throw new Error('too few points');
    const last = px[px.length - 1], ago24 = px[Math.max(0, px.length - 25)];
    const rets = px.slice(1).map((x, i) => Math.log(x / px[i])); const recent = rets.slice(-24), prior = rets.slice(0, -24);
    const f = { change24h: +(last / ago24 - 1).toFixed(4), vol24h: +sd(recent).toFixed(5), volPrior: prior.length > 5 ? +sd(prior).toFixed(5) : null };
    out.fields.market = f;
    out.lines.push(`Last 24h: HBAR price change ${(f.change24h * 100).toFixed(2)}%, hourly volatility ${f.vol24h}${f.volPrior ? ` (the 24h before: ${f.volPrior})` : ''}.`);
  } catch (e) { out.lines.push('Short-term market data unavailable (' + String(e.message).slice(0, 40) + '); decide with the other numbers only.'); }
  try {
    const curve = []; for (const s of sizes) { const b = await riskB(p, s); curve.push({ whbar: Number(s) / 1e8, impact: b.impact, score: b.score }); }
    out.fields.poolCurve = curve;
    out.lines.push('Pool price impact by size (SaucerSwap quoter, live): ' + curve.map((c) => `${c.whbar} WHBAR -> ${(c.impact * 100).toFixed(3)}% (pool score ${c.score})`).join('; ') + '.');
  } catch (e) { out.lines.push('Pool impact curve unavailable (' + String(e.message).slice(0, 40) + ').'); }
  out.lines.push('A second key checks every proposal with its own pool quote and its own market volatility read, and the guard refuses the swap if the two risk scores differ by more than 15. A smaller size lowers pool impact; it does not change the market read.');
  out.text = out.lines.join(' ');
  return out;
}
