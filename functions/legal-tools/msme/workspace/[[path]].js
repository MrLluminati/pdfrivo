import { msmePath, privateResponse, signedIn } from '../../../../server/legal-access.js';

export async function onRequest({ request, env, next }) {
  let account = null;
  try {
    if (env.LEGAL_DB) account = await signedIn(request, env.LEGAL_DB);
  } catch { /* Keep the workspace closed if the entitlement cannot be verified. */ }
  if (!account) return new Response(null, {
    status: 302,
    headers: { Location: msmePath, 'Cache-Control': 'private, no-store' },
  });
  return privateResponse(await next());
}
