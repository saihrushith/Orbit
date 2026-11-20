import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, istToday, scheduleOf, sheetDateTime, socialStage } from '../../lib/content';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthName = (m) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
const shiftMonth = (m, n) => { const d = new Date(`${m}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

// Posts that are queued or went out, and blogs that went live, on the day they happened or are due (India time).
export default function CalendarView({ social, blogs, onOpenSocial, onOpenBlog }) {
  const today = istToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const events = useMemo(() => {
    const by = new Map();
    const add = (day, ev) => { if (day) by.set(day, [...(by.get(day) || []), ev]); };
    for (const r of social.rows) {
      if (r.Status === 'Post' || r.Status === 'Scheduled') { const at = scheduleOf(r); add(at?.day || today, { label: `${at?.time || 'Next'} ${r.Title}`, kind: '', open: () => onOpenSocial(r.row) }); }
      else if (socialStage(r.Status).group === 'posted') { const d = sheetDateTime(r['Posted at']); add(d?.day, { label: `${d?.time || ''} ${r.Title}`.trim(), kind: 'good', open: () => onOpenSocial(r.row) }); }
    }
    for (const r of blogs.rows) if (r.Status === 'Scheduled') { const at = scheduleOf(r); add(at?.day, { label: `${at?.time || ''} ${r.Title}`.trim(), kind: '', open: () => onOpenBlog(r.row) }); } else if (r.Status === 'Published') { const d = sheetDateTime(r['Updated at (IST)']); add(d?.day, { label: r.Title, kind: 'blog', open: () => onOpenBlog(r.row) }); }
    return by;
  }, [social.rows, blogs.rows, today, onOpenSocial, onOpenBlog]);

  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(first, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const rows = cells.slice(35).every(d => !d.startsWith(month)) ? cells.slice(0, 35) : cells;

  return (
    <>
      <div className="cx-tools">
        <button type="button" className="st-btn icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft size={16} /></button>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 500, minWidth: 140, textAlign: 'center' }}>{monthName(month)}</h2>
        <button type="button" className="st-btn icon" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight size={16} /></button>
        <button type="button" className="st-btn ghost" onClick={() => setMonth(today.slice(0, 7))}>Today</button>
        <span className="grow" />
        <span className="st-muted" style={{ fontSize: 12 }}>Blue: queued to post · Green: posted · Grey: blog published · India time</span>
      </div>
      <div className="cx-cal" role="grid" aria-label={monthName(month)}>
        {WEEK.map(w => <div key={w} className="h" role="columnheader">{w}</div>)}
        {rows.map(day => {
          const list = events.get(day) || [];
          return (
            <div key={day} className={`cx-day${day.startsWith(month) ? '' : ' off'}${day === today ? ' today' : ''}`} role="gridcell">
              <span className="d">{Number(day.slice(8))}</span>
              {list.slice(0, 3).map((e, i) => <button key={i} type="button" className={`cx-ev ${e.kind}`} onClick={e.open} title={e.label}>{e.label}</button>)}
              {list.length > 3 && <span className="st-muted">+{list.length - 3} more</span>}
            </div>
          );
        })}
      </div>
    </>
  );
}
