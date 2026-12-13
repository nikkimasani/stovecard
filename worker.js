import { handle, renderCardPage } from './lib/core.js';

// Cloudflare Worker entry: API routes go to the shared core, everything else is static assets.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handle(request, env);
    if (url.pathname.startsWith('/v/')) {
      const shell = await env.ASSETS.fetch(new Request(new URL('/', url), request));
      return renderCardPage(request, env, await shell.text());
    }
    return env.ASSETS.fetch(request);
  },
};
