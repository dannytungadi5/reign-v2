// Cloudflare Pages Function wrapper: serves the same handler at /mcp on a pages.dev project.
import server from '../../server.mjs';
export const onRequest = (ctx) => server.fetch(ctx.request);
