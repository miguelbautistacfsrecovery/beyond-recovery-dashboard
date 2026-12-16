// The dashboard is meant to be embedded in, or called by, the CFS leadership
// portal on Lovable. Only those origins get cross-origin access.
const ALLOWED = [
  /^https:\/\/([a-z0-9-]+\.)*lovable\.app$/i,
  /^https:\/\/([a-z0-9-]+\.)*lovable\.dev$/i,
  /^https:\/\/([a-z0-9-]+\.)*cfsrecovery\.co$/i,
  /^http:\/\/localhost(:\d+)?$/i,
];

export function applyCors(req, res) {
  const origin = req.headers?.origin;
  if (origin && ALLOWED.some((rule) => rule.test(origin))) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-headers', 'content-type, x-dash-password');
    res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.setHeader('access-control-max-age', '86400');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}
