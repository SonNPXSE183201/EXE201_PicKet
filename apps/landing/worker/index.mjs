// Entry point for the landing Worker. Page templates come from `npm run build:worker`
// (dist-worker/pages) and are bundled as text by the rule in wrangler.jsonc.
import accountDeletion from '../dist-worker/pages/account-deletion.html';
import index from '../dist-worker/pages/index.html';
import privacy from '../dist-worker/pages/privacy.html';
import terms from '../dist-worker/pages/terms.html';
import { createHandler } from './handler.mjs';

export default createHandler({
  pages: { 'index.html': index, 'privacy.html': privacy, 'account-deletion.html': accountDeletion, 'terms.html': terms },
});
