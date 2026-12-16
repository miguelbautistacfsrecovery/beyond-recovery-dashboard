// Beyond Recovery cancellation analysis.
// Turns rows from the "Beyond Recovery Cancellation" tab into the counts, rankings and
// comments the dashboard shows. Pure functions only: no network, so it can be tested
// against a CSV export.
//
// Columns are found by header text, not position, so the tab can hold either the
// clean headers below or the raw Typeform question text:
//   Submitted At | Full Name | Email | In First 7 Days of Trial | Program |
//   Reason | One Thing to Change | Rating | Source | Response ID

const FIND = {
  date: (h) => h.includes('submit') || h === 'date' || h.includes('submitted'),
  name: (h) => h.includes('name'),
  email: (h) => h.includes('email'),
  trial: (h) => h.includes('7 days') || h.includes('trial'),
  program: (h) => h.includes('program'),
  reason: (h) => h.includes('reason'),
  change: (h) => h.includes('change') || h.includes('feedback'),
  rating: (h) => h.includes('rate') || h.includes('rating'),
  source: (h) => h === 'source',
  type: (h) => h.includes('response type'),
};

// Keyword themes for the comments. Approximate by design: the list on the page
// shows every comment, so the team can check the tagging.
export const THEMES = [
  ['Price & affordability', /\b(price|cost|afford|cheap|expensive|financ|paying|pay\b|free for)/i],
  ['1:1 coach access', /(one[- ]?on[- ]?one|one to one|1[- ]?(:|-|to|on)[- ]?1|personal analysis)/i],
  ['Call day & timing', /(monday|meeting day|day other than|work hours|schedule|stay the whole|whole time|host the call)/i],
  ['Replays & recordings', /(replay|recording|watch the rest|later)/i],
  ['Community & engagement', /(community|\bposts?\b|wins component|keep in touch|active online)/i],
  ['Call focus & content', /(unfocused|focus more|topics?|variety|content|podcast|deeper|shame|not developed|integrations\.\.\.)/i],
  ['Moved to another program', /(switch|move to|moved to|moving|lower tier|continuity|academy for|back to academy|integrations membership|momentum program)/i],
];

const NO_CHANGE = /^\W*(nothing|none|no\.?$|n\/a|not really|all ?good|can'?t think|i really cant answer|i have only been in the trial|there is nothing|it'?s perfect|-)/i;
const STAFF = /\b(fill(ing|ed)? (this )?out)\b/i;

const norm = (s) => String(s ?? '').trim();
const lower = (s) => norm(s).toLowerCase();

function parseDate(v) {
  const s = norm(v);
  if (!s) return null;
  // "2026-12-16 03:57:51" (Typeform UTC) or anything Date can read
  const d = new Date(/^\d{4}-\d\d-\d\d \d/.test(s) ? s.replace(' ', 'T') + 'Z' : s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return `${MONTHS[m - 1]} ${String(y).slice(2)}`; };
const shiftKey = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

export function parseRows(rows) {
  const headerIndex = rows.findIndex((r) => r.some((c) => lower(c).includes('reason')));
  if (headerIndex < 0) throw new Error('The Beyond Recovery Cancellation tab needs a header row with a "Reason" column.');
  const header = rows[headerIndex].map(lower);
  const col = {};
  for (const [field, test] of Object.entries(FIND)) {
    const i = header.findIndex((h, idx) => test(h) && !Object.values(col).includes(idx));
    if (i >= 0) col[field] = i;
  }
  if (col.date === undefined) throw new Error('The Beyond Recovery Cancellation tab needs a "Submitted At" date column.');

  const out = [];
  for (const r of rows.slice(headerIndex + 1)) {
    const get = (f) => (col[f] === undefined ? '' : norm(r[col[f]]));
    const date = parseDate(get('date'));
    if (!date) continue;
    if (get('type') && lower(get('type')) !== 'completed') continue;

    const name = get('name');
    const change = get('change');
    const source = lower(get('source'));
    const isTest = /\btest\b/i.test(name) || lower(change) === 'test' || source === 'xxxxx';
    if (isTest) continue;

    const program = get('program');
    const staff = source === 'internal' || STAFF.test(change);
    // Team-logged forms usually tick "Other" because the member gave no reason.
    let reason = get('reason') || 'Not given';
    if (staff && (reason === 'Other' || reason === 'Not given')) reason = 'Logged by team, no reason given';
    const tier = program ? program.replace(/^beyond recovery\s*-\s*/i, '').trim() || 'Not recorded' : 'Not recorded';
    const ratingNum = Number(get('rating'));
    const trialRaw = lower(get('trial'));

    out.push({
      date,
      email: lower(get('email')).replace(/\s+/g, ''),
      tier,
      reason,
      text: change,
      rating: ratingNum >= 1 && ratingNum <= 5 ? ratingNum : null,
      trial: trialRaw === 'yes' ? 'Trial' : trialRaw === 'no' ? 'Paid' : 'Not recorded',
      internal: source === 'internal',
      staff,
    });
  }
  return dedupe(out);
}

// The same cancellation is often logged twice: once by the member and once by the
// team (internal form or "Brent filling out"). Within 21 days for one email, keep a
// single record, preferring the member's own answers.
function dedupe(records) {
  const sorted = [...records].sort((a, b) => a.date - b.date);
  const kept = [];
  const lastByEmail = new Map();
  for (const rec of sorted) {
    const prev = rec.email ? lastByEmail.get(rec.email) : null;
    if (prev && (rec.date - prev.date) / 86400000 <= 21) {
      const better = prev.staff && !rec.staff ? rec : prev;
      // Keep the member's answers but carry over a tier the other record knew.
      if (better.tier === 'Not recorded') better.tier = (better === rec ? prev : rec).tier;
      kept[kept.indexOf(prev)] = better;
      lastByEmail.set(rec.email, better);
      continue;
    }
    kept.push(rec);
    if (rec.email) lastByEmail.set(rec.email, rec);
  }
  return kept;
}

const rank = (map, total) => [...map.entries()]
  .map(([label, count]) => ({ label, count, share: total ? count / total : 0 }))
  .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

const tally = (list, fn) => {
  const m = new Map();
  list.forEach((x) => { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); });
  return m;
};

export function summarise(records, { period = '12', now = new Date() } = {}) {
  const currentKey = monthKey(now);
  const months = period === 'all' ? null : Number(period);
  const startKey = months ? shiftKey(currentKey, -(months - 1)) : null;
  const inWindow = records.filter((r) => !startKey || monthKey(r.date) >= startKey);
  const total = inWindow.length;

  // Member-written records only for ratings and "what they said".
  const member = inWindow.filter((r) => !r.staff);
  const rated = member.filter((r) => r.rating !== null);
  const distribution = [1, 2, 3, 4, 5].map((n) => ({ label: String(n), count: rated.filter((r) => r.rating === n).length }));

  const firstKey = startKey || (records.length ? monthKey(records.reduce((a, b) => (a.date < b.date ? a : b)).date) : currentKey);
  const monthKeys = [];
  for (let k = firstKey; k <= currentKey; k = shiftKey(k, 1)) monthKeys.push(k);
  const tiers = [...new Set(records.map((r) => r.tier))].sort((a, b) => TIER_ORDER(a) - TIER_ORDER(b));
  const byMonth = monthKeys.map((key) => {
    const list = inWindow.filter((r) => monthKey(r.date) === key);
    return { key, label: monthLabel(key), total: list.length, tiers: Object.fromEntries(tiers.map((t) => [t, list.filter((r) => r.tier === t).length])) };
  });

  const withText = inWindow.filter((r) => r.text && !(r.internal && !r.text));
  const themeCounts = new Map(THEMES.map(([name]) => [name, 0]));
  const comments = withText
    .map((r) => {
      const themes = THEMES.filter(([, re]) => re.test(r.text)).map(([name]) => name);
      themes.forEach((t) => themeCounts.set(t, themeCounts.get(t) + 1));
      return {
        date: r.date.toISOString().slice(0, 10),
        tier: r.tier,
        reason: r.reason,
        rating: r.staff ? null : r.rating,
        trial: r.trial,
        text: r.text,
        themes,
        noChange: themes.length === 0 && (NO_CHANGE.test(r.text) ||
          r.text.replace(/^\s*\w+ (is )?fill(ing|ed)? (this )?out\W*/i, '').trim().length < 3),
        staff: r.staff,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const reasonMap = tally(inWindow, (r) => r.reason);
  return {
    period: months ? String(months) : 'all',
    periodLabel: months ? `last ${months} months` : 'all time',
    total,
    tiers,
    counts: {
      trial: inWindow.filter((r) => r.trial === 'Trial').length,
      paid: inWindow.filter((r) => r.trial === 'Paid').length,
      trialUnknown: inWindow.filter((r) => r.trial === 'Not recorded').length,
      staffLogged: inWindow.filter((r) => r.staff).length,
      achievedGoal: reasonMap.get('I achieved my goal') || 0,
      financial: reasonMap.get('Financial reasons') || 0,
    },
    reasons: rank(reasonMap, total),
    byTier: rank(tally(inWindow, (r) => r.tier), total),
    byMonth,
    rating: {
      average: rated.length ? rated.reduce((s, r) => s + r.rating, 0) / rated.length : null,
      n: rated.length,
      distribution,
    },
    themes: rank(themeCounts, comments.filter((c) => !c.noChange).length).filter((t) => t.count > 0),
    comments,
  };
}

function TIER_ORDER(t) {
  const order = ['Momentum', 'Growth', 'Ascend', 'Legacy'];
  const i = order.findIndex((o) => t.toLowerCase().includes(o.toLowerCase()));
  return i < 0 ? 99 : i;
}
