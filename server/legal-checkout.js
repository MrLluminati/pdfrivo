import { pricePerInvoicePaise } from '../assets/legal-pricing.js';
import { json, keyHash, timestamp } from './legal-access.js';

const linkPath = '/payment_links';
const providerId = /^plink_[a-zA-Z0-9]+$/;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const claim = /^[a-f0-9]{64}$/;

async function razorpay(env, path, data) {
  const response = await fetch('https://api.razorpay.com/v1' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      Authorization: 'Basic ' + btoa(env.RAZORPAY_KEY_ID + ':' + env.RAZORPAY_KEY_SECRET),
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: data ? JSON.stringify(data) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('The payment provider request failed.');
  return response.json();
}

async function findOrCreateLink(env, row, callback, create) {
  if (row.provider_link_id) return razorpay(env, linkPath + '/' + row.provider_link_id);
  const find = async () => {
    const list = await razorpay(env, linkPath + '?reference_id=' + row.request_id);
    return list.payment_links?.find(link => link.reference_id === row.request_id);
  };
  const existing = await find();
  if (existing || !create) return existing;
  try {
    return await razorpay(env, linkPath, {
      amount: row.amount_paise,
      currency: 'INR',
      reference_id: row.request_id,
      description: 'PDFRivo MSME calculation (' + row.entries + ' invoice' + (row.entries === 1 ? '' : 's') + ')',
      accept_partial: false,
      expire_by: timestamp() + 86400,
      callback_url: callback,
      callback_method: 'get',
      notify: { sms: false, email: false },
      reminder_enable: false,
    });
  } catch (error) {
    // Razorpay requires unique references. Recover the same link after a lost or concurrent response.
    const recovered = await find();
    if (!recovered) throw error;
    return recovered;
  }
}

export async function checkout(request, env, body, create) {
  const { requestId, claimToken, entries } = body ?? {};
  if (typeof requestId !== 'string' || !uuid.test(requestId) || typeof claimToken !== 'string' || !claim.test(claimToken) ||
      !Number.isSafeInteger(entries) || entries < 1 || !Number.isSafeInteger(entries * pricePerInvoicePaise)) {
    return json({ error: 'Enter a valid checkout reference and invoice count.' }, 400);
  }
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    return json({ error: 'Online payment is unavailable. Your draft is still saved in this browser.' }, 503);
  }
  const db = env.LEGAL_DB;
  const hash = await keyHash(claimToken);
  if (create) {
    await db.prepare(`INSERT INTO legal_checkouts (request_id, claim_hash, entries, amount_paise)
      VALUES (?, ?, ?, ?) ON CONFLICT (request_id) DO NOTHING`)
      .bind(requestId, hash, entries, entries * pricePerInvoicePaise).run();
  }
  const row = await db.prepare('SELECT * FROM legal_checkouts WHERE request_id = ? AND claim_hash = ?')
    .bind(requestId, hash).first();
  if (!row) return json({ state: 'unstarted' });
  if (row.entries !== entries) return json({ error: 'The invoice count changed. Open the original draft to resume this payment.' }, 409);
  if (row.paid_at) return json({ state: 'paid', entries, amount: row.amount_paise });

  const callback = new URL('/legal-tools/msme/workspace/?payment_return=1', request.url).href;
  const link = await findOrCreateLink(env, row, callback, create);
  if (!link) return json({ state: 'unstarted' });
  if (!providerId.test(link.id) || link.reference_id !== requestId || link.currency !== 'INR' ||
      link.amount !== row.amount_paise || (row.provider_link_id && link.id !== row.provider_link_id)) {
    return json({ error: 'The provider response did not match this payment request. Your result is still locked.' }, 502);
  }
  await db.prepare('UPDATE legal_checkouts SET provider_link_id = ? WHERE request_id = ? AND provider_link_id IS NULL')
    .bind(link.id, requestId).run();
  if (link.status === 'paid' && link.amount_paid === row.amount_paise) {
    await db.prepare('UPDATE legal_checkouts SET paid_at = ? WHERE request_id = ? AND paid_at IS NULL')
      .bind(timestamp(), requestId).run();
    return json({ state: 'paid', entries, amount: row.amount_paise });
  }
  if (link.status === 'expired' || link.status === 'cancelled') return json({ state: 'closed' });
  const url = new URL(link.short_url);
  if (url.protocol !== 'https:' || !['rzp.io', 'rzp.in', 'razorpay.me'].includes(url.hostname) || url.port || url.username || url.password) {
    return json({ error: 'The provider did not return a valid payment link.' }, 502);
  }
  return json({ state: 'pending', amount: row.amount_paise, url: url.href });
}
