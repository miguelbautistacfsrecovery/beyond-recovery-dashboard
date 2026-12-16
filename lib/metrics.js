// Derives the trajectory maths the dashboard reports on.

export const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
};

export const monthsBetween = (a, b) => {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by * 12 + bm) - (ay * 12 + am);
};

const LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const labelFor = (key) => {
  const [y, m] = key.split('-').map(Number);
  return `${LABELS[m - 1]} ${String(y).slice(2)}`;
};
export const longLabelFor = (key) => {
  const [y, m] = key.split('-').map(Number);
  return `${FULL[m - 1]} ${y}`;
};

// Compound monthly growth rate between two revenue points.
const cmgr = (from, to, months) => (from > 0 && to > 0 && months > 0 ? (to / from) ** (1 / months) - 1 : null);

// The compensation agreement's ladder, plus the two dated targets Miguel is
// steering to. Phase 1 is measured on cumulative revenue; the rest on MRR held
// for sixty consecutive days, which is two closed months.
export const BASE_PAY = 7500;

export const DEFAULT_MILESTONES = [
  {
    id: 'phase1',
    name: 'Phase 1',
    kind: 'cumulative',
    amount: 40000,
    targetMonth: null,
    // The clock on Phase 1 starts here, so revenue booked before this date does
    // not count toward the $40,000.
    countFrom: '2026-01-16',
    pay: 8500,
    note: 'New Beyond Recovery revenue counted from 16 Jan 2026.',
    sustain: 0,
  },
  {
    id: 'dec',
    name: 'Dec checkpoint',
    kind: 'mrr',
    amount: 10000,
    targetMonth: '2026-12',
    pay: null,
    note: 'Interim target, not a contract phase.',
    sustain: 0,
  },
  {
    id: 'phase2',
    name: 'Phase 2',
    kind: 'mrr',
    amount: 15000,
    targetMonth: '2027-04',
    pay: 9250,
    note: 'MRR held 60 days. Adds operational ownership of the membership.',
    sustain: 2,
  },
  {
    id: 'phase3',
    name: 'Phase 3',
    kind: 'mrr',
    amount: 30000,
    targetMonth: null,
    pay: 10000,
    note: 'MRR held 60 days. Drops back to Phase 2 pay if it slips a cycle.',
    sustain: 2,
  },
  {
    id: 'phase4',
    name: 'Phase 4',
    kind: 'mrr',
    amount: 50000,
    targetMonth: null,
    pay: null,
    payLabel: 'Compensation and role renegotiated',
    note: 'Team management conversation.',
    sustain: 0,
  },
];

function rateOverWindow(filled, window) {
  if (filled.length < 2) return null;
  const latest = filled[filled.length - 1];
  const startIndex = window === null ? 0 : Math.max(0, filled.length - 1 - window);
  let start = filled[startIndex];
  // Skip leading zero-revenue months, which make a compound rate meaningless.
  if (!start || start.revenue <= 0) start = filled.find((m) => m.revenue > 0);
  if (!start || start.key === latest.key) return null;
  const months = monthsBetween(start.key, latest.key);
  const rate = cmgr(start.revenue, latest.revenue, months);
  return rate === null ? null : { rate, months, from: start.key, fromLabel: start.label, fromValue: start.revenue };
}

// Months of compounding at `rate` needed to get from `base` to `target`.
function monthsToReach(base, target, rate) {
  if (!base || base <= 0 || !rate || rate <= 0) return null;
  if (base >= target) return 0;
  return Math.log(target / base) / Math.log(1 + rate);
}

// How many more months of compounding revenue before the running total clears
// the target.
function monthsToAccumulate(current, base, target, rate) {
  if (current >= target) return 0;
  if (!base || base <= 0 || rate === null) return null;
  let running = current;
  for (let i = 1; i <= 240; i++) {
    running += base * (1 + rate) ** i;
    if (running >= target) return i;
  }
  return null;
}

export function buildMetrics(months, options = {}) {
  const milestones = options.milestones ?? DEFAULT_MILESTONES;
  const projectionWindow = options.projectionWindow ?? 6; // months, null = all time

  const filled = months.filter((m) => m.filled && m.revenue !== null);
  const latest = filled[filled.length - 1] || null;

  const windows = {
    m6: rateOverWindow(filled, 6),
    m12: rateOverWindow(filled, 12),
    all: rateOverWindow(filled, null),
  };
  const chosen = projectionWindow === 6 ? windows.m6 : projectionWindow === 12 ? windows.m12 : windows.all;
  const rate = chosen?.rate ?? 0;

  const arpu = latest && latest.paidClients ? latest.revenue / latest.paidClients : null;

  // Goal path: piecewise-straight ramp through every dated milestone in order.
  const dated = milestones
    .filter((m) => m.targetMonth && m.kind !== 'cumulative')
    .sort((a, b) => a.targetMonth.localeCompare(b.targetMonth));
  const goalPath = [];
  if (latest && dated.length) {
    goalPath.push({ key: latest.key, label: latest.label, value: latest.revenue });
    let anchorKey = latest.key;
    let anchorValue = latest.revenue;
    for (const milestone of dated) {
      const span = monthsBetween(anchorKey, milestone.targetMonth);
      if (span <= 0) continue;
      for (let i = 1; i <= span; i++) {
        const key = addMonths(anchorKey, i);
        goalPath.push({
          key,
          label: labelFor(key),
          value: anchorValue + ((milestone.amount - anchorValue) * i) / span,
        });
      }
      anchorKey = milestone.targetMonth;
      anchorValue = milestone.amount;
    }
  }

  const horizonKey = goalPath.length ? goalPath[goalPath.length - 1].key : latest ? addMonths(latest.key, 12) : null;
  const horizon = latest && horizonKey ? monthsBetween(latest.key, horizonKey) : 0;

  const projected = [];
  if (latest && horizon > 0) {
    projected.push({ key: latest.key, label: latest.label, value: latest.revenue });
    for (let i = 1; i <= horizon; i++) {
      const key = addMonths(latest.key, i);
      projected.push({ key, label: labelFor(key), value: latest.revenue * (1 + rate) ** i });
    }
  }

  const cumulative = filled.reduce((sum, m) => sum + (m.revenue ?? 0), 0);

  // Revenue counted from a start date, prorating the month the clock starts in
  // by the days remaining in it.
  function cumulativeFrom(startDate) {
    if (!startDate) return cumulative;
    const [sy, sm, sd] = startDate.split('-').map(Number);
    const startKey = `${sy}-${String(sm).padStart(2, '0')}`;
    const daysInStartMonth = new Date(sy, sm, 0).getDate();
    const fraction = (daysInStartMonth - sd + 1) / daysInStartMonth;
    return filled.reduce((sum, m) => {
      if (m.key < startKey) return sum;
      const weight = m.key === startKey ? fraction : 1;
      return sum + (m.revenue ?? 0) * weight;
    }, 0);
  }

  const milestoneRows = milestones.map((milestone) => {
    const isCumulative = milestone.kind === 'cumulative';
    const standing = isCumulative ? cumulativeFrom(milestone.countFrom) : latest?.revenue ?? 0;
    const achieved = standing >= milestone.amount;

    const monthsAtPace = achieved
      ? 0
      : isCumulative
        ? monthsToAccumulate(standing, latest?.revenue ?? 0, milestone.amount, rate)
        : latest ? monthsToReach(latest.revenue, milestone.amount, rate) : null;

    // Sustaining the level for sixty days means clearing it two closed months
    // running, so the pay change lands a month after the level is first hit.
    const sustainMonths = milestone.sustain ?? 0;
    const totalMonths = monthsAtPace === null ? null : Math.ceil(monthsAtPace) + Math.max(0, sustainMonths - 1);
    const etaKey = totalMonths === null || !latest ? null : addMonths(latest.key, totalMonths);

    const span = milestone.targetMonth && latest ? monthsBetween(latest.key, milestone.targetMonth) : null;
    const requiredRate = !isCumulative && span && span > 0 && latest?.revenue > 0
      ? (milestone.amount / latest.revenue) ** (1 / span) - 1
      : null;
    const projectedAtTarget = milestone.targetMonth && !isCumulative && projected.length
      ? projected.find((p) => p.key === milestone.targetMonth)?.value ?? null
      : null;

    return {
      ...milestone,
      achieved,
      standing,
      remaining: isCumulative ? Math.max(0, milestone.amount - standing) : null,
      targetLabel: milestone.targetMonth ? longLabelFor(milestone.targetMonth) : null,
      monthsRemaining: span,
      requiredRate,
      requiredMonthlyStep: !isCumulative && span && span > 0 && latest
        ? (milestone.amount - latest.revenue) / span
        : null,
      monthsAtPace,
      etaKey,
      etaLabel: achieved ? 'already cleared' : etaKey ? longLabelFor(etaKey) : null,
      projectedAtTarget,
      shortfallAtTarget: projectedAtTarget === null ? null : milestone.amount - projectedAtTarget,
      membersNeeded: arpu && !isCumulative ? milestone.amount / arpu : null,
      membersGap: arpu && !isCumulative && latest?.paidClients !== null
        ? milestone.amount / arpu - latest.paidClients
        : null,
      netAddsNeeded: arpu && !isCumulative && span && span > 0 && latest?.paidClients !== null
        ? (milestone.amount / arpu - latest.paidClients) / span
        : null,
      onTrack: achieved ? true : projectedAtTarget !== null ? projectedAtTarget >= milestone.amount : null,
    };
  });

  const window6 = windows.m6;
  const netAdds = latest && window6 && latest.paidClients !== null
    ? (() => {
      const start = filled.find((m) => m.key === window6.from);
      return start && start.paidClients !== null
        ? (latest.paidClients - start.paidClients) / window6.months
        : null;
    })()
    : null;

  // The sheet carries two different money columns: "Total Revenue" (members x
  // tier price) and "Running YTD Rev" (what was actually collected). They do not
  // reconcile, so report the collected figure and flag the gap rather than
  // silently picking one.
  // The run-up to Phase 1, as a running total rather than a monthly rate. This
  // is the series that answers "when do we clear $40,000".
  function buildCumulativeSeries(milestone) {
    if (!milestone || !latest) return null;
    const startDate = milestone.countFrom;
    const [sy, sm, sd] = (startDate || `${filled[0]?.key}-01`).split('-').map(Number);
    const startKey = `${sy}-${String(sm).padStart(2, '0')}`;
    const daysInStartMonth = new Date(sy, sm, 0).getDate();
    const fraction = startDate ? (daysInStartMonth - sd + 1) / daysInStartMonth : 1;

    const actual = [];
    let running = 0;
    filled.filter((m) => m.key >= startKey).forEach((m) => {
      running += (m.revenue ?? 0) * (m.key === startKey ? fraction : 1);
      actual.push({ key: m.key, label: m.label, value: running, monthly: m.revenue });
    });
    if (!actual.length) return null;

    const projected = [{ ...actual[actual.length - 1] }];
    let crossKey = running >= milestone.amount ? latest.key : null;
    for (let i = 1; i <= 36 && !(crossKey && projected.length > 2); i++) {
      const key = addMonths(latest.key, i);
      const monthly = latest.revenue * (1 + rate) ** i;
      running += monthly;
      projected.push({ key, label: labelFor(key), value: running, monthly });
      if (!crossKey && running >= milestone.amount) crossKey = key;
      if (crossKey && key >= addMonths(crossKey, 2)) break;
    }

    return {
      id: milestone.id,
      name: milestone.name,
      threshold: milestone.amount,
      startLabel: startDate ? longLabelFor(startKey) : null,
      startDate,
      actual,
      projected,
      crossKey,
      crossLabel: crossKey ? longLabelFor(crossKey) : null,
      standing: actual[actual.length - 1].value,
    };
  }

  const phase1Series = buildCumulativeSeries(milestones.find((ms) => ms.kind === 'cumulative'));

  const clearedPay = milestoneRows
    .filter((ms) => ms.achieved && ms.pay)
    .reduce((highest, ms) => Math.max(highest, ms.pay), 0);
  const currentPay = clearedPay || BASE_PAY;

  const year = latest ? latest.key.slice(0, 4) : null;
  const inYear = filled.filter((m) => year && m.key.startsWith(year));
  const ytdBilled = inYear.reduce((sum, m) => sum + (m.revenue ?? 0), 0);
  const withYtd = inYear.filter((m) => m.ytd !== null && m.ytd !== undefined);
  const ytdCollected = withYtd.length ? withYtd[withYtd.length - 1].ytd : null;
  const ytdGap = ytdCollected === null ? null : ytdBilled - ytdCollected;
  const collectedToDate = filled.reduce((sum, m) => sum + (m.revenue ?? 0), 0);

  return {
    latest,
    arpu,
    windows,
    projectionWindow,
    rate,
    rateBasis: chosen,
    projected,
    goalPath,
    milestones: milestoneRows,
    netAdds,
    basePay: BASE_PAY,
    currentPay,
    // Revenue booked since Junior took the membership over, which is the same
    // figure Phase 1 is measured on.
    phase1Series,
    revenueSinceStart: milestoneRows.find((ms) => ms.id === 'phase1')?.standing ?? null,
    revenueSinceStartFrom: DEFAULT_MILESTONES.find((ms) => ms.id === 'phase1')?.countFrom ?? null,
    cumulative,
    year,
    ytdBilled,
    ytdCollected,
    ytdGap,
    collectedToDate,
    horizonKey,
  };
}
