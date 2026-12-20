import path from 'node:path';

function list(value) {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const config = {
  port: Number(process.env.PORT) || 3001,
  dataDir: path.resolve(process.env.DATA_DIR || 'data'),
  // Guards deck management (create, upload, delete). Admin routes stay closed while it's empty.
  adminPassword: process.env.ADMIN_PASSWORD || '',
  // Comma-separated origins allowed to call the API, e.g.
  // "https://your-app.vercel.app,https://your-app-*.vercel.app". Empty means any origin.
  allowedOrigins: list(process.env.ALLOWED_ORIGINS),
};

const escapeRegExp = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** Turns origin patterns (with `*` wildcards for preview deploys) into a predicate. */
export function originMatcher(patterns) {
  if (patterns.length === 0 || patterns.includes('*')) return () => true;
  const regexes = patterns.map(
    (pattern) => new RegExp(`^${pattern.split('*').map(escapeRegExp).join('[a-z0-9-]*')}$`, 'i'),
  );
  // Requests without an Origin header (curl, the import script) aren't browser cross-origin calls.
  return (origin) => !origin || regexes.some((regex) => regex.test(origin));
}
