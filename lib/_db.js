// Local development uses an in-memory store; deployments continue to use Upstash.
if (process.env.START_TRIAGE_LOCAL === '1') {
  const hashes = new Map();
  const values = new Map();
  const timers = new Map();
  const expire = (key, seconds) => {
    if (timers.has(key)) clearTimeout(timers.get(key));
    const timer = setTimeout(() => { values.delete(key); timers.delete(key); }, Number(seconds) * 1000);
    timer.unref();
    timers.set(key, timer);
  };
  module.exports = async function localDb(...cmd) {
    const [operation, key, field, value] = cmd;
    if (operation === 'HEXISTS') return hashes.get(key)?.has(field) ? 1 : 0;
    if (operation === 'HGET') return hashes.get(key)?.get(field) ?? null;
    if (operation === 'HSETNX') {
      if (!hashes.has(key)) hashes.set(key, new Map());
      const hash = hashes.get(key);
      if (hash.has(field)) return 0;
      hash.set(field, value);
      return 1;
    }
    if (operation === 'HGETALL') return [...(hashes.get(key) || new Map())].flat();
    if (operation === 'DEL') {
      if (timers.has(key)) { clearTimeout(timers.get(key)); timers.delete(key); }
      const removed = Number(hashes.delete(key)) + Number(values.delete(key));
      return removed;
    }
    if (operation === 'INCR') {
      const next = Number(values.get(key) || 0) + 1;
      values.set(key, String(next));
      return next;
    }
    if (operation === 'EXPIRE') {
      if (!values.has(key)) return 0;
      expire(key, field);
      return 1;
    }
    if (operation === 'SET') {
      values.set(key, field);
      const ex = cmd.indexOf('EX');
      if (ex >= 0) expire(key, cmd[ex + 1]);
      return 'OK';
    }
    if (operation === 'GET') return values.get(key) ?? null;
    throw new Error(`Unsupported local database command: ${operation}`);
  };
  module.exports.KEY = 'start-quiz:results';
} else {
// Upstash Redis over REST. No npm packages needed.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
module.exports = async function db(...cmd) {
  if (!URL_ || !TOKEN) throw new Error('Database is not connected');
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type":"application/json" }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(8000) });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error);
  return j.result;
};
module.exports.KEY = 'start-quiz:results';
}
