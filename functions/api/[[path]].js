import { handle } from '../../lib/core.js';

// Cloudflare Pages Function. Bind a KV namespace named CARDS for card cache and daily limits.
export async function onRequest(context) {
  return handle(context.request, context.env);
}
