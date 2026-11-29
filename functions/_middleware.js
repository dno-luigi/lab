// Nothing here is public. The lab spends ambient's calls, so a visitor gets an
// unlock form and nothing else: no page, no bundle, no /api route. The key is
// checked here, server-side, and the browser is given a signed, HttpOnly session
// instead of the key. That is the separation: the page is the page, and it is
// shut unless the operator opened it.
const COOKIE = 'lab_session';
const MAX_AGE = 60 * 60 * 24 * 30;
const encoder = new TextEncoder();

function timingSafe(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left.length || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

async function hmac(key, data) {
  const imported = await crypto.subtle.importKey('raw', encoder.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', imported, encoder.encode(data));
  return [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function cookieValue(request, name) {
  const header = request.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const cut = part.indexOf('=');
    if (cut < 0) continue;
    if (part.slice(0, cut).trim() === name) return part.slice(cut + 1).trim();
  }
  return '';
}

async function sign(key, exp) {
  return exp + '.' + await hmac(key, 'lab:' + exp);
}

// A session is an expiry the server signed, so a forged cookie is just a number
// and a hash that does not match.
async function unlocked(request, key) {
  if (!key) return false;
  const value = cookieValue(request, COOKIE);
  if (!value) return false;
  const cut = value.lastIndexOf('.');
  if (cut < 1) return false;
  const exp = Number(value.slice(0, cut));
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
  return timingSafe(value, await sign(key, exp));
}

const SHELL = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>lab - locked</title><style>
:root{color-scheme:dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0e17;color:#c9d4e4;font:13px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace}
form{display:flex;flex-direction:column;gap:10px;width:min(340px,calc(100vw - 48px));padding:22px;border:1px solid #1d2739;border-radius:10px;background:#0f1522}
h1{margin:0;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#7f8ea6}
p{margin:0;color:#7f8ea6;font-size:11px}
input{background:#0a0e17;border:1px solid #1d2739;border-radius:6px;color:#e3ebf7;font:inherit;padding:8px 10px;outline:none}
input:focus{border-color:#3b7dd8}
button{background:#152036;border:1px solid #24344f;border-radius:6px;color:#c9d4e4;font:inherit;padding:8px 10px;cursor:pointer}
.note{color:#e0a06a;font-size:11px;min-height:1em}
</style></head><body><form method="POST" action="/unlock">
<h1>lab</h1>
<p>This bench spends ambient calls. It is the operator's alone.</p>
<input type="password" name="key" placeholder="operator key" autocomplete="current-password" autofocus required>
<button type="submit">unlock</button>
<div class="note"><!--note--></div>
</form></body></html>`;

function page(note, status) {
  return new Response(SHELL.replace('<!--note-->', note || ''), {
    status: status || 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
  });
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
  });
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const key = env && env.OPERATOR_KEY ? String(env.OPERATOR_KEY) : '';
  // No key on the project means no session can be signed or checked, so the lab
  // does not open at all rather than opening to everyone.
  if (!key) return page('This lab has no operator key set, so it will not open.', 503);

  if (url.pathname === '/unlock' && request.method === 'POST') {
    const form = await request.formData().catch(() => null);
    const given = form ? String(form.get('key') || '') : '';
    if (!timingSafe(given, key)) return page('That is not the operator key.', 401);
    const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
    return new Response(null, {
      status: 303,
      headers: {
        location: '/',
        'set-cookie': COOKIE + '=' + await sign(key, exp) + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + MAX_AGE
      }
    });
  }

  if (url.pathname === '/unlock' && url.searchParams.get('out') === '1') {
    return new Response(null, {
      status: 303,
      headers: { location: '/', 'set-cookie': COOKIE + '=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' }
    });
  }

  const open = await unlocked(request, key);
  if (url.pathname === '/api/session') return json({ ok: open, operator: open });
  if (open) return next();
  if (url.pathname.startsWith('/api/')) return json({ error: { code: 'lab_locked', message: 'Unlock the lab with the operator key first.' } }, 401);
  return page('', 200);
}
