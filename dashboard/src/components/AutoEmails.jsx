import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { autoMailOn, autoMailRetry, autoMailStats } from '../lib/atsClient';
import { useReportRange } from '../lib/useReportFeed';
import { formatIstTime } from '../lib/phoneCopy';
import { DownloadButton, STYLE, Tile, nf } from './LeadAnalytics';

// The automatic first-contact emails to the Migration leads (api/_lib/autoMail.js): is it on, what is waiting, what was sent in the picked days, and what came back
// (replies, bounces, automatic replies, read from the mailbox by the n8n inbox workflow).
// Shown in Deeksha's email dashboard (with the on/off switch) and in the Analytics portal.
const STATUS = { sent: 'Sent', failed: 'Failed' };
const KIND = { inbox: 'Reply', bounced: 'Bounced', auto_reply: 'Automatic reply' };

function Breakdown({ title, rows, name }) {
  return (
    <section className="la-card">
      <h3>{title}</h3>
      <div className="la-scroll">
        <table className="la-table aa-table">
          <thead><tr><th scope="col" className="l">{title.replace(/^By /, '')}</th><th scope="col">Emails</th></tr></thead>
          <tbody>
            {rows.slice(0, 15).map(r => <tr key={r.name}><td className="l" title={r.name}>{r.name}</td><td>{nf.format(r.count)}</td></tr>)}
            {!rows.length && <tr><td colSpan={2} className="l">Nothing in this period.</td></tr>}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && <div className="la-dlrow"><DownloadButton name={name} header={[title.replace(/^By /, ''), 'Emails']} rows={rows.map(r => [r.name, r.count])} /></div>}
    </section>
  );
}

export default function AutoEmails({ range = null, canControl = false }) {
  const own = useReportRange();
  const { today, from, to, setFrom, setTo, valid } = range || own;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!valid) return;
    setError('');
    try { setData(await autoMailStats(from, to)); } catch (e) { setError(e?.message || 'Could not load the emails.'); }
  }, [from, to, valid]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError(e?.message || 'That did not work.'); }
    setBusy(false);
  };
  const cfg = data?.config;
  const t = data?.totals;
  const rp = data?.replies;

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0 }}>
      <style>{STYLE}</style>
      <div className="la-head">
        <div>
          <h2>First emails</h2>
          <p>Every Migration lead with an email address gets one email from the sales team&apos;s drafts, chosen by Position. All days are India time.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: 13 }}>Start <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-label="Start date" /></label>
          <label style={{ fontSize: 13 }}>End <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-label="End date" /></label>
          <button type="button" className="la-btn" onClick={load} aria-label="Refresh"><RefreshCw size={14} aria-hidden="true" />Refresh</button>
        </div>
      </div>
      {error && <div className="la-err" role="alert">{error}</div>}
      {!valid && <div className="la-card"><p className="la-note" role="status">Pick a start date that is not after the end date, and no day in the future.</p></div>}
      {valid && !data && !error && <div className="la-card"><p className="la-note" role="status">Loading…</p></div>}
      {data && (
        <>
          <section className="la-card" style={{ marginBottom: 12, display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <div>
              <h3>{!cfg.setUp ? 'Not set up yet' : cfg.on ? 'Sending' : 'Paused'}</h3>
              <p className="la-sub" style={{ margin: 0 }}>One email every 1 to 2 minutes. New leads go out at once, at any hour. The leads already in the ATS go out newest first, up to {nf.format(cfg.perDay)} a day between {cfg.from} and {cfg.to} IST.</p>
            </div>
            {canControl && cfg.setUp && (
              <button type="button" className="la-btn" disabled={busy} onClick={() => act(() => autoMailOn(!cfg.on))}>{cfg.on ? 'Pause sending' : 'Start sending'}</button>
            )}
          </section>
          <div className="la-grid">
            <Tile label="Sent today" value={t.sentToday} />
            <Tile label="Sent in this period" value={t.sentInRange}><span className="la-note">{nf.format(t.sentAll)} sent in total</span></Tile>
            <Tile label="New leads waiting" value={t.queuedNew}><span className="la-note">sent at once</span></Tile>
            <Tile label="Backlog waiting" value={t.queuedBacklog}><span className="la-note">{t.skipped ? `${nf.format(t.skipped)} skipped (already emailed or not eligible)` : 'leads already in the ATS'}</span></Tile>
            <Tile label="People who replied" value={rp.people}><span className="la-note">{nf.format(rp.messages)} message{rp.messages === 1 ? '' : 's'}{t.sentInRange ? ` · ${Math.round((rp.people / t.sentInRange) * 1000) / 10}% of the ${nf.format(t.sentInRange)} sent` : ''}</span></Tile>
            <Tile label="Bounced" value={rp.bounced}><span className="la-note">{nf.format(rp.automatic)} automatic repl{rp.automatic === 1 ? 'y' : 'ies'}</span></Tile>
            <Tile label="Failed" value={t.failed}>
              {t.failed > 0 && canControl && <button type="button" className="la-btn la-dl" disabled={busy} onClick={() => act(autoMailRetry)}>Try the failed ones again</button>}
            </Tile>
          </div>
          <section className="la-card" style={{ marginBottom: 12 }}>
            <h3>Emails per day</h3>
            <div className="la-scroll">
              <table className="la-table aa-table">
                <thead><tr><th scope="col" className="l">Day</th><th scope="col">Sent</th><th scope="col">Failed</th></tr></thead>
                <tbody>
                  {data.daily.map(d => <tr key={d.day}><td className="l">{d.day}</td><td>{nf.format(d.sent)}</td><td>{nf.format(d.failed)}</td></tr>)}
                  {!data.daily.length && <tr><td colSpan={3} className="l">No emails in this period.</td></tr>}
                </tbody>
              </table>
            </div>
            {data.daily.length > 0 && <div className="la-dlrow"><DownloadButton name={`first-emails-per-day-${from}_to_${to}`} header={['Day', 'Sent', 'Failed']} rows={data.daily.map(d => [d.day, d.sent, d.failed])} /></div>}
          </section>
          <div className="la-grid wide">
            <Breakdown title="By reply type" rows={rp.byClass} name={`first-emails-replies-by-type-${from}_to_${to}`} />
            <Breakdown title="By position" rows={data.byPosition} name={`first-emails-by-position-${from}_to_${to}`} />
            <Breakdown title="By draft" rows={data.byTemplate} name={`first-emails-by-draft-${from}_to_${to}`} />
            <Breakdown title="By reference" rows={data.byReference} name={`first-emails-by-reference-${from}_to_${to}`} />
          </div>
          <section className="la-card" style={{ marginTop: 12 }}>
            <h3>Latest replies</h3>
            <p className="la-sub">Mail that came back from the people we emailed, newest first{rp.otherInbound > 0 ? `. ${nf.format(rp.otherInbound)} other incoming message${rp.otherInbound === 1 ? '' : 's'} in this period are in the mailbox Inbox` : ''}.</p>
            <div className="la-scroll">
              <table className="la-table aa-table">
                <thead><tr>{['When', 'Lead', 'From', 'Kind', 'Type', 'Subject', 'What they wrote'].map(h => <th key={h} scope="col" className="l">{h}</th>)}</tr></thead>
                <tbody>
                  {rp.latest.map(r => (
                    <tr key={r.id}>
                      <td className="l">{formatIstTime(r.at)}</td><td className="l">{r.name || `Lead ${r.lead_id}`}</td><td className="l">{r.from}</td><td className="l">{KIND[r.folder] || r.folder}</td><td className="l">{r.cls}</td><td className="l" title={r.subject}>{r.subject}</td><td className="l" title={r.snippet}>{r.snippet || '–'}</td>
                    </tr>
                  ))}
                  {!rp.latest.length && <tr><td colSpan={7} className="l">No replies in this period.</td></tr>}
                </tbody>
              </table>
            </div>
            {rp.latest.length > 0 && <div className="la-dlrow"><DownloadButton name={`first-emails-replies-${from}_to_${to}`} header={['When', 'Lead', 'From', 'Kind', 'Type', 'Subject', 'What they wrote']} rows={rp.latest.map(r => [formatIstTime(r.at), r.name, r.from, KIND[r.folder] || r.folder, r.cls, r.subject, r.snippet])} /></div>}
          </section>
          <section className="la-card" style={{ marginTop: 12 }}>
            <h3>Latest emails</h3>
            <p className="la-sub">The latest 200 of this period.</p>
            <div className="la-scroll">
              <table className="la-table aa-table">
                <thead><tr>{['When', 'Lead', 'Email', 'Position', 'Draft', 'Result'].map((h, i) => <th key={h} scope="col" className={i === 5 ? undefined : 'l'}>{h}</th>)}</tr></thead>
                <tbody>
                  {data.recent.map(r => (
                    <tr key={r.lead_id}>
                      <td className="l">{formatIstTime(r.at)}</td><td className="l">{r.name || `Lead ${r.lead_id}`}</td><td className="l">{r.email}</td><td className="l">{r.position || '–'}</td><td className="l">{r.template_id || '–'}</td>
                      <td title={r.error || ''}>{STATUS[r.status]}{r.error ? `: ${r.error}` : ''}</td>
                    </tr>
                  ))}
                  {!data.recent.length && <tr><td colSpan={6} className="l">No emails in this period.</td></tr>}
                </tbody>
              </table>
            </div>
            {data.recent.length > 0 && <div className="la-dlrow"><DownloadButton name={`first-emails-${from}_to_${to}`} header={['When', 'Lead', 'Email', 'Position', 'Reference', 'Draft', 'Subject', 'Result']} rows={data.recent.map(r => [formatIstTime(r.at), r.name, r.email, r.position || '', r.reference || '', r.template_id || '', r.subject || '', `${STATUS[r.status]}${r.error ? `: ${r.error}` : ''}`])} /></div>}
          </section>
        </>
      )}
    </div>
  );
}
