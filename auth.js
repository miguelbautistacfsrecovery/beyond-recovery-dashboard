import crypto from 'node:crypto';

const DEFAULT_PASSWORD = 'beyondgrowth2026';

export function expectedPassword() {
  return process.env.DASH_PASSWORD || DEFAULT_PASSWORD;
}

export function passwordMatches(supplied) {
  const expected = expectedPassword();
  const a = Buffer.from(String(supplied ?? ''));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Accepts the password from a JSON body, a header, or a query string so the
// page can use whichever is convenient.
export function suppliedPassword(req) {
  return (
    req.headers?.['x-dash-password'] ||
    req.body?.password ||
    (req.query?.password ?? null)
  );
}

export function requireAuth(req, res) {
  if (passwordMatches(suppliedPassword(req))) return true;
  res.status(401).json({ error: 'unauthorized', message: 'Wrong password.' });
  return false;
}
