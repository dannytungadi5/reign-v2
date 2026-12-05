// node mcp/serve-local.mjs [port]   local test only
import http from 'http'; import server from './server.mjs';
http.createServer(async (rq, rs) => { const chunks = []; for await (const c of rq) chunks.push(c); const r = await server.fetch(new Request('http://x' + rq.url, { method: rq.method, headers: rq.headers, body: rq.method === 'POST' ? Buffer.concat(chunks) : undefined })); rs.writeHead(r.status, Object.fromEntries(r.headers)); rs.end(Buffer.from(await r.arrayBuffer())); }).listen(Number(process.argv[2] || 8787), () => console.log('listening'));
