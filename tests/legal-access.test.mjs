import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest } from '../functions/api/legal/[action].js';
import { onRequest as workspace } from '../functions/legal-tools/msme/workspace/[[path]].js';
import { keyHash } from '../server/legal-access.js';

function ledger() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_legal_access.sql', import.meta.url), 'utf8'));
  return {
    sqlite,
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return { bind(...values) { return {
        first: async () => statement.get(...values),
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

test('premium access gates workspace and credits cannot overspend or debit a retry', async () => {
  const origin = 'https://pdfrivo.invalid';
  const LEGAL_DB = ledger();
  const id = crypto.randomUUID();
  const key = 'a'.repeat(43);
  LEGAL_DB.sqlite.prepare('INSERT INTO legal_accounts VALUES (?, ?, unixepoch() + 86400, 0)').run(id, await keyHash(key));
  LEGAL_DB.sqlite.prepare('INSERT INTO legal_credit_grants (reference, account_id, entries, amount_paise) VALUES (?, ?, ?, ?)')
    .run('sample-grant', id, 5, 2500);

  let cookie = '';
  const call = (action, data, requestOrigin = origin) => onRequest({
    env: { LEGAL_DB },
    params: { action },
    request: new Request(origin + '/api/legal/' + action, {
      method: data ? 'POST' : 'GET',
      headers: { Cookie: cookie, Origin: requestOrigin, 'Content-Type': 'application/json' },
      body: data ? JSON.stringify(data) : undefined,
    }),
  });
  const getWorkspace = () => workspace({
    env: { LEGAL_DB },
    request: new Request(origin + '/legal-tools/msme/workspace/', { headers: { Cookie: cookie } }),
    next: () => Promise.resolve(new Response('Workspace')),
  });
  assert.equal((await getWorkspace()).status, 302);
  assert.equal((await call('status')).status, 401);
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
