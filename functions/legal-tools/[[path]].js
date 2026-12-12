import { privateResponse, signedIn } from '../../server/legal-access.js';

export async function onRequest({ request, env, next }) {
  const notFound = () => privateResponse(new Response('Not found', { status: 404 }));
  if (env.PDFRIVO_PRIVATE_LEGAL_PREVIEW !== '1' || !env.LEGAL_DB) return notFound();

  const path = new URL(request.url).pathname.replace(/\/$/, '');
  const signInPaths = ['/legal-tools/msme', '/legal-tools/msme/index.html'];
  if (!signInPaths.includes(path)) {
    try {
      if (!await signedIn(request, env.LEGAL_DB)) {
        return privateResponse(new Response(null, {
          status: 302,
          headers: { Location: '/legal-tools/msme/' },
        }));
      }
    } catch {
      return notFound();
    }
  }
  return privateResponse(await next());
}
