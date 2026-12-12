import { privateResponse } from '../../../../server/legal-access.js';

export async function onRequest({ next }) {
  return privateResponse(await next());
}
