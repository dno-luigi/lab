// /api/decisions/models — the catalogue is public (OpenRouter's decisions list);
// Pages caches it briefly instead of asking the Worker on every load.
const DEFAULT_ORIGIN = 'https://ambient.ai-n.workers.dev';

function originOf(env) {
  return String((env && env.AMBIENT_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

export async function onRequestGet({ env }) {
  let upstream;
  try {
    upstream = await fetch(originOf(env) + '/api/decisions/models');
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
