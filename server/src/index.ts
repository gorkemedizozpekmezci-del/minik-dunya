import { isAllowed, isPrivate } from './address.ts';
import type { Env } from './cloudflare.ts';

export { SharedWorld } from './room.ts';

/** Turns away whatever has nothing to do with the world, before it costs anything there. */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isVisit =
      url.pathname === '/world' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    const isOwner = url.pathname === '/owner' && request.method === 'POST';
    if (!isVisit && !isOwner) return new Response('There is nothing here.', { status: 404 });
    if (isVisit && !isAllowed(request.headers.get('Origin'), env.ALLOWED_ORIGINS)) {
      return new Response('Only the page itself can connect.', { status: 403 });
    }
    if (isOwner && !isPrivate(url)) return new Response('Use https.', { status: 403 });
    return await env.WORLD.get(env.WORLD.idFromName('world')).fetch(request);
  },
};
