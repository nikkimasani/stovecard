import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, renderCardPage } from '../lib/core.js';

const VERCEL = 'https://stovecard.vercel.app';
const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; };
const post = (id, origin) => new Request('https://x.dev/api/card', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.1.1.1', ...(origin ? { origin } : {}) }, body: JSON.stringify({ url: `https://youtu.be/${id}` }) });

test('a copy without storage makes no paid cards', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('should not be called'); });
  const res = await handle(post('aaaaaaaaaaa'), { ANTHROPIC_API_KEY: 'test' });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'no_storage');
});

test('the stored copy keeps cards and counts the daily limit', async () => {
  const env = { CARDS: kv(), MOCK_LLM: '1', DAILY_LIMIT: '1' };
  const first = await handle(post('aaaaaaaaaaa', VERCEL), env);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get('access-control-allow-origin'), VERCEL);
  assert.equal((await handle(post('bbbbbbbbbbb', VERCEL), env)).status, 429);
  const recent = await (await handle(new Request('https://x.dev/api/recent'), env)).json();
  assert.equal(recent.cards.length, 1);
});

test('only the other Stovecard address may call it from a browser', async () => {
  const ask = (origin) => handle(new Request('https://x.dev/api/card', { method: 'OPTIONS', headers: { origin } }), { CARDS: kv() });
  assert.equal((await ask(VERCEL)).status, 204);
  assert.equal((await ask('https://example.com')).headers.get('access-control-allow-origin'), null);
});

test('shared links on the copy without storage still show the card', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ card: { title: 'Soup <1>', channel: 'C', thumb: 'https://i/x.jpg', ingredients: [1], steps: [1, 2] } }));
  const res = await renderCardPage(new Request(`${VERCEL}/v/aaaaaaaaaaa`), {}, '<title>x</title>');
  assert.match(await res.text(), /Soup &lt;1&gt; · Stovecard/);
});
