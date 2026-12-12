import { handle } from '../lib/core.js';

export const config = { runtime: 'edge' };

export default function handler(request) {
  return handle(request, process.env);
}
