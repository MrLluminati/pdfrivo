import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const usage = `Usage
  node scripts/legal-credits.mjs create ACCOUNT_END_DATE OUTPUT.sql
  node scripts/legal-credits.mjs grant ACCOUNT_ID PAYMENT_REFERENCE ENTRIES AMOUNT_PAISE OUTPUT.sql
  node scripts/legal-credits.mjs renew ACCOUNT_ID ACCOUNT_END_DATE OUTPUT.sql
  node scripts/legal-credits.mjs revoke ACCOUNT_ID OUTPUT.sql

Use YYYY-MM-DD for the last active day in India. Use a unique, non-sensitive payment reference.
Review and apply the generated SQL through Wrangler. The create command prints the access key once.`;

function endTimestamp(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) throw new Error('Use YYYY-MM-DD.');
  const midnight = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(midnight.valueOf()) || !midnight.toISOString().startsWith(value)) {
    throw new Error('Enter a valid end date.');
  }
  const end = Date.parse(value + 'T23:59:59+05:30') / 1000 + 1;
  if (end <= Date.now() / 1000) throw new Error('Enter an end date that has not passed.');
  return end;
}

function accountId(value) {
  if (!/^[a-f0-9-]{36}$/.test(value ?? '')) throw new Error('Enter the account ID.');
  return value;
}

function wholeNumber(value, min) {
  if (!/^\d+$/.test(value ?? '') || !Number.isSafeInteger(Number(value)) || Number(value) < min) {
    throw new Error('Entries and payment must be whole numbers, with payment expressed in paise.');
  }
  return Number(value);
}

function save(file, sql) {
  if (!file?.endsWith('.sql')) throw new Error('Provide a new .sql output file.');
  writeFileSync(file, sql + '\n', { flag: 'wx', mode: 0o600 });
}

const [operation, ...args] = process.argv.slice(2);
try {
  if (operation === 'create' && args.length === 2) {
    const [end, file] = args;
    const id = randomUUID();
    const key = randomBytes(32).toString('base64url');
    const hash = createHash('sha256').update(key).digest('hex');
    save(file, `INSERT INTO legal_accounts (id, key_hash, active_until) VALUES ('${id}', '${hash}', ${endTimestamp(end)});`);
    console.log('Account ID ' + id + '\nAccess key ' + key);
  } else if (operation === 'grant' && args.length === 5) {
    const [id, reference, entries, paise, file] = args;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(reference)) throw new Error('Use letters, digits, hyphens or underscores in the payment reference.');
    save(file, `INSERT INTO legal_credit_grants (reference, account_id, entries, amount_paise)
VALUES ('${reference}', '${accountId(id)}', ${wholeNumber(entries, 1)}, ${wholeNumber(paise, 0)});`);
  } else if (operation === 'renew' && args.length === 3) {
    const [id, end, file] = args;
    save(file, `UPDATE legal_accounts SET active_until = ${endTimestamp(end)} WHERE id = '${accountId(id)}' AND revoked = 0;`);
  } else if (operation === 'revoke' && args.length === 2) {
    const [id, file] = args;
    save(file, `UPDATE legal_accounts SET revoked = 1 WHERE id = '${accountId(id)}';`);
  } else {
    throw new Error(usage);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
