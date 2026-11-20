import React, { useMemo } from 'react';
import { FileText, Image as ImageIcon, PenLine } from 'lucide-react';
import { activityByDay, blogStage, driveFileId, istToday, scheduleOf, sheetDateTime, socialStage } from '../../lib/content';
import { StageTag, dayShort, nf } from './contentUi';

const when = (text) => { const d = sheetDateTime(text); return d ? `${dayShort(d.day)}${d.time ? `, ${d.time}` : ''}` : ''; };
const Strip = ({ items }) => (
  <dl className="st-strip">
    {items.map(([label, value, note, dot]) => <div key={label}><dt>{dot && <i className={`st-dot ${dot}`} />}{label}</dt><dd>{value}{note && <small>{note}</small>}</dd></div>)}
  </dl>
);

// The first screen: what needs you, what is coming up and how busy the automations were. Everything is counted from the two sheets.
export default function OverviewView({ social, blogs, go, onOpenSocial, onOpenBlog }) {
  const today = istToday();
  const s = social.rows; const b = blogs.rows;
  const data = useMemo(() => {
    const sg = (r) => socialStage(r.Status).group;
    const bg = (r) => blogStage(r.Status).group;
    const needs = [
      ...s.filter(r => ['review', 'problem'].includes(sg(r))).map(item => ({ kind: 'social', item, stage: socialStage(item.Status), at: item['Last updated'] })),
      ...b.filter(r => ['review', 'problem'].includes(bg(r))).map(item => ({ kind: 'blog', item, stage: blogStage(item.Status), at: item['Updated at (IST)'] }))
    ];
    const queued = [...s, ...b].filter(r => r.Status === 'Post' || r.Status === 'Scheduled');
    const comingUp = queued.map(item => ({ item, at: scheduleOf(item) })).sort((x, y) => `${x.at?.day || ''}${x.at?.time || ''}`.localeCompare(`${y.at?.day || ''}${y.at?.time || ''}`));
    const latest = [
      ...s.map(item => ({ kind: 'social', item, stage: socialStage(item.Status), at: item['Last updated'] })),
      ...b.map(item => ({ kind: 'blog', item, stage: blogStage(item.Status), at: item['Updated at (IST)'] }))
    ].filter(x => sheetDateTime(x.at)).sort((x, y) => { const a = sheetDateTime(x.at); const c = sheetDateTime(y.at); return `${c.day}${c.time}`.localeCompare(`${a.day}${a.time}`); }).slice(0, 6);
    return {
      needs, comingUp, latest,
      review: s.filter(r => sg(r) === 'review').length + b.filter(r => bg(r) === 'review').length,
      making: s.filter(r => sg(r) === 'making').length + b.filter(r => bg(r) === 'making').length,
      live: s.filter(r => sg(r) === 'posted').length + b.filter(r => bg(r) === 'posted').length,
      problems: s.filter(r => sg(r) === 'problem').length + b.filter(r => bg(r) === 'problem').length,
      imagesToday: s.filter(r => (sheetDateTime(r['Last updated'])?.day === today) && driveFileId(r['Image link']) && ['review', 'posting', 'posted'].includes(sg(r))).length
    };
  }, [s, b, today]);
  const days = useMemo(() => activityByDay(s, b, today, 14), [s, b, today]);
  const top = Math.max(1, ...days.map(d => d.n));
  const todayN = days[days.length - 1].n;

  const open = (x) => (x.kind === 'social' ? onOpenSocial(x.item.row) : onOpenBlog(x.item.row));
  const Row = ({ x, sub }) => (
    <button type="button" className="mm-mail" onClick={() => open(x)}>
      <span className="st-avatar sm" aria-hidden="true">{x.kind === 'social' ? <ImageIcon size={14} /> : <FileText size={14} />}</span>
      <span><b style={{ fontWeight: 500 }}>{x.item.Title}</b> <span className="st-muted">{x.kind === 'social' ? 'Social post' : 'Blog'}</span></span>
      <span className="mm-when">{sub || when(x.at)}</span>
      <span className="mm-sub"><StageTag stage={x.stage} /></span>
    </button>
  );

  return (
    <>
      <section className="st-hero" aria-label="Today">
        <div className="st-hero-main">
          <h2>Today</h2>
          <p>{nf.format(data.review)} {data.review === 1 ? 'item needs' : 'items need'} your approval · {nf.format(data.live)} live in total</p>
          <div className="st-row">
            <button type="button" className="st-btn primary" onClick={() => go('social', 'new')}><PenLine size={16} />New post</button>
            <button type="button" className="st-btn" onClick={() => go('blogs', 'new')}>New blog</button>
          </div>
        </div>
        <div className="st-hero-chart">
          <h3>What the automations did in the last 14 days</h3>
          <div className="st-cols">{days.map(d => <div key={d.day} className={d.day === today ? 'today' : ''} title={`${dayShort(d.day)}: ${d.n}`}><b>{d.n || ''}</b><i style={{ height: `${Math.max(3, (d.n / top) * 100)}%` }} /><em>{d.day.slice(8)}</em></div>)}</div>
          <span className="st-hint" style={{ margin: 0, opacity: .8 }}>{todayN} {todayN === 1 ? 'change' : 'changes'} today</span>
        </div>
      </section>
      <Strip items={[
        ['Need you', nf.format(data.review), 'to review or approve', 'blue'],
        ['In the making', nf.format(data.making), 'images and blogs', 'amber'],
        ['Live', nf.format(data.live), 'posted or published', 'green'],
        ['Problems', nf.format(data.problems), data.problems ? 'nothing was retried' : null, 'red'],
        ['Images today', nf.format(data.imagesToday), 'each one costs money', 'taupe']
      ]} />
      <section className="st-panel">
        <header><h3>Needs you</h3><p>Posts to approve and anything that stopped</p></header>
        {data.needs.length ? data.needs.slice(0, 8).map(x => <Row key={`${x.kind}${x.item.row}`} x={x} />) : <p className="st-hint" style={{ padding: 16, margin: 0 }}>Nothing is waiting for you.</p>}
      </section>
      <section className="st-panel">
        <header><h3>Coming up</h3><p>Posts queued to go out</p></header>
        {data.comingUp.length ? data.comingUp.map(({ item, at }) => <Row key={item.row} x={{ kind: 'social', item, stage: socialStage(item.Status) }} sub={at ? when(item['Post at (IST)']) : 'Next check'} />) : <p className="st-hint" style={{ padding: 16, margin: 0 }}>No posts are queued.</p>}
      </section>
      <section className="st-panel">
        <header><h3>Latest activity</h3><p>The most recent changes in either sheet</p></header>
        {data.latest.length ? data.latest.map(x => <Row key={`${x.kind}${x.item.row}`} x={x} />) : <p className="st-hint" style={{ padding: 16, margin: 0 }}>Nothing yet.</p>}
      </section>
    </>
  );
}
