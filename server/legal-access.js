const cookieName = '__Host-pdfrivo_legal';
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const requestPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const workspacePath = '/legal-tools/msme/workspace/';
export const msmePath = '/legal-tools/msme/';

const cacheHeaders = { 'Cache-Control': 'private, no-store' };

export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...cacheHeaders, ...headers } });
}

export async function keyHash(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function sessionCookie(key, seconds) {
  return `${cookieName}=${key}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
}

export const timestamp = () => Math.floor(Date.now() / 1000);

export async function accountForKey(db, key) {
  if (typeof key !== 'string' || !tokenPattern.test(key)) return null;
  return db.prepare(`SELECT id, active_until FROM legal_accounts
    WHERE key_hash = ? AND revoked = 0 AND active_until > ?`)
    .bind(await keyHash(key), timestamp()).first();
}

export function signedIn(request, db) {
  const key = request.headers.get('Cookie')?.split(';').map(value => value.trim())
    .find(value => value.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return accountForKey(db, key);
}

export function accountStatus(db, account) {
  return db.prepare(`SELECT balance, active_until FROM legal_balances
    WHERE account_id = ? AND revoked = 0 AND active_until > ?`).bind(account.id, timestamp()).first();
}

export async function spendEntries(db, account, requestId, entries) {
  if (typeof requestId !== 'string' || !requestPattern.test(requestId) || !Number.isSafeInteger(entries) || entries < 1) {
    return json({ error: 'Enter a valid invoice count and calculation reference.' }, 400);
  }
  const now = timestamp();
  const [, usage, status] = await db.batch([
    db.prepare(`INSERT INTO legal_usage (account_id, request_id, tool, entries)
      SELECT account_id, ?, 'msme', ? FROM legal_balances
      WHERE account_id = ? AND revoked = 0 AND active_until > ? AND balance >= ?
      ON CONFLICT (account_id, request_id) DO NOTHING`).bind(requestId, entries, account.id, now, entries),
    db.prepare(`SELECT entries FROM legal_usage WHERE account_id = ? AND request_id = ? AND tool = 'msme'`)
      .bind(account.id, requestId),
    db.prepare(`SELECT balance FROM legal_balances WHERE account_id = ? AND revoked = 0 AND active_until > ?`)
      .bind(account.id, now),
  ]);
  const balance = status.results[0]?.balance;
  if (balance === undefined) return json({ error: 'Your premium access has expired.' }, 401);
  if (!usage.results[0]) return json({ error: 'You do not have enough entries for this calculation.', balance }, 402);
  if (usage.results[0].entries !== entries) return json({ error: 'This calculation reference has already been used.' }, 409);
  return json({ entries, balance });
}

export function privateResponse(response) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
  headers.set('X-Robots-Tag', 'noindex');
  headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  return new Response(response.body, { status: response.status, headers });
}
