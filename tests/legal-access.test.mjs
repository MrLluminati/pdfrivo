import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest } from '../functions/api/legal/[action].js';
import { onRequest as workspace } from '../functions/legal-tools/[[path]].js';
import { keyHash } from '../server/legal-access.js';

function ledger() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_legal_access.sql', import.meta.url), 'utf8'));
  sqlite.exec(readFileSync(new URL('../migrations/0002_legal_checkout.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return { bind(...values) { return {
        first: async () => statement.get(...values),
        run: async () => statement.run(...values),
        execute: () => ({ results: sql.trimStart().startsWith('SELECT') ? statement.all(...values) : (statement.run(...values), []) }),
      }; } };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(statement => statement.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

test('the public build closes legal endpoints and the private preview requires an invitation', async () => {
  const origin = 'https://pdfrivo.invalid';
  const LEGAL_DB = ledger();
  const id = crypto.randomUUID();
  const key = 'a'.repeat(43);
  LEGAL_DB.sqlite.prepare('INSERT INTO legal_accounts VALUES (?, ?, unixepoch() + 86400, 0)').run(id, await keyHash(key));
  LEGAL_DB.sqlite.prepare('INSERT INTO legal_credit_grants (reference, account_id, entries, amount_paise) VALUES (?, ?, ?, ?)')
    .run('sample-grant', id, 5, 2500);

  let cookie = '';
  const previewEnv = { LEGAL_DB, PDFRIVO_PRIVATE_LEGAL_PREVIEW: '1' };
  const call = (action, data, requestOrigin = origin) => onRequest({
    env: previewEnv,
    params: { action },
    request: new Request(origin + '/api/legal/' + action, {
      method: data ? 'POST' : 'GET',
      headers: { Cookie: cookie, Origin: requestOrigin, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    }),
  });
  const getWorkspace = (env = previewEnv, path = '/legal-tools/msme/workspace/') => workspace({
    env,
    request: new Request(origin + path, { headers: { Cookie: cookie } }),
    next: () => Promise.resolve(new Response('Workspace')),
  });
  assert.equal((await getWorkspace({ LEGAL_DB })).status, 404);
  assert.equal((await onRequest({ request: new Request(origin + '/api/legal/status'), env: { LEGAL_DB }, params: { action: 'status' } })).status, 404);
  assert.equal((await getWorkspace()).status, 302);
  assert.equal((await getWorkspace(previewEnv, '/legal-tools/msme/')).status, 200);
  assert.equal((await getWorkspace(previewEnv, '/legal-tools/msme/workspace/workspace-test.js')).status, 302);
  assert.equal((await call('status')).status, 401);
  assert.equal((await call('calculate', { entries: 1 })).status, 401);
  assert.equal((await call('sign-in', { accessKey: key }, 'https://other.invalid')).status, 403);
  const login = await call('sign-in', { accessKey: key });
  assert.equal(login.status, 200);
  const fullCookie = login.headers.get('Set-Cookie');
  assert.match(fullCookie, /Secure; HttpOnly; SameSite=Strict/);
  cookie = fullCookie.split(';')[0];
  assert.match((await getWorkspace()).headers.get('Cache-Control'), /no-store/);
  assert.equal((await (await call('status')).json()).balance, 5);

  const first = { accountId: id, entries: 4, requestId: crypto.randomUUID() };
  const second = { accountId: id, entries: 3, requestId: crypto.randomUUID() };
  const results = await Promise.all([call('calculate', first), call('calculate', second)]);
  const statuses = results.map(response => response.status);
  assert.deepEqual([...statuses].sort(), [200, 402]);
  const accepted = results[0].ok ? first : second;
  const balance = 5 - accepted.entries;
  assert.deepEqual(await (await call('calculate', accepted)).json(), { entries: accepted.entries, balance });
  assert.equal((await call('calculate', { ...accepted, entries: 1 })).status, 409);
  assert.equal((await call('calculate', { ...accepted, accountId: crypto.randomUUID() })).status, 401);
  assert.equal((await (await call('status')).json()).balance, balance);
  assert.equal(LEGAL_DB.sqlite.prepare('SELECT count(*) AS count FROM legal_usage').get().count, 1);

  LEGAL_DB.sqlite.prepare('UPDATE legal_accounts SET revoked = 1 WHERE id = ?').run(id);
  assert.equal((await getWorkspace()).status, 302);
  assert.equal((await call('calculate', accepted)).status, 401);
  LEGAL_DB.sqlite.close();
});

test('private checkout is priced on the server and unlocks only after verifying settlement', async t => {
  const origin = 'https://pdfrivo.invalid';
  const LEGAL_DB = ledger();
  const env = { LEGAL_DB, PDFRIVO_PRIVATE_LEGAL_PREVIEW: '1', RAZORPAY_KEY_ID: 'test_key', RAZORPAY_KEY_SECRET: 'test_secret' };
  const invite = 'b'.repeat(43);
  LEGAL_DB.sqlite.prepare('INSERT INTO legal_accounts VALUES (?, ?, unixepoch() + 86400, 0)').run(crypto.randomUUID(), await keyHash(invite));
  let cookie = '';
  const body = { requestId: crypto.randomUUID(), claimToken: 'a'.repeat(64), entries: 3, amount: 1 };
  const call = (action, data) => onRequest({
    env, params: { action },
    request: new Request(origin + '/api/legal/' + action, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  });
  let link, creates = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.ok(url.startsWith('https://api.razorpay.com/v1/payment_links'));
    assert.ok(init.headers.Authorization.startsWith('Basic '));
    if (init.method === 'POST') {
      creates++;
      const sent = JSON.parse(init.body);
      assert.equal(sent.amount, 1500);
      assert.equal(sent.currency, 'INR');
      assert.equal(sent.reference_id, body.requestId);
      assert.equal(sent.callback_url, origin + '/legal-tools/msme/workspace/?payment_return=1');
      assert.equal(sent.claimToken, undefined);
      assert.equal(sent.accept_partial, false);
      link = { ...sent, id: 'plink_Test1', short_url: 'https://rzp.io/i/test', status: 'created', amount_paid: 0 };
      throw new Error('Simulated loss of the create response');
    }
    return Response.json(url.includes('?reference_id=') ? { payment_links: link ? [link] : [] } : link);
  });
  assert.equal((await call('checkout-start', body)).status, 401);
  cookie = (await call('sign-in', { accessKey: invite })).headers.get('Set-Cookie').split(';')[0];
  assert.equal((await (await call('checkout-check', body)).json()).state, 'unstarted');
  assert.equal((await (await call('checkout-start', body)).json()).state, 'pending');
  assert.equal((await (await call('checkout-start', body)).json()).state, 'pending');
  assert.equal(creates, 1);
  assert.equal((await (await call('checkout-check', { ...body, claimToken: 'b'.repeat(64) })).json()).state, 'unstarted');
  assert.equal((await call('checkout-check', { ...body, entries: 1 })).status, 409);
  assert.equal((await (await call('checkout-check', { ...body, state: 'paid' })).json()).state, 'pending');
  link.status = 'paid';
  link.amount_paid = 1499;
  assert.equal((await (await call('checkout-check', body)).json()).state, 'pending');
  link.amount_paid = 1500;
  assert.deepEqual(await (await call('checkout-check', body)).json(), { state: 'paid', entries: 3, amount: 1500 });
  assert.equal((await (await call('checkout-check', body)).json()).state, 'paid');
  LEGAL_DB.sqlite.close();
});
