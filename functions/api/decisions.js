// /api/decisions — the bench spends a call through the Worker that holds the
// proxy binding, never here. Pages only forwards the body it was given.
const DEFAULT_ORIGIN = 'https://ambient.ai-n.workers.dev';

function originOf(env) {
  return String((env && env.AMBIENT_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

function reply(text, status) {
  return new Response(text, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*'
    }
  });
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.text();
  } catch (err) {
    return reply(JSON.stringify({ error: { code: 'body_unreadable', message: String(err && err.message || err) } }), 400);
  }
  let upstream;
  try {
    upstream = await fetch(originOf(env) + '/api/decisions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body
    });
  } catch (err) {
    return reply(JSON.stringify({ error: { code: 'upstream_unreachable', message: String(err && err.message || err) } }), 502);
  }
  return reply(await upstream.text(), upstream.status);
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'POST,OPTIONS'
    }
  });
}
