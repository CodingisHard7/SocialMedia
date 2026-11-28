/**
 * All AI features in one function (one deploy):
 *   GET|PUT /functions/v1/ai/settings   which AI powers the account
 *   POST    /functions/v1/ai/plan       plan a client's month
 *   POST    /functions/v1/ai/write      write or rewrite one post
 *   POST    /functions/v1/ai/test       admin: check the Mosscal AI key works
 *   POST    /functions/v1/ai/style-fonts brand fonts changed: update the style guide's Typography section
 */
import { handleOptions, json } from '../_shared/http.ts';
import { handleSettings } from './settings.ts';
import { handlePlan } from './plan.ts';
import { handleWrite } from './write.ts';
import { handleTest } from './test.ts';
import { handleStyleFonts } from './styleFonts.ts';

Deno.serve((req) => {
  const options = handleOptions(req); if (options) return options;
  const action = new URL(req.url).pathname.split('/').filter(Boolean).pop();
  if (action === 'settings') return handleSettings(req);
  if (action === 'plan') return handlePlan(req);
  if (action === 'write') return handleWrite(req);
  if (action === 'test') return handleTest(req);
  if (action === 'style-fonts') return handleStyleFonts(req);
  return json({ error: 'Not found' }, 404);
});
