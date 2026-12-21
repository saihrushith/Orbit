import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { byStep, finishText, stepName } from '../lib/campaignToday';

const nf = new Intl.NumberFormat('en-IN');
const num = (n) => (n == null ? '—' : nf.format(n));
const DAY = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });

function Table({ head, lines, total, cells, label }) {
  return (
    <div className="mm-scroll"><table className="st-table" style={{ whiteSpace: 'nowrap' }} aria-label={label}>
      <thead><tr><th>Email</th>{head.map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{lines.map(l => <tr key={l.step}><td style={{ fontWeight: 500 }}>{stepName(l.step)}</td>{cells(l).map((c, i) => <td key={i}>{num(c)}</td>)}</tr>)}</tbody>
      {lines.length > 1 && <tfoot><tr><td style={{ fontWeight: 600 }}>Total</td>{cells(total).map((c, i) => <td key={i} style={{ fontWeight: 600 }}>{num(c)}</td>)}</tr></tfoot>}
    </table></div>
  );
}

// Today (what has to go, what went, what is left) and all time, per step, for the whole campaign or one sector. Refreshes every minute.
export default function CampaignToday({ load }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [group, setGroup] = useState('all');
  const refresh = useCallback(async () => {
    try { setData(await load()); setError(''); } catch (e) { setError(e?.message || 'Today\'s numbers could not be loaded.'); }
  }, [load]);
  useEffect(() => {
    refresh();
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 60_000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!data) return <section className="st-panel"><header><h3>Today</h3></header><p className="st-body st-hint" style={{ margin: 0 }} role={error ? 'alert' : 'status'}>{error || 'Loading today\'s numbers'}</p></section>;
  const shown = group === 'all' || data.groups.some(g => g.key === group) ? group : 'all';
  const { lines, total } = byStep(data, shown);
  const groupName = data.groupName || 'Sector';
  return (
    <>
      <section className="st-panel">
        <header style={{ flexWrap: 'wrap', gap: 8 }}>
          <h3>Today · {DAY.format(new Date(`${data.today}T12:00:00+05:30`))}</h3>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            {data.groups.length > 1 && <select className="st-input" style={{ width: 'auto' }} aria-label={groupName} value={shown} onChange={e => setGroup(e.target.value)}>
              <option value="all">Every {groupName.toLowerCase()}</option>
              {data.groups.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
            </select>}
            <button type="button" className="st-btn sm" onClick={refresh}><RefreshCw size={14} />Refresh</button>
          </div>
        </header>
        {error && <p role="alert" className="st-alert" style={{ margin: 16 }}>{error}</p>}
        {lines.length ? <Table label="Today" head={['To send today', 'Sent', 'Pending', 'Bounced or failed']} lines={lines} total={total} cells={l => [l.toSend, l.sent, l.pending, l.failed]} />
          : <p className="st-body st-hint" style={{ margin: 0 }}>Nothing to send today.</p>}
        <p className="st-body st-hint" style={{ margin: 0 }}>{finishText(shown === 'all' ? data.finish : null, data.off) && (shown === 'all' ? finishText(data.finish, data.off) : `Pick "Every ${groupName.toLowerCase()}" for the finish time.`)}{data.hours ? ` Sending hours: ${data.hours}, India time.` : ''}</p>
      </section>
      <section className="st-panel">
        <header><h3>Overall</h3><p>All time{shown === 'all' ? '' : ` · ${data.groups.find(g => g.key === shown)?.label}`}</p></header>
        {lines.length ? <Table label="Overall" head={['Sent so far', 'Still to come', 'Replied after it', 'Bounced after it']} lines={lines} total={total} cells={l => [l.sentAll, l.toCome, l.replied, l.bounced]} />
          : <p className="st-body st-hint" style={{ margin: 0 }}>Nothing sent yet.</p>}
        <p className="st-body st-hint" style={{ margin: 0 }}>Still to come: people whose next email is this one{data.pool && (shown === 'all' || shown === 'healthcare') ? `, including ${data.pool.toLocaleString('en-IN')} Healthcare contacts still in the contact pool, who join the list in batches each working day` : ''}. Replied and bounced count each person once, at the last email they got before it.</p>
      </section>
    </>
  );
}
