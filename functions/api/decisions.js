// /api/decisions — the bench spends a call through the Worker that holds the
// proxy binding, never here.
//
// Preferred path: a Pages service binding named PULSE (also accepted: AMBIENT or
// AMBIENT_WORKER) pointing at the `ambient` Worker. That keeps /lab and this page on the same
// code, the same price ceiling and the same state clamps, with no public URL in
// between. Without a binding the request goes to the Worker's public origin,
// which applies exactly the same guards.
const DEFAULT_ORIGIN = 'https://ambient.ai-n.workers.dev';

function originOf(env) {
  return String((env && env.AMBIENT_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

async function call(env, path, init) {
  const bound = env && (env.PULSE || env.AMBIENT || env.AMBIENT_WORKER);
  if (bound && typeof bound.fetch === 'function') {
    // A service binding ignores the hostname and routes on the pathname.
    return { via: 'binding', response: await bound.fetch(new Request('https://ambient' + path, init)) };
  }
  return { via: 'origin', response: await fetch(originOf(env) + path, init) };
}

// x-lab-via says which route answered: `binding` once the Pages project has the
// service binding, `origin` while it is still calling the public Worker.
function reply(text, status, via) {
  return new Response(text, {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'x-lab-via': via || 'unknown'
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
  // The operator key is the caller's, not this project's: it is forwarded so the
  // Worker can check it. Keeping a copy here would hand ambient to anyone who
  // loads the page, which is the thing this split exists to prevent.
  const headers = { 'content-type': 'application/json' };
  const operatorKey = request.headers.get('x-operator-key');
  if (operatorKey) headers['x-operator-key'] = operatorKey;
  let upstream;
  let via = 'unknown';
  try {
    const out = await call(env, '/api/decisions', {
      method: 'POST',
      headers,
      body
    });
    upstream = out.response;
    via = out.via;
  } catch (err) {
    return reply(JSON.stringify({ error: { code: 'upstream_unreachable', message: String(err && err.message || err) } }), 502);
  }
  return reply(await upstream.text(), upstream.status, via);
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type,x-operator-key',
      'access-control-allow-methods': 'POST,OPTIONS'
    }
  });
}
