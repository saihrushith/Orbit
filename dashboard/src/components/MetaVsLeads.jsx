import React from 'react';
import { CHAT_LOG_START } from '../lib/atsInsights';
import { DownloadButton, fullDay, nf, pct } from './LeadAnalytics';

// Analytics > "Meta vs our leads": what Meta reports next to the rows our lead tabs hold, per side and per day, with the reasons the numbers can show.
const pctOf = (a, b) => (b > 0 ? pct(a, b) : '–');
const hot = { background: 'rgba(217,119,6,.14)' };

function Reasons({ r }) {
  const items = [];
  if (r.chatsBeforeLog > 0) items.push(`${nf.format(r.chatsBeforeLog)} of Meta's chats were before ${fullDay(CHAT_LOG_START)}. Chats are only recorded from that day, so no lead tab can hold them.`);
  if (r.formDaysWithNone > 0) items.push(`On ${nf.format(r.formDaysWithNone)} days Meta reported ${nf.format(r.formsOnThoseDays)} form leads but no form row reached our tabs (the form delivery was not running, or had no access to those forms).`);
  items.push('Meta counts every chat an ad starts, repeat taps included; our tabs count people who reached the sheet. Some difference on chats is normal.');
  return <ul className="la-note" style={{ margin: '6px 0 10px 18px' }}>{items.map(t => <li key={t}>{t}</li>)}</ul>;
}

export default function MetaVsLeads({ results, failed, loading, period }) {
  if (loading && !results.some(r => r.rows.length)) return <div className="la-card"><p className="la-note" role="status">Loading the lead tabs…</p></div>;
  return (
    <>
      {failed.length > 0 && <div className="la-err" role="alert">These tabs could not be read, so their rows are missing below: {failed.join(', ')}</div>}
      {results.map((r) => (
        <section className="la-card" key={r.side} style={{ marginBottom: 12 }}>
          <h3>{r.side}: Meta against our lead tabs</h3>
          <p className="la-sub">{fullDay(r.rows[0]?.day || '')} – {fullDay(r.rows[r.rows.length - 1]?.day || '')} · every row of the {r.side} tabs, counted on the day it arrived (IST)</p>
          <div className="la-scroll">
            <table className="la-table">
              <thead><tr><th scope="col" className="l">&nbsp;</th><th scope="col">Meta reports</th><th scope="col">Our lead tabs</th><th scope="col">Missing</th><th scope="col">Our share</th></tr></thead>
              <tbody>
                <tr><td className="l">Chats</td><td>{nf.format(r.metaChats)}</td><td>{nf.format(r.tabChats)}</td><td>{nf.format(r.metaChats - r.tabChats)}</td><td>{pctOf(r.tabChats, r.metaChats)}</td></tr>
                <tr><td className="l">Form leads</td><td>{nf.format(r.metaForms)}</td><td>{nf.format(r.tabForms)}</td><td>{nf.format(r.metaForms - r.tabForms)}</td><td>{pctOf(r.tabForms, r.metaForms)}</td></tr>
                <tr><td className="l"><b>Total leads</b></td><td><b>{nf.format(r.metaTotal)}</b></td><td><b>{nf.format(r.tabTotal)}</b></td><td><b>{nf.format(r.gap)}</b></td><td><b>{pctOf(r.tabTotal, r.metaTotal)}</b></td></tr>
              </tbody>
            </table>
          </div>
          <div className="aa-sub">Why they differ</div>
          <Reasons r={r} />
          <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}>
            <DownloadButton name={`meta-vs-our-leads-${r.side.toLowerCase()}-${period}`} header={['Day', 'Meta chats', 'Our chat rows', 'Meta form leads', 'Our form rows', 'Meta total', 'Our total', 'Missing']}
              rows={r.rows.map(x => [x.day, x.metaChats, x.tabChats, x.metaForms, x.tabForms, x.metaTotal, x.tabTotal, x.gap])} label="Download day by day" />
          </div>
          <div className="la-scroll" style={{ maxHeight: 360 }}>
            <table className="la-table">
              <thead><tr><th scope="col" className="l">Day</th><th scope="col">Meta chats</th><th scope="col">Our chats</th><th scope="col">Meta forms</th><th scope="col">Our forms</th><th scope="col">Missing</th></tr></thead>
              <tbody>
                {r.rows.filter(x => x.metaTotal || x.tabTotal).map(x => (
                  <tr key={x.day} style={x.gap >= 10 ? hot : undefined}>
                    <td className="l">{fullDay(x.day)}</td><td>{nf.format(x.metaChats)}</td><td>{nf.format(x.tabChats)}</td><td>{nf.format(x.metaForms)}</td><td>{nf.format(x.tabForms)}</td><td>{nf.format(x.gap)}</td>
                  </tr>
                ))}
                {!r.rows.some(x => x.metaTotal || x.tabTotal) && <tr><td colSpan={6} className="l">Nothing in this period.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="la-note" style={{ marginTop: 6 }}>Days where Meta is ten or more leads ahead are shaded.</p>
        </section>
      ))}
    </>
  );
}
