// CustomerRadar: a tiny App that shows a user's orders per customer, read from eastwind through @altea/altea-auth-app-grants.
// Adapted from Agile360's Projektradar sample. No dependencies, Node 20 or later.
//
// An OAuth 2 public client of eastwind (like a CLI or an MCP client): authorization code flow with PKCE, no secret.
// The user signs in and consents in eastwind; CustomerRadar never sees which login method or password was used. On the
// consent page the user may limit the App to a role (Customer App) and a customer: then only that customer's orders show.
//
// The same sample works against Southwind (the Signum original): EASTWIND_URL=http://localhost/Southwind.Server.

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT ?? 9999);
const SELF = `http://localhost:${PORT}`;
const EASTWIND = (process.env.EASTWIND_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const CLIENT_ID = process.env.CLIENT_ID ?? 'customer-radar';
const REDIRECT_URI = `${SELF}/callback`;

const b64url = buf => Buffer.from(buf).toString('base64url');

// One browser session per cookie; demo only, kept in memory.
const sessions = new Map();
function session(req, res) {
  const sid = /sid=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
  if (sid && sessions.has(sid)) return sessions.get(sid);
  const id = crypto.randomUUID();
  const s = { id };
  sessions.set(id, s);
  res.setHeader('Set-Cookie', `sid=${id}; HttpOnly; SameSite=Lax; Path=/`);
  return s;
}

class EastwindError extends Error {
  constructor(status, text) { super(`${status} ${text.slice(0, 300)}`); this.status = status; }
}

/** The token endpoint: the code (with the PKCE verifier) or the refresh token for a delegated token and a new refresh token. */
async function token(params) {
  const response = await fetch(`${EASTWIND}/api/connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
  });
  const body = await response.json();
  if (!response.ok) throw new EastwindError(response.status, `${body.error}: ${body.error_description ?? ''}`);
  return body;
}

/** Calls eastwind with the delegated token, keeping the refreshed one (New_Token); once the session expired, uses the refresh token. */
async function eastwind(s, path, body, retry = true) {
  const response = await fetch(EASTWIND + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${s.accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const newToken = response.headers.get('New_Token');
  if (newToken) s.accessToken = newToken;
  const text = await response.text();
  if ((response.status == 401 || response.status == 403) && retry && s.refreshToken && /expired/i.test(text)) {
    const t = await token({ grant_type: 'refresh_token', refresh_token: s.refreshToken });
    s.accessToken = t.access_token; s.refreshToken = t.refresh_token ?? s.refreshToken;
    return eastwind(s, path, body, false);
  }
  if (!response.ok) throw new EastwindError(response.status, text);
  return text ? JSON.parse(text) : null;
}

// A Lite on the wire: altea sends `toStr`, Signum a `model` (string or object with toStr).
const liteText = v => v == null ? null : typeof v === 'string' ? v :
  v.toStr ?? (typeof v.model === 'string' ? v.model : v.model?.toStr) ?? `${v.EntityType ?? ''} ${v.id ?? ''}`;

async function orders(s) {
  // altea's tokens are the camelCase members; Southwind's are PascalCase.
  const pascal = process.env.PASCAL_TOKENS === '1';
  const t = name => pascal ? name[0].toUpperCase() + name.slice(1) : name;
  const columns = ['customer', 'orderDate', 'state'].map(t);
  const table = await eastwind(s, '/api/query/executeQuery/Order', {
    queryKey: 'Order',
    groupResults: false,
    filters: [],
    orders: [{ token: t('orderDate'), orderType: 'Descending' }],
    columns: columns.map(token => ({ token })),
    pagination: { mode: 'Firsts', elementsPerPage: 200 },
    systemTime: null,
  });
  // Each distinct Lite is sent once per column, and referred to by index
  const value = (column, v) => {
    const unique = table.uniqueValues?.[column];
    return unique && v != null ? unique[v] : v;
  };
  return table.rows.map(r => ({
    customer: liteText(value(columns[0], r.columns[0])) ?? '(not visible)',
    orderDate: r.columns[1],
    state: r.columns[2],
  }));
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function page(content, connected) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CustomerRadar</title><style>
:root{--bg:#f5f6f8;--card:#fff;--ink:#1d2433;--muted:#667085;--line:#e4e7ec;--accent:#0c8599;--no:#c92a2a}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--card);border-bottom:1px solid var(--line);padding:14px 28px;display:flex;align-items:center;gap:12px}
.logo{width:30px;height:30px;border-radius:8px;background:var(--accent);color:#fff;display:grid;place-items:center;font-weight:700}
header h1{font-size:18px;margin:0}header .status{margin-left:auto;font-size:13px;color:var(--muted)}
main{max-width:1060px;margin:0 auto;padding:28px}
.hero,.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:22px;margin-bottom:18px}
.hero p{color:var(--muted)}.btn{display:inline-block;background:var(--accent);color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px}
.row{display:flex;gap:10px;padding:6px 0;border-top:1px solid var(--line);font-size:14px}.row .s{margin-left:auto;color:var(--muted)}
.error{background:#fff5f5;border:1px solid #ffc9c9;color:var(--no);border-radius:12px;padding:16px;margin-bottom:16px}
</style></head><body>
<header><div class="logo">C</div><h1>CustomerRadar</h1><div class="status">${connected ? 'Connected to eastwind' : 'Not connected'}</div></header>
<main>${content}</main></body></html>`;
}

function disconnected(error) {
  return page(`${error ? `<div class="error">${esc(error)}</div>` : ''}
<section class="hero"><h2>What are my customers ordering?</h2>
<p>CustomerRadar shows the orders per customer. The data stays in <b>eastwind</b>; CustomerRadar reads it with your consent, never with more rights than yours, and only for the customer you granted.</p>
<a class="btn" id="connect" href="/connect">Connect to eastwind</a></section>`, false);
}

function connected(rows) {
  const byCustomer = Map.groupBy(rows, r => r.customer);
  const cards = [...byCustomer.entries()].map(([customer, os]) => `<div class="card"><h3>${esc(customer)}</h3><div>${os.length} orders</div>
${os.slice(0, 6).map(o => `<div class="row"><span>${esc(o.orderDate)}</span><span class="s">${esc(o.state)}</span></div>`).join('')}</div>`).join('');
  return page(`<section class="hero"><h2>Orders per customer</h2><p>Live from eastwind.
<a id="change-access" href="/connect?change=1">Change access</a> · <a id="disconnect" href="/disconnect">Disconnect</a></p></section>
<div class="grid">${cards || '<p>No orders.</p>'}</div>`, true);
}

const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, SELF);
  const send = (html, status = 200) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); };
  const redirect = to => { res.writeHead(302, { Location: to }); res.end(); };
  const s = session(req, res);

  try {
    // 1. Send the browser to eastwind's authorization endpoint. "Change access" asks for the existing Grant (prompt=consent).
    if (url.pathname === '/connect') {
      s.verifier = b64url(crypto.randomBytes(32));
      s.state = b64url(crypto.randomBytes(16));
      const challenge = b64url(crypto.createHash('sha256').update(s.verifier).digest());
      const q = new URLSearchParams({
        client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT_URI, scope: 'offline_access',
        state: s.state, code_challenge: challenge, code_challenge_method: 'S256',
        ...(url.searchParams.has('change') ? { prompt: 'consent' } : {}),
      });
      return redirect(`${EASTWIND}/api/connect/authorize?${q}`);
    }

    // 2. eastwind sends the browser back with a one-time code; exchange it (with the PKCE verifier) for the tokens
    if (url.pathname === '/callback') {
      const q = url.searchParams;
      if (!s.state || q.get('state') !== s.state) return send(disconnected('The answer does not match our request (state).'), 400);
      if (q.get('error')) return send(disconnected(`eastwind: ${q.get('error')} ${q.get('error_description') ?? ''}`));

      const t = await token({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: REDIRECT_URI, code_verifier: s.verifier });
      s.accessToken = t.access_token;
      s.refreshToken = t.refresh_token;
      delete s.state; delete s.verifier;
      return redirect('/');
    }

    // Revokes the refresh token (RFC 7009), which revokes the Grant: the next Connect asks for consent again
    if (url.pathname === '/disconnect') {
      if (s.refreshToken) {
        const response = await fetch(`${EASTWIND}/api/connect/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: CLIENT_ID, token: s.refreshToken, token_type_hint: 'refresh_token' }),
        });
        if (!response.ok) console.error(`Revocation failed: ${response.status} ${await response.text()}`);
      }
      delete s.accessToken; delete s.refreshToken;
      return redirect('/');
    }

    if (url.pathname === '/') {
      if (!s.accessToken) return send(disconnected());
      try { return send(connected(await orders(s))); }
      catch (e) { delete s.accessToken; delete s.refreshToken; return send(disconnected(`eastwind refused the access (${e.message}). Connect again.`)); }
    }

    // JSON for tests and scripts
    if (url.pathname === '/api/orders') {
      if (!s.accessToken) return json(res, 401, { error: 'not connected' });
      try { return json(res, 200, await orders(s)); }
      catch (e) { return json(res, e.status ?? 500, { error: e.message }); }
    }

    send('Not found', 404);
  } catch (e) {
    console.error(e);
    send(disconnected(`Error: ${e.message}`), 500);
  }
}).listen(PORT, () => console.log(`CustomerRadar on ${SELF}, eastwind at ${EASTWIND}`));
