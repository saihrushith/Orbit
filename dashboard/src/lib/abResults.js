// Which draft version is working better, from the contacts that were given one.
// "Better" = hot + warm replies per 100 contacts emailed.
const MIN_CONTACTS = 100;
const MIN_POSITIVE = 10;
const clean = (value) => String(value ?? '').trim().toLowerCase();

export function versionResults(rows) {
  const byVersion = new Map();
  for (const row of rows) {
    const version = String(row.Version ?? '').trim();
    if (!version || !clean(row['Main Sent Date'] || row['Mailing Date'])) continue;
    const total = byVersion.get(version) ?? { version, contacts: 0, replies: 0, positive: 0, bounced: 0, optOuts: 0 };
    byVersion.set(version, total);
    total.contacts++;
    const status = clean(row.Status);
    if (status === 'responded') {
      total.replies++;
      if (['hot', 'warm'].includes(clean(row['Lead Class'] || row.Response))) total.positive++;
    }
    if (status === 'bounced') total.bounced++;
    if (status === 'do not contact') total.optOuts++;
  }
  const per100 = (n, of) => (of ? Math.round((n / of) * 1000) / 10 : 0);
  return [...byVersion.values()].sort((a, b) => a.version.localeCompare(b.version))
    .map(v => ({ ...v, rate: per100(v.positive, v.contacts), replyRate: per100(v.replies, v.contacts) }));
}

// A plain sentence on whether the difference is more than chance (two-proportion test, 95%).
export function versionVerdict(results) {
  if (results.length < 2) return 'Results appear once two versions have been sent.';
  const [best, next] = [...results].sort((a, b) => b.positive / b.contacts - a.positive / a.contacts);
  if (results.some(v => v.contacts < MIN_CONTACTS) || best.positive + next.positive < MIN_POSITIVE) {
    return `Too early to judge: wait for at least ${MIN_CONTACTS} contacts per version and ${MIN_POSITIVE} hot or warm replies.`;
  }
  const pooled = (best.positive + next.positive) / (best.contacts + next.contacts);
  const error = Math.sqrt(pooled * (1 - pooled) * (1 / best.contacts + 1 / next.contacts));
  const z = error ? (best.positive / best.contacts - next.positive / next.contacts) / error : 0;
  return z >= 1.96 ? `Version ${best.version} is ahead of version ${next.version}, by more than chance would explain.`
    : `No clear winner yet: version ${best.version} is slightly ahead, but it could still be chance.`;
}
