import { renderCardPage } from '../lib/core.js';

export const config = { runtime: 'edge' };

// Serves the app shell for /v/{id} with that card's title and picture in the share tags.
export default async function handler(request) {
  const url = new URL(request.url);
  const shell = await fetch(new URL('/', url));
  return renderCardPage(request, process.env, await shell.text());
}
