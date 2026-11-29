// /api/decisions/models — the catalogue is public (OpenRouter's decisions list);
// Pages caches it briefly instead of asking the Worker on every load.
const DEFAULT_ORIGIN = 'https://ambient.ai-n.workers.dev';

function originOf(env) {
  return String((env && env.AMBIENT_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

async function call(env, path, init) {
  const bound = env && (env.AMBIENT || env.AMBIENT_WORKER);
  if (bound && typeof bound.fetch === 'function') {
    return bound.fetch(new Request('https://ambient' + path, init));
  }
  return fetch(originOf(env) + path, init);
}

export async function onRequestGet({ env }) {
  let upstream;
  try {
    upstream = await call(env, '/api/decisions/models', { method: 'GET' });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: { code: 'upstream_unreachable', message: String(err && err.message || err) } }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
    });
  }
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'access-control-allow-origin': '*'
    }
  });
}
