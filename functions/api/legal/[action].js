import { accountForKey, accountStatus, json, sessionCookie, signedIn, spendEntries, timestamp } from '../../../server/legal-access.js';
import { checkout } from '../../../server/legal-checkout.js';

const maxBodySize = 1024;
const methods = { status: 'GET', 'sign-in': 'POST', 'sign-out': 'POST', calculate: 'POST', 'checkout-start': 'POST', 'checkout-check': 'POST' };

export async function onRequest({ request, env, params }) {
  if (env.PDFRIVO_PRIVATE_LEGAL_PREVIEW !== '1') return json({ error: 'Not found.' }, 404);
  const { action } = params;
  if (!Object.hasOwn(methods, action)) {
    return json({ error: 'Legal Tools endpoint not found.' }, 404);
  }
  const method = methods[action];
  if (request.method !== method) return json({ error: 'Method not allowed.' }, 405, { Allow: method });
  if (method === 'POST' && request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'Request must come from PDFRivo.' }, 403);
  }
  if (action === 'sign-out') return json({}, 200, { 'Set-Cookie': sessionCookie('', 0) });
  if (!env.LEGAL_DB) return json({ error: 'Premium access is currently unavailable.' }, 503);

  try {
    let body;
    if (method === 'POST') {
      if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') {
        return json({ error: 'Expected a JSON request.' }, 415);
      }
      const reader = request.body?.getReader();
      const decoder = new TextDecoder();
      let bytes = 0, content = '';
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBodySize) {
          await reader.cancel();
          return json({ error: 'Request is too large.' }, 413);
        }
        content += decoder.decode(value, { stream: true });
      }
      try { body = JSON.parse(content + decoder.decode()); } catch {
        return json({ error: 'Invalid JSON request.' }, 400);
      }
    }
    const db = env.LEGAL_DB;
    if (action === 'sign-in') {
      const account = await accountForKey(db, body?.accessKey);
      if (!account) return json({ error: 'This access key is invalid or has expired.' }, 401);
      const duration = Math.min(7 * 86400, account.active_until - timestamp());
      return json({}, 200, { 'Set-Cookie': sessionCookie(body.accessKey, duration) });
    }

    const account = await signedIn(request, db);
    if (!account) return json({ error: 'Sign in with an active Premium access key.' }, 401);
    if (action === 'checkout-start' || action === 'checkout-check') {
      return await checkout(request, env, body, action === 'checkout-start');
    }
    if (action === 'calculate') {
      if (body?.accountId !== account.id) return json({ error: 'The signed-in account changed. Reopen the calculator.' }, 401);
      return await spendEntries(db, account, body.requestId, body.entries);
    }

    const status = await accountStatus(db, account);
    if (!status) return json({ error: 'Your premium access has expired.' }, 401);
    return json({ accountId: account.id, balance: status.balance, activeUntil: status.active_until });
  } catch {
    return json({ error: 'Premium access is currently unavailable. Please try again.' }, 503);
  }
}
