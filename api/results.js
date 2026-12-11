const { timingSafeEqual, createHash } = require('node:crypto');
const db = require('../lib/_db');

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const digest = (value) => createHash('sha256').update(String(value || '')).digest();

function failureKey(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  const address = (typeof forwarded === 'string' ? forwarded.split(',')[0] : req.socket?.remoteAddress) || 'unknown';
  return `${db.KEY}:admin-fail:${digest(address.slice(0, 128)).toString('hex')}`;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'DELETE'].includes(req.method)) return res.status(405).end();

  try {
    if (!process.env.ADMIN_KEY) return res.status(503).json({ error: 'Facilitator access is not configured.' });
    const providedKey = req.headers?.['x-admin-key'];
    if (!timingSafeEqual(digest(providedKey), digest(process.env.ADMIN_KEY))) {
      const key = failureKey(req);
      const failures = Number(await db('INCR', key));
      await db('EXPIRE', key, LOCKOUT_SECONDS);
      if (failures > MAX_FAILED_ATTEMPTS) {
        res.setHeader('Retry-After', String(LOCKOUT_SECONDS));
        return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
      }
      return res.status(401).json({ error: 'Wrong passcode.' });
    }

    await db('DEL', failureKey(req));
    if (req.method === 'DELETE') {
      await db('DEL', db.KEY);
      return res.status(200).json({ ok: true });
    }
    const flat = (await db('HGETALL', db.KEY)) || [];
    const rows = flat.filter((_, i) => i % 2).map((value) => JSON.parse(value));
    rows.sort((a, b) => b.score - a.score || a.seconds - b.seconds);
    return res.status(200).json(rows.map(({ token, ...row }) => row));
  } catch (error) {
    console.error('Facilitator request failed:', error.message);
    return res.status(503).json({ error: 'Facilitator access is temporarily unavailable. Try again.' });
  }
};
