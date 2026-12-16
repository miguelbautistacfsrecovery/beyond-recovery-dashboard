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

