import { Lobby } from './lobby';
import type { TurnSecrets } from './turn';

export { Lobby };

export interface Env extends TurnSecrets {
  LOBBY: DurableObjectNamespace<Lobby>;
}

// 全員が同じ DO につながる（固定ルームの中継。TECH 5.1）
const LOBBY_OBJECT_NAME = 'lobby';

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/ws') return new Response('Not Found', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }
    const stub = env.LOBBY.get(env.LOBBY.idFromName(LOBBY_OBJECT_NAME));
    return stub.fetch(request);
  },
} satisfies ExportedHandler<Env>;
