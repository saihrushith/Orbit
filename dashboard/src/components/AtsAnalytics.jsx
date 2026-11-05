import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, Filter, RefreshCw, X } from 'lucide-react';
import { downloadCsv, downloadSections } from '../lib/download';
import { getAtsVersion, loadAts } from '../lib/atsClient';
import { getDb } from '../lib/dbClient';
import { fetchEmailLeads, fetchEmailMessagesForAnalytics } from '../lib/emailClient';
import { computeDailyBatches, computeEmailKpis } from '../lib/emailAnalytics';
import {
  PRESETS, addDays, bucketedSeries, bucketsFor, change, countBy, previousRange, rangeFor, todayInIst, topWithOther
} from '../lib/leadAnalytics';
import {
  ATS_FILTERS, COMMENT_GROUPS, applyAtsFilters, atsInRange, compareMetaToAts, costPerAtsLead, reconcileMetaToAts, unmatchedHealthcareForms, filterOptions, groupMeta, metaInRange, recruitmentRoleOfPosition, summarizeAts, sumSeries,
  toAtsRecords, toMetaRecords, totalsOf
} from '../lib/atsInsights';
import { BarList, DownloadButton, STYLE, StackedBars, Tile, fullDay, nf, pct } from './LeadAnalytics';

// The Analytics tab of the ATS dashboard: ATS leads (with the sheet's kind of column filters), Meta ads spend and results,
// and email marketing, all for one date range. Everything is read from Orbit DB, so it moves with the data.

const EXTRA_STYLE = `
.aa-sections{display:flex;gap:4px;margin:0 0 10px;flex-wrap:wrap}
.aa-pop{position:absolute;z-index:6;top:calc(100% + 4px);left:0;min-width:240px;max-width:320px;background:var(--la-surface);border:1px solid var(--la-border);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.16);padding:8px}
.aa-opts{max-height:260px;overflow:auto;margin-top:6px}.aa-opt{display:flex;gap:8px;align-items:center;padding:4px 6px;font-size:13px;border-radius:6px;cursor:pointer}
.aa-opt:hover{background:var(--la-grid)}.aa-opt span.n{margin-left:auto;color:var(--la-muted);font-variant-numeric:tabular-nums}
.aa-ms{position:relative}.aa-ms .la-btn{max-width:230px}.aa-ms .la-btn b{background:var(--la-accent);color:#fff;border-radius:10px;padding:0 6px;font-size:11px}
.aa-filters{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px;padding:10px;border:1px solid var(--la-border);border-radius:10px;background:var(--la-surface)}
.aa-table td.l,.aa-table th.l{text-align:left}
.aa-sub{margin:14px 0 6px;font-size:13px;font-weight:700;color:var(--la-ink2)}
`;
const SECTIONS = [['overview', 'Overview'], ['ats', 'ATS leads'], ['meta', 'Meta ads'], ['email', 'Email marketing']];
const GROUP_COLORS = { 'Marketing Leads': 'var(--la-s1)', 'Migration Leads': 'var(--la-s2)', Organic: 'var(--la-s3)', 'Other sources': 'var(--la-s4)' };
const GROUPS = Object.keys(GROUP_COLORS);
const SIDE_COLORS = { Healthcare: 'var(--la-s1)', Migration: 'var(--la-s2)', 'Boost / other': 'var(--la-s4)' };
const SIDES = Object.keys(SIDE_COLORS);
const MAIL_COLORS = { 'First emails': 'var(--la-s1)', 'Follow-ups': 'var(--la-s3)' };
const COMPARE_COLORS = { 'Meta leads': 'var(--la-s1)', 'ATS leads (from Meta)': 'var(--la-s2)' };
// An ATS lead that came from a Meta ad and passes the Meta tab's side and campaign filters.
const isMetaPick = (r, sides, campaigns) => r.fromMeta && (!sides.length || sides.includes(r.side)) && (!campaigns.length || campaigns.includes(r.campaign));
const rupees = (v) => (v === null || v === undefined ? '–' : `₹${nf.format(Math.round(v))}`);
const rupees2 = (v) => (v === null || v === undefined ? '–' : `₹${nf.format(Math.round(v * 100) / 100)}`);
const PAGE = 1000;
const META_DAYS = 400;

async function fetchMeta() {
  const db = getDb();
  if (!db) return [];
  const since = addDays(todayInIst(), -META_DAYS);
  const rows = [];
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await db.from('meta_ad_insights')
      .select('day,ad_id,ad_name,adset_name,campaign_name,spend,impressions,reach,clicks,chats,form_leads')
      .gte('day', since).order('day', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

// Who came from a Meta ad, by the last 9 digits of the phone: the WhatsApp bot's ad-click contacts (raw_data, with the ad headline)
// and the Meta instant-form leads (meta_leads, with the campaign).
async function readPhoneMap(table, phoneCol, campaignCol, organicCol, sourceCol) {
  const db = getDb();
  const map = {};
  for (let from = 0; from < 40 * PAGE; from += PAGE) {
    const { data, error } = await db.from(table).select([phoneCol, campaignCol, organicCol, sourceCol].filter(Boolean).join(',')).order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data) {
      const d = String(r[phoneCol] || '').replace(/\D/g, '');
      const c = String(r[campaignCol] || '').trim();
      if (d && c && !/permission|facebook\.com\/business/i.test(c) && !/^true$/i.test(String(r[organicCol] || ''))) map[d.slice(-9)] = c;
    }
    if (data.length < PAGE) break;
  }
  return map;
}
// Meta's click-to-WhatsApp ads open the chat with a ready-made message (English, Indonesian, Filipino). People whose first message is one of
// them came from an ad, even when the bot saved them as Organic/Direct without a campaign.
const AD_TEMPLATES = ['hello! can i get more info on%', 'hi, i_d like to check my eligibility%', 'halo! bisakah saya mendapatkan info%', 'hello! pwede ba ako makakuha%'];
async function readTemplatePhones() {
  const db = getDb();
  const map = {};
  await Promise.all(AD_TEMPLATES.map(async (pattern) => {
    for (let from = 0; from < 40 * PAGE; from += PAGE) {
      const { data, error } = await db.from('messages').select('sender_phone').eq('sender_type', 'candidate').ilike('body', pattern).order('id', { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data) { const d = String(r.sender_phone || '').replace(/\D/g, ''); if (d) map[d.slice(-9)] = true; }
      if (data.length < PAGE) break;
    }
  }));
  return map;
}
async function fetchAdContacts() {
  if (!getDb()) return { raw: {}, forms: {}, templates: {} };
  const [raw, forms, templates] = await Promise.all([readPhoneMap('raw_data', 'Phone', 'Campaign'), readPhoneMap('meta_leads', 'phone_number', 'campaign_name', 'is_organic').catch(() => ({})), readTemplatePhones().catch(() => ({}))]);
  return { raw, forms, templates };
}

// New chats on the healthcare WhatsApp number: distinct phones (last 9 digits) whose chat started on an IST day of the range.
const HEALTHCARE_NUMBER_ID = '1332437583293252';
async function fetchNewChats(from, to) {
  const db = getDb();
  if (!db) return null;
  const phones = new Set();
  for (let off = 0; off < 20 * PAGE; off += PAGE) {
    const { data, error } = await db.from('conversations').select('phone')
      .eq('business_phone_number_id', HEALTHCARE_NUMBER_ID)
      .gte('created_at', `${from}T00:00:00+05:30`).lte('created_at', `${to}T23:59:59.999+05:30`)
      .order('id', { ascending: true }).range(off, off + PAGE - 1);
    if (error) throw error;
    for (const r of data) { const d = String(r.phone || '').replace(/\D/g, ''); if (d) phones.add(d.slice(-9)); }
    if (data.length < PAGE) break;
  }
  return phones.size;
}

function Change({ cur, prev, money = false }) {
  const c = change(cur, prev);
  if (c.direction === 'flat') return <span className="la-note">no change vs previous period</span>;
  if (c.direction === 'new') return <span className="la-note">nothing in the previous period</span>;
  return <span className={`la-delta ${c.direction}`}>{c.pct > 0 ? '▲' : '▼'} {Math.abs(c.pct)}% <span className="la-note">vs {money ? rupees(prev) : nf.format(prev)}</span></span>;
}

// A filter that picks several values, like the column filters of the sheet.
function MultiSelect({ label, options, selected, onChange }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const chosen = new Set(selected || []);
  const shown = options.filter(o => o.value.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (v) => { const next = new Set(chosen); if (next.has(v)) next.delete(v); else next.add(v); onChange([...next]); };
  return (
    <div className="aa-ms" ref={box}>
      <button type="button" className="la-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        {label}{chosen.size > 0 && <b>{chosen.size}</b>}<ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="aa-pop" role="dialog" aria-label={`${label} filter`}>
          <input type="search" placeholder={`Search ${label.toLowerCase()}`} value={q} onChange={e => setQ(e.target.value)} style={{ width: '100%' }} aria-label={`Search ${label}`} />
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <button type="button" className="la-btn" onClick={() => onChange(shown.map(o => o.value))}>Select shown</button>
            <button type="button" className="la-btn" onClick={() => onChange([])}>Clear</button>
          </div>
          <div className="aa-opts">
            {shown.map(o => (
              <label className="aa-opt" key={o.value}>
                <input type="checkbox" checked={chosen.has(o.value)} onChange={() => toggle(o.value)} />
                <span title={o.value}>{o.value.length > 34 ? `${o.value.slice(0, 33)}…` : o.value}</span><span className="n">{nf.format(o.count)}</span>
              </label>
            ))}
            {!shown.length && <p className="la-note" style={{ padding: 6 }}>No values.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function ErrorNote({ message, what, onRetry }) {
  if (!message) return null;
  return <div className="la-err" role="alert">{what} could not be loaded: {message} <button type="button" className="la-btn" onClick={onRetry}>Try again</button></div>;
}

// A table of figures. With a name it also offers the same table as a CSV file.
function MetricTable({ rows, columns, name }) {
  return (
    <>
      {name && <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 6 }}><DownloadButton name={name} header={columns.map(c => c.label)} rows={rows.map(r => columns.map(c => { const v = c.cell(r); return typeof v === 'string' || typeof v === 'number' ? v : String(v ?? ''); }))} /></div>}
    <div className="la-scroll">
      <table className="la-table aa-table">
        <thead><tr>{columns.map(c => <th key={c.label} scope="col" className={c.left ? 'l' : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={r.key ?? i}>{columns.map(c => <td key={c.label} className={c.left ? 'l' : undefined}>{c.cell(r)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={columns.length} className="l">Nothing in this period.</td></tr>}
        </tbody>
      </table>
    </div>
    </>
  );
}

// The headline numbers of a section as a two-column CSV (Measure, Value).
function SectionDownload({ name, rows }) {
  return <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 8 }}><DownloadButton name={name} header={['Measure', 'Value']} rows={rows} label="Download these numbers" /></div>;
}

const metaColumns = (firstLabel, total) => [
  { label: firstLabel, left: true, cell: r => r.key },
  { label: 'Spend', cell: r => rupees(r.spend) },
  { label: 'Share', cell: r => pct(r.spend, total) },
  { label: 'Impressions', cell: r => nf.format(r.impressions) },
  { label: 'Clicks', cell: r => nf.format(r.clicks) },
  { label: 'CTR', cell: r => (r.ctr === null ? '–' : `${r.ctr.toFixed(2)}%`) },
  { label: 'CPC', cell: r => rupees2(r.cpc) },
  { label: 'Leads', cell: r => nf.format(r.leads) },
  { label: 'Cost per lead', cell: r => rupees(r.cpl) }
];

// The Overview cards: what each position cost and how many leads it brought (Meta ads), with a total row.
const positionColumns = (firstLabel) => [
  { label: firstLabel, left: true, cell: r => r.key },
  { label: 'Spent', cell: r => rupees(r.spend) },
  { label: 'Leads', cell: r => nf.format(r.leads) },
  { label: 'Cost per lead', cell: r => rupees(r.cpl) }
];
const recruitmentColumns = [
  { label: 'Position', left: true, cell: r => r.key },
  { label: 'Spent', cell: r => rupees(r.spend) },
  { label: 'Ad leads (Meta chats)', cell: r => nf.format(r.leads) },
  { label: 'ATS leads', cell: r => (r.ats === undefined ? '–' : nf.format(r.ats)) },
  { label: 'Cost per ad lead', cell: r => rupees(r.cpl) }
];
const RECRUITMENT_POSITIONS = ['Radiographer', 'Sonographer', 'OT', 'Podiatrist', 'Speech Pathologist'];
const withTotal = (rows, total) => (rows.length ? [...rows, { key: 'Total', ...total }] : rows);

export default function AtsAnalytics() {
  const [ats, setAts] = useState(null);
  const [meta, setMeta] = useState(null);
  const [mail, setMail] = useState(null);
  const [mailLeads, setMailLeads] = useState([]);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState(null);
  const [today, setToday] = useState(() => todayInIst());
  const [section, setSection] = useState('overview');
  const [preset, setPreset] = useState('last7');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [compare, setCompare] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState({});
  const [metaSide, setMetaSide] = useState([]);
  const [metaCampaign, setMetaCampaign] = useState([]);
  const [newChats, setNewChats] = useState(null);
  const [adContacts, setAdContacts] = useState({ raw: {}, forms: {}, templates: {} });
  const version = useRef(null);

  const fail = (key, e) => setErrors(prev => ({ ...prev, [key]: e?.message || 'Could not load.' }));
  const clear = (key) => setErrors(prev => { if (!(key in prev)) return prev; const { [key]: _gone, ...rest } = prev; return rest; });

  const loadAtsRows = useCallback(async () => {
    try {
      const res = await loadAts('ats');
      setAts(res.rows || []);
      version.current = res.version ?? null;
      clear('ats');
    } catch (e) { fail('ats', e); }
  }, []);
  const loadOthers = useCallback(async () => {
    await Promise.all([
      fetchMeta().then(rows => { setMeta(rows); clear('meta'); }).catch(e => fail('meta', e)),
      fetchAdContacts().then(setAdContacts).catch(() => { /* leads are then recognised from their comments only */ }),
      Promise.all([fetchEmailMessagesForAnalytics(), fetchEmailLeads().catch(() => [])]).then(([m, l]) => { setMail(m); setMailLeads(l); clear('mail'); }).catch(e => fail('mail', e))
    ]);
  }, []);
  const loadAll = useCallback(async () => {
    await Promise.all([loadAtsRows(), loadOthers()]);
    setLoadedAt(new Date());
    setLoading(false);
  }, [loadAtsRows, loadOthers]);

  const refresh = useCallback(() => { setLoading(true); loadAll(); }, [loadAll]);
  useEffect(() => { loadAll(); }, [loadAll]);
  // ATS changes show up within a minute; ad and email numbers are re-read every 2 minutes; "today" rolls over at midnight IST.
  useEffect(() => {
    const t = setInterval(async () => {
      setToday(todayInIst());
      try {
        const v = (await getAtsVersion('ats')).version;
        if (version.current !== null && v !== version.current) loadAtsRows();
      } catch { /* the next tick tries again */ }
    }, 60000);
    const o = setInterval(loadOthers, 2 * 60000);
    return () => { clearInterval(t); clearInterval(o); };
  }, [loadAtsRows, loadOthers]);

  const atsAll = useMemo(() => toAtsRecords(ats, adContacts), [ats, adContacts]);
  const metaAll = useMemo(() => toMetaRecords(meta), [meta]);
  const earliest = useMemo(() => {
    const dates = [...atsAll.map(r => r.date), ...metaAll.map(r => r.date)].filter(Boolean);
    return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  }, [atsAll, metaAll]);
  const range = useMemo(() => rangeFor(preset, today, { custom, earliest }), [preset, today, custom, earliest]);
  const prev = useMemo(() => previousRange(range), [range]);
  useEffect(() => {
    let live = true;
    setNewChats(null);
    fetchNewChats(range.from, range.to).then(n => { if (live) setNewChats(n); }).catch(() => { if (live) setNewChats(null); });
    return () => { live = false; };
  }, [range.from, range.to]);
  const buckets = useMemo(() => bucketsFor(range), [range]);

  const atsFiltered = useMemo(() => applyAtsFilters(atsAll, selected), [atsAll, selected]);
  const atsIn = useMemo(() => atsInRange(atsFiltered, range), [atsFiltered, range]);
  const atsPrev = useMemo(() => atsInRange(atsFiltered, prev), [atsFiltered, prev]);
  const atsSum = useMemo(() => summarizeAts(atsIn), [atsIn]);
  const atsPrevSum = useMemo(() => summarizeAts(atsPrev), [atsPrev]);
  const options = useMemo(() => Object.fromEntries(ATS_FILTERS.map(f => [f.key, filterOptions(applyAtsFilters(atsInRange(atsAll, range), selected, f.key), f.key)])), [atsAll, range, selected]);
  const filterCount = Object.values(selected).reduce((n, v) => n + (v?.length ? 1 : 0), 0);

  const metaFiltered = useMemo(() => metaAll.filter(r => (!metaSide.length || metaSide.includes(r.side)) && (!metaCampaign.length || metaCampaign.includes(r.campaign))), [metaAll, metaSide, metaCampaign]);
  const metaIn = useMemo(() => metaInRange(metaFiltered, range), [metaFiltered, range]);
  const metaPrev = useMemo(() => metaInRange(metaFiltered, prev), [metaFiltered, prev]);
  const metaTotals = useMemo(() => totalsOf(metaIn), [metaIn]);
  const metaPrevTotals = useMemo(() => totalsOf(metaPrev), [metaPrev]);
  const campaignOptions = useMemo(() => {
    const m = new Map();
    for (const r of metaInRange(metaAll, range)) m.set(r.campaign, (m.get(r.campaign) || 0) + 1);
    return [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  }, [metaAll, range]);
  const byCampaign = useMemo(() => groupMeta(metaIn, r => r.campaign), [metaIn]);
  const bySide = useMemo(() => groupMeta(metaIn, r => r.side), [metaIn]);
  const byRole = useMemo(() => groupMeta(metaIn.filter(r => r.side === 'Healthcare'), r => r.role), [metaIn]);
  // Every recruitment position is listed, even one with no spend in the period.
  const recruitmentRows = useMemo(() => {
    const none = totalsOf([]);
    const missing = RECRUITMENT_POSITIONS.filter(p => !byRole.some(b => b.key === p)).map(key => ({ key, ...none }));
    // ATS leads of the period (ATS filters apply) by the exact Position, any source, so a position with no ads still shows its ATS leads.
    const atsBy = new Map();
    for (const r of atsIn) { const role = recruitmentRoleOfPosition(r.position); if (role) atsBy.set(role, (atsBy.get(role) || 0) + 1); }
    const rows = [...byRole, ...missing].map(r => (RECRUITMENT_POSITIONS.includes(r.key) ? { ...r, ats: atsBy.get(r.key) || 0 } : r))
      .sort((a, b) => b.spend - a.spend || (b.ats || 0) - (a.ats || 0) || a.key.localeCompare(b.key));
    return withTotal(rows, { ...totalsOf(metaIn.filter(r => r.side === 'Healthcare')), ats: rows.reduce((s, r) => s + (r.ats || 0), 0) });
  }, [byRole, metaIn, atsIn]);
  // Healthcare chats from Meta that were new to us (a phone whose WhatsApp chat started in the period) and the ones that were not.
  const healthcareChats = recruitmentRows.find(r => r.key === 'Total')?.leads ?? 0;
  const repeatChats = newChats === null ? null : Math.max(0, healthcareChats - newChats);
  const migrationByVisa = useMemo(() => groupMeta(metaIn.filter(r => r.side === 'Migration'), r => r.campaign), [metaIn]);
  const migrationTotals = useMemo(() => totalsOf(metaIn.filter(r => r.side === 'Migration')), [metaIn]);
  const migrationRows = useMemo(() => withTotal(migrationByVisa, migrationTotals), [migrationByVisa, migrationTotals]);
  const metaChart = useMemo(() => sumSeries(metaIn, buckets, SIDES, r => r.date, r => r.side, r => r.spend), [metaIn, buckets]);
  // ATS leads that came from Meta ads (not website, organic, LinkedIn, sales team ...), narrowed by the Meta filters (side, campaign) so they compare with the ad numbers.
  const atsMetaIn = useMemo(() => atsIn.filter(r => isMetaPick(r, metaSide, metaCampaign)), [atsIn, metaSide, metaCampaign]);
  const atsMetaPrev = useMemo(() => atsPrev.filter(r => isMetaPick(r, metaSide, metaCampaign)), [atsPrev, metaSide, metaCampaign]);
  const cost = useMemo(() => costPerAtsLead(metaIn, atsMetaIn), [metaIn, atsMetaIn]);
  const compareRows = useMemo(() => compareMetaToAts(metaIn, atsMetaIn), [metaIn, atsMetaIn]);
  const compareTotal = useMemo(() => ({ key: 'Total', spend: metaTotals.spend, leads: metaTotals.leads, ats: atsMetaIn.length,
    chats: metaIn.reduce((t, r) => t + r.chats, 0), formLeads: metaIn.reduce((t, r) => t + r.formLeads, 0),
    atsWhatsapp: atsMetaIn.filter(r => r.channel === 'whatsapp').length, atsForm: atsMetaIn.filter(r => r.channel === 'form').length,
    cpl: metaTotals.cpl, costPerAts: atsMetaIn.length > 0 && metaTotals.spend > 0 ? metaTotals.spend / atsMetaIn.length : null }), [metaTotals, atsMetaIn, metaIn]);
  const reconcile = useMemo(() => reconcileMetaToAts(metaIn, atsMetaIn), [metaIn, atsMetaIn]);
  const unmatchedForms = useMemo(() => unmatchedHealthcareForms(metaIn, atsMetaIn), [metaIn, atsMetaIn]);
  const compareChart = useMemo(() => sumSeries([...metaIn.map(r => ({ date: r.date, g: 'Meta leads', v: r.leads })), ...atsMetaIn.map(r => ({ date: r.date, g: 'ATS leads (from Meta)', v: 1 }))],
    buckets, Object.keys(COMPARE_COLORS), x => x.date, x => x.g, x => x.v), [metaIn, atsMetaIn, buckets]);
  const lastMetaDay = useMemo(() => metaAll.reduce((m, r) => (r.date > m ? r.date : m), ''), [metaAll]);

  const mailRange = useMemo(() => ({ from: range.from, to: range.to }), [range]);
  const mailKpis = useMemo(() => (mail ? computeEmailKpis({ messages: mail, leads: mailLeads, range: mailRange }) : null), [mail, mailLeads, mailRange]);
  const mailPrevKpis = useMemo(() => (mail ? computeEmailKpis({ messages: mail, leads: mailLeads, range: prev }) : null), [mail, mailLeads, prev]);
  const mailDays = useMemo(() => (mail ? computeDailyBatches({ messages: mail, leads: mailLeads, range: mailRange }) : []), [mail, mailLeads, mailRange]);
  const mailToday = useMemo(() => (mail ? computeEmailKpis({ messages: mail, leads: mailLeads, range: { from: today, to: today } }) : null), [mail, mailLeads, today]);
  const mailChart = useMemo(() => sumSeries(mailDays.flatMap(d => [{ date: d.summary_date, g: 'First emails', v: d.fresh_sent }, { date: d.summary_date, g: 'Follow-ups', v: d.total_followups }]),
    buckets, Object.keys(MAIL_COLORS), x => x.date, x => x.g, x => x.v), [mailDays, buckets]);

  const atsSeries = useMemo(() => bucketedSeries(atsIn, buckets, r => r.group, GROUPS), [atsIn, buckets]);
  const periodLabel = range.from === range.to ? fullDay(range.from) : `${fullDay(range.from)} – ${fullDay(range.to)}`;
  const cmp = compare;
  const period = `${range.from}_to_${range.to}`;

  const atsHeader = ['Date', 'Source', 'Position', 'Region', 'Status', 'Lead relevancy', 'Qualified lead', 'Sales qualified lead', 'Latest comment', 'Found us via', 'From a Meta ad', 'Campaign'];
  // One file with every number of the period: ATS, Meta (summary, per campaign, per ad per day), cost per ATS lead, email, the ATS lead list.
  const downloadAll = () => downloadSections(`analytics-everything-${period}`, [
    { title: `Period: ${periodLabel}`, header: ['Measure', 'Value'], rows: [['ATS leads', atsSum.total], ['Healthcare (Marketing Leads)', atsSum.healthcare], ['Migration Leads', atsSum.migration], ['Qualified lead marked', atsSum.qualified],
      ['Sales qualified lead marked', atsSum.salesQualified], ['Interested / call arranged', atsSum.interested], ['Screenings booked', atsSum.screenings], ['Ad spend (₹)', Math.round(metaTotals.spend)], ['Meta leads', metaTotals.leads],
      ['ATS leads from Meta', atsMetaIn.length], ['First emails sent', mailKpis?.freshSent ?? 0], ['Email replies', mailKpis?.totalResponses ?? 0]] },
    { title: 'Meta leads vs ATS leads from Meta, by campaign', header: ['Campaign', 'Spend', 'Meta chats', 'Meta form leads', 'Meta leads', 'ATS from WhatsApp ad', 'ATS from form', 'ATS leads (from Meta)', 'Cost per Meta lead', 'Cost per ATS lead'],
      rows: [...compareRows, compareTotal].map(r => [r.key, Math.round(r.spend), r.chats, r.formLeads, r.leads, r.atsWhatsapp, r.atsForm, r.ats, r.cpl === null ? '' : Math.round(r.cpl), r.costPerAts === null ? '' : Math.round(r.costPerAts)]) },
    { title: 'Why Meta leads and ATS leads differ', header: ['Reason', 'Count', 'What it means'], rows: [...reconcile.lines, { label: 'Difference', count: reconcile.gap, reason: 'Meta leads minus ATS leads from Meta' }].map(l => [l.label, l.count, l.reason]) },
    { title: 'Cost per ATS lead, by side', header: ['Side', 'Ad spend', 'ATS leads (from Meta)', 'Cost per ATS lead'], rows: cost.map(c => [c.side, Math.round(c.spend), c.leads, c.cost === null ? '' : Math.round(c.cost)]) },
    { title: 'Meta ads, each ad each day', header: ['Day', 'Side', 'Campaign', 'Ad set', 'Ad', 'Spend', 'Impressions', 'Reach', 'Clicks', 'Chats', 'Form leads', 'Leads'],
      rows: metaIn.map(r => [r.date, r.side, r.campaign, r.adset, r.ad, r.spend, r.impressions, r.reach, r.clicks, r.chats, r.formLeads, r.leads]) },
    { title: 'Email marketing', header: ['Measure', 'Value'], rows: mailKpis ? [['Emails sent', mailKpis.totalSent], ['First emails', mailKpis.freshSent], ['Follow-ups', mailKpis.totalFollowups], ['Delivered', mailKpis.totalDelivered], ['Bounced', mailKpis.totalBounced],
      ['Automatic replies', mailKpis.totalAutoReply], ['People who replied', mailKpis.totalResponses], ['Hot', mailKpis.totalHot], ['Warm', mailKpis.totalWarm], ['Cold', mailKpis.totalCold]] : [] },
    { title: 'ATS leads of the period', header: atsHeader, rows: atsIn.map(r => [r.date, r.reference, r.position, r.region, r.stage, r.relevancy, r.ql, r.sql, r.comment, r.source, r.fromMeta ? 'Yes' : 'No', r.campaign]) }
  ]);
  const exportMetaRows = () => downloadCsv(`meta-ads-each-ad-each-day-${period}`, ['Day', 'Side', 'Campaign', 'Ad set', 'Ad', 'Spend', 'Impressions', 'Reach', 'Clicks', 'Chats', 'Form leads', 'Leads'],
    metaIn.map(r => [r.date, r.side, r.campaign, r.adset, r.ad, r.spend, r.impressions, r.reach, r.clicks, r.chats, r.formLeads, r.leads]));

  return (
    <div className="la-root" style={{ flex: 1, minWidth: 0 }}>
      <style>{STYLE}{EXTRA_STYLE}</style>
      <div className="la-head">
        <div>
          <h2>Analytics</h2>
          <p>ATS leads, Meta ads and email marketing for one period, all in IST. {loadedAt ? `Updated ${loadedAt.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="la-btn" onClick={downloadAll} disabled={!ats}><Download size={14} aria-hidden="true" />Download everything</button>
          <button type="button" className="la-btn" onClick={refresh} disabled={loading}><RefreshCw size={14} aria-hidden="true" style={loading ? { animation: 'spin 1s linear infinite' } : undefined} />{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
      </div>

      <div className="la-bar" role="group" aria-label="Period">
        {PRESETS.map(p => <button type="button" key={p.id} className="la-chip" aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}>{p.label}</button>)}
        {preset === 'date' && <label className="la-field">Date <input type="date" value={custom.from || today} max={today} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} /></label>}
        {preset === 'custom' && (
          <>
            <label className="la-field">From <input type="date" value={custom.from} max={today} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} /></label>
            <label className="la-field">To <input type="date" value={custom.to} max={today} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} /></label>
          </>
        )}
        <label className="la-field"><input type="checkbox" checked={compare} onChange={e => setCompare(e.target.checked)} /> Compare with previous period</label>
        <button type="button" className="la-btn" aria-expanded={showFilters} onClick={() => setShowFilters(s => !s)}><Filter size={14} aria-hidden="true" />ATS filters{filterCount > 0 ? ` (${filterCount})` : ''}</button>
        {filterCount > 0 && <button type="button" className="la-btn" onClick={() => setSelected({})}><X size={14} aria-hidden="true" />Clear filters</button>}
      </div>

      {showFilters && (
        <div className="aa-filters" role="group" aria-label="ATS filters">
          {ATS_FILTERS.map(f => (
            <MultiSelect key={f.key} label={f.label} options={options[f.key]} selected={selected[f.key]} onChange={(v) => setSelected(s => ({ ...s, [f.key]: v }))} />
          ))}
          <p className="la-note" style={{ width: '100%', margin: '2px 0 0' }}>These filters work like the column filters in the ATS sheet. They apply to the ATS numbers here (including cost per ATS lead); Meta and email have their own filters in their sections.</p>
        </div>
      )}
      <p className="la-note" style={{ margin: '0 0 10px' }}>Showing <b>{periodLabel}</b>{filterCount > 0 ? ` · ${filterCount} ATS ${filterCount === 1 ? 'filter' : 'filters'} on` : ''}.</p>

      <div className="aa-sections" role="tablist" aria-label="Analytics sections">
        {SECTIONS.map(([id, label]) => <button type="button" role="tab" key={id} className="la-chip" aria-selected={section === id} aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>)}
      </div>

      {section === 'overview' && (
        <>
          <ErrorNote message={errors.ats} what="The ATS leads" onRetry={refresh} /><ErrorNote message={errors.meta} what="The Meta ad numbers" onRetry={refresh} /><ErrorNote message={errors.mail} what="The email numbers" onRetry={refresh} />
          <SectionDownload name={`overview-${period}`} rows={[['Period', periodLabel], ['ATS leads', atsSum.total], ['Ad spend (₹)', Math.round(metaTotals.spend)], ['Meta leads', metaTotals.leads], ['ATS leads from Meta', atsMetaIn.length],
            ...cost.map(c => [`${c.side}: cost per ATS lead (₹)`, c.cost === null ? '' : Math.round(c.cost)]), ['First emails sent', mailKpis?.freshSent ?? 0], ['Email replies', mailKpis?.totalResponses ?? 0]]} />
          <div className="la-grid">
            <Tile label="ATS leads" value={atsSum.total}>{cmp && <Change cur={atsSum.total} prev={atsPrevSum.total} />}</Tile>
            <Tile label="Ad spend" value={Math.round(metaTotals.spend)}><span className="la-note">{rupees(metaTotals.spend)}</span>{cmp && <div><Change cur={metaTotals.spend} prev={metaPrevTotals.spend} money /></div>}</Tile>
            <Tile label="Meta leads" value={metaTotals.leads}><span className="la-note">Cost per lead {rupees(metaTotals.cpl)}</span></Tile>
            <Tile label="ATS leads from Meta" value={atsMetaIn.length}><span className="la-note">Only leads that came from a Meta ad</span>{cmp && <div><Change cur={atsMetaIn.length} prev={atsMetaPrev.length} /></div>}</Tile>
            {cost.map(c => <Tile key={c.side} label={`${c.side}: cost per ATS lead`} value={c.cost === null ? 0 : Math.round(c.cost)}><span className="la-note">{c.cost === null ? 'No spend or no leads' : `${rupees(c.spend)} for ${nf.format(c.leads)} ATS leads from Meta`}</span></Tile>)}
            <Tile label="First emails sent" value={mailKpis?.freshSent ?? 0}>{cmp && mailKpis && <Change cur={mailKpis.freshSent} prev={mailPrevKpis.freshSent} />}</Tile>
            <Tile label="Email replies" value={mailKpis?.totalResponses ?? 0}><span className="la-note">Hot {mailKpis?.totalHot ?? 0} · Warm {mailKpis?.totalWarm ?? 0} · Cold {mailKpis?.totalCold ?? 0}</span></Tile>
          </div>
          <div className="la-grid wide">
            <section className="la-card"><h3>Recruitment</h3><p className="la-sub">Healthcare ads: spent and leads by position · {periodLabel}</p>
              {!meta && !errors.meta ? <p className="la-note" role="status">Loading the ad numbers…</p> : <><MetricTable rows={recruitmentRows} columns={recruitmentColumns} name={`recruitment-by-position-${period}`} />
                <div className="aa-sub">Chats (the same Meta chats counted above)</div>
                <MetricTable rows={[
                  { key: 'New chats we received', n: newChats, note: 'A phone whose WhatsApp chat with us started in this period' },
                  { key: 'Chats that were not new', n: repeatChats, note: 'Meta chats minus the new chats: people who had already messaged us' }
                ]} columns={[{ label: 'Chats', left: true, cell: r => r.key }, { label: 'Count', cell: r => (r.n === null ? '…' : nf.format(r.n)) }, { label: 'What it means', left: true, cell: r => r.note }]} name={`healthcare-chats-${period}`} /></>}</section>
            <section className="la-card"><h3>Migration</h3><p className="la-sub">Migration ads: spent and leads by visa · {periodLabel}</p>
              {!meta && !errors.meta ? <p className="la-note" role="status">Loading the ad numbers…</p> : <MetricTable rows={migrationRows} columns={positionColumns('Position')} name={`migration-by-visa-${period}`} />}</section>
          </div>
          <div className="la-grid wide">
            <section className="la-card"><h3>ATS leads</h3><p className="la-sub">By source, per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</p>
              <ul className="la-legend">{GROUPS.map(g => <li key={g}><span className="la-sw" style={{ background: GROUP_COLORS[g] }} />{g} <b>{nf.format(atsIn.filter(r => r.group === g).length)}</b></li>)}</ul>
              <StackedBars series={atsSeries} groups={GROUPS} colors={GROUP_COLORS} height={220} name={`ats-leads-by-source-${period}`} /></section>
            <section className="la-card"><h3>Ad spend (₹)</h3><p className="la-sub">By side, per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</p>
              <ul className="la-legend">{SIDES.map(s => <li key={s} ><span className="la-sw" style={{ background: SIDE_COLORS[s] }} />{s} <b>{rupees(bySide.find(b => b.key === s)?.spend ?? 0)}</b></li>)}</ul>
              <StackedBars series={metaChart} groups={SIDES} colors={SIDE_COLORS} height={220} name={`ad-spend-by-side-${period}`} /></section>
          </div>
        </>
      )}

      {section === 'ats' && (
        <>
          <ErrorNote message={errors.ats} what="The ATS leads" onRetry={refresh} />
          {!ats && !errors.ats && <div className="la-card"><p className="la-note" role="status">Loading the ATS…</p></div>}
          {ats && (
            <>
              <SectionDownload name={`ats-summary-${period}`} rows={[['Period', periodLabel], ['Leads in this period', atsSum.total], ['Healthcare (Marketing Leads)', atsSum.healthcare], ['Migration Leads', atsSum.migration], ['Qualified lead marked', atsSum.qualified],
                ['Sales qualified lead marked', atsSum.salesQualified], ['Interested / call arranged', atsSum.interested], ['Screenings booked', atsSum.screenings]]} />
              <div className="la-grid">
                <Tile label="Leads in this period" value={atsSum.total}>{cmp && <Change cur={atsSum.total} prev={atsPrevSum.total} />}</Tile>
                <Tile label="Healthcare (Marketing Leads)" value={atsSum.healthcare}>{cmp && <Change cur={atsSum.healthcare} prev={atsPrevSum.healthcare} />}</Tile>
                <Tile label="Migration Leads" value={atsSum.migration}>{cmp && <Change cur={atsSum.migration} prev={atsPrevSum.migration} />}</Tile>
                <Tile label="Qualified lead marked" value={atsSum.qualified}><span className="la-note">{pct(atsSum.qualified, atsSum.total)} of leads</span></Tile>
                <Tile label="Sales qualified lead marked" value={atsSum.salesQualified}><span className="la-note">{pct(atsSum.salesQualified, atsSum.total)} of leads</span></Tile>
                <Tile label="Interested / call arranged" value={atsSum.interested}><span className="la-note">From Latest Comments</span></Tile>
                <Tile label="Screenings booked" value={atsSum.screenings}><span className="la-note">{pct(atsSum.screenings, atsSum.total)} of leads</span></Tile>
              </div>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Leads per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</h3><p className="la-sub">{periodLabel} · {nf.format(atsSum.total)} leads</p>
                <ul className="la-legend">{GROUPS.map(g => <li key={g}><span className="la-sw" style={{ background: GROUP_COLORS[g] }} />{g} <b>{nf.format(atsIn.filter(r => r.group === g).length)}</b></li>)}</ul>
                <StackedBars series={atsSeries} groups={GROUPS} colors={GROUP_COLORS} name={`ats-leads-per-${buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}-${period}`} />
              </section>
              <div className="la-grid wide">
                <section className="la-card"><h3>By source</h3><p className="la-sub">References column</p><BarList items={countBy(atsIn, r => r.reference)} total={atsSum.total} name={`ats-by-source-${period}`} /></section>
                <section className="la-card"><h3>By position</h3><p className="la-sub">Top 12</p><BarList items={topWithOther(countBy(atsIn, r => r.position), 12)} total={atsSum.total} name={`ats-by-position-${period}`} /></section>
                <section className="la-card"><h3>By region</h3><p className="la-sub">Region column</p><BarList items={topWithOther(countBy(atsIn, r => r.region), 12)} total={atsSum.total} name={`ats-by-region-${period}`} /></section>
                <section className="la-card"><h3>Status</h3><p className="la-sub">Pipeline stage</p><BarList items={countBy(atsIn, r => r.stage)} total={atsSum.total} name={`ats-status-${period}`} /></section>
                <section className="la-card"><h3>Lead relevancy</h3><p className="la-sub">Lead Relevancy column</p><BarList items={countBy(atsIn, r => r.relevancy)} total={atsSum.total} name={`ats-lead-relevancy-${period}`} /></section>
                <section className="la-card"><h3>Qualified / sales qualified</h3><p className="la-sub">Both columns, every value</p><BarList items={[...countBy(atsIn, r => `Qualified: ${r.ql}`), ...countBy(atsIn, r => `Sales qualified: ${r.sql}`)]} total={atsSum.total} name={`ats-qualified-${period}`} /></section>
                <section className="la-card"><h3>Latest comments</h3><p className="la-sub">Grouped by what the comment says</p>
                  <BarList items={COMMENT_GROUPS.map(key => ({ key, count: atsIn.filter(r => r.comment === key).length })).filter(x => x.count > 0).sort((a, b) => b.count - a.count)} total={atsSum.total} name={`ats-latest-comments-${period}`} /></section>
                <section className="la-card"><h3>Where they found us</h3><p className="la-sub">"Lead Source" in the comments</p><BarList items={countBy(atsIn, r => r.source)} total={atsSum.total} name={`ats-found-us-via-${period}`} /></section>
              </div>
            </>
          )}
        </>
      )}

      {section === 'meta' && (
        <>
          <ErrorNote message={errors.meta} what="The Meta ad numbers" onRetry={refresh} />
          <div className="aa-filters" role="group" aria-label="Meta filters">
            <MultiSelect label="Side" options={SIDES.map(value => ({ value, count: metaInRange(metaAll, range).filter(r => r.side === value).length }))} selected={metaSide} onChange={setMetaSide} />
            <MultiSelect label="Campaign" options={campaignOptions} selected={metaCampaign} onChange={setMetaCampaign} />
            {(metaSide.length > 0 || metaCampaign.length > 0) && <button type="button" className="la-btn" onClick={() => { setMetaSide([]); setMetaCampaign([]); }}><X size={14} aria-hidden="true" />Clear</button>}
            <span className="la-note" style={{ alignSelf: 'center' }}>{lastMetaDay ? `Ad data loaded up to ${fullDay(lastMetaDay)}; refreshed every 2 minutes.` : 'No ad data loaded yet.'}</span>
          </div>
          {!meta && !errors.meta && <div className="la-card"><p className="la-note" role="status">Loading the ad numbers…</p></div>}
          {meta && (
            <>
              <div className="la-dlrow" style={{ marginTop: 0, marginBottom: 8, gap: 8 }}>
                <DownloadButton name={`meta-summary-${period}`} header={['Measure', 'Value']} label="Download these numbers" rows={[['Period', periodLabel], ['Ad spend (₹)', Math.round(metaTotals.spend * 100) / 100], ['Meta leads', metaTotals.leads], ['ATS leads from Meta', atsMetaIn.length],
                  ['Cost per Meta lead (₹)', metaTotals.cpl === null ? '' : Math.round(metaTotals.cpl * 100) / 100], ['Cost per ATS lead (₹)', compareTotal.costPerAts === null ? '' : Math.round(compareTotal.costPerAts * 100) / 100],
                  ['Impressions', metaTotals.impressions], ['Reach (sum of ads)', metaTotals.reach], ['Clicks', metaTotals.clicks]]} />
                <button type="button" className="la-btn la-dl" onClick={exportMetaRows}><Download size={13} aria-hidden="true" />Download every ad, every day</button>
              </div>
              <div className="la-grid">
                <Tile label="Ad spend" value={Math.round(metaTotals.spend)}><span className="la-note">{rupees2(metaTotals.spend)}</span>{cmp && <div><Change cur={metaTotals.spend} prev={metaPrevTotals.spend} money /></div>}</Tile>
                <Tile label="Leads" value={metaTotals.leads}><span className="la-note">Chats for healthcare ads, form leads for the rest</span>{cmp && <div><Change cur={metaTotals.leads} prev={metaPrevTotals.leads} /></div>}</Tile>
                <Tile label="ATS leads from Meta" value={atsMetaIn.length}><span className="la-note">{metaTotals.leads > 0 ? `${pct(atsMetaIn.length, metaTotals.leads)} of the Meta leads above` : 'Leads in the ATS that came from a Meta ad'}</span>{cmp && <div><Change cur={atsMetaIn.length} prev={atsMetaPrev.length} /></div>}</Tile>
                <Tile label="Cost per ATS lead" value={compareTotal.costPerAts === null ? 0 : Math.round(compareTotal.costPerAts)}><span className="la-note">{compareTotal.costPerAts === null ? 'No spend or no ATS leads' : `${rupees(metaTotals.spend)} for ${nf.format(atsMetaIn.length)} ATS leads`}</span></Tile>
                <Tile label="Cost per lead" value={metaTotals.cpl === null ? 0 : Math.round(metaTotals.cpl)}><span className="la-note">{metaTotals.cpl === null ? 'No leads yet' : rupees2(metaTotals.cpl)}</span></Tile>
                <Tile label="Impressions" value={metaTotals.impressions}><span className="la-note">Reach (sum of ads) {nf.format(metaTotals.reach)}</span></Tile>
                <Tile label="Clicks" value={metaTotals.clicks}><span className="la-note">CTR {metaTotals.ctr === null ? '–' : `${metaTotals.ctr.toFixed(2)}%`} · CPC {rupees2(metaTotals.cpc)}</span></Tile>
              </div>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Ad spend (₹) per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</h3><p className="la-sub">{periodLabel}</p>
                <ul className="la-legend">{SIDES.map(s => <li key={s}><span className="la-sw" style={{ background: SIDE_COLORS[s] }} />{s} <b>{rupees(bySide.find(b => b.key === s)?.spend ?? 0)}</b></li>)}</ul>
                <StackedBars series={metaChart} groups={SIDES} colors={SIDE_COLORS} name={`ad-spend-by-side-${period}`} />
              </section>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Meta leads and ATS leads from Meta, per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</h3>
                <p className="la-sub">Leads the ads report next to the leads that reached the ATS from a Meta ad. Leads from the website, organic chats, LinkedIn and the sales team are not counted here.</p>
                <ul className="la-legend">{Object.keys(COMPARE_COLORS).map(g => <li key={g}><span className="la-sw" style={{ background: COMPARE_COLORS[g] }} />{g} <b>{nf.format(g === 'Meta leads' ? metaTotals.leads : atsMetaIn.length)}</b></li>)}</ul>
                <StackedBars series={compareChart} groups={Object.keys(COMPARE_COLORS)} colors={COMPARE_COLORS} name={`meta-leads-vs-ats-leads-${period}`} />
              </section>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Why Meta leads and ATS leads differ</h3>
                <p className="la-sub">Meta leads {nf.format(metaTotals.leads)} − ATS leads from Meta {nf.format(atsMetaIn.length)} = {nf.format(reconcile.gap)}. Every line below is a reason, and the counts add up to that difference.</p>
                <MetricTable rows={[...reconcile.lines, { key: 'total', label: 'Difference', count: reconcile.gap, reason: 'Meta leads minus ATS leads from Meta' }]} columns={[
                  { label: 'Reason', left: true, cell: r => r.label }, { label: 'Count', cell: r => (r.count > 0 ? '+' : '') + nf.format(r.count) }, { label: 'What it means', left: true, cell: r => r.reason }]} name={`why-meta-and-ats-differ-${period}`} />
                {unmatchedForms.missing > 0 && <p className="la-note" role="note">Not in the difference above: Meta also reports {nf.format(unmatchedForms.reported)} form leads on healthcare campaigns; {nf.format(unmatchedForms.have)} are in our forms and the ATS, so {nf.format(unmatchedForms.missing)} have no form record in our database. Meta may be counting chat conversions as form leads there.</p>}
              </section>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Meta leads vs ATS leads, by campaign</h3>
                <p className="la-sub">Meta chats are every WhatsApp chat the ads started, counting repeat taps and people who never write. Our side counts a person once, when they first reach us. An ATS lead is a Meta lead when its comments show a Meta ad or form, its phone is in the raw data with an ad headline, or its phone is in the Meta form leads; it is placed on the Meta campaign that paid for it. ATS filters and the Meta filters above apply.</p>
                <MetricTable rows={[...compareRows, ...(compareRows.length ? [compareTotal] : [])]} columns={[
                  { label: 'Campaign', left: true, cell: r => r.key }, { label: 'Spend', cell: r => rupees(r.spend) },
                  { label: 'Meta chats', cell: r => nf.format(r.chats) }, { label: 'Meta form leads', cell: r => nf.format(r.formLeads) }, { label: 'Meta leads', cell: r => nf.format(r.leads) },
                  { label: 'ATS: from WhatsApp ad', cell: r => nf.format(r.atsWhatsapp) }, { label: 'ATS: from form', cell: r => nf.format(r.atsForm) }, { label: 'ATS leads (from Meta)', cell: r => nf.format(r.ats) },
                  { label: 'ATS as % of Meta leads', cell: r => pct(r.ats, r.leads) }, { label: 'Cost per Meta lead', cell: r => rupees(r.cpl) }, { label: 'Cost per ATS lead', cell: r => rupees(r.costPerAts) }]} name={`meta-vs-ats-by-campaign-${period}`} />
              </section>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Cost per ATS lead, by side</h3><p className="la-sub">Ad spend of the side divided by its ATS leads from Meta in the same period</p>
                <MetricTable rows={cost.map(c => ({ ...c, key: c.side }))} columns={[
                  { label: 'Side', left: true, cell: r => r.key }, { label: 'Ad spend', cell: r => rupees(r.spend) }, { label: 'ATS leads (from Meta)', cell: r => nf.format(r.leads) }, { label: 'Cost per ATS lead', cell: r => rupees(r.cost) }]} name={`cost-per-ats-lead-by-side-${period}`} />
              </section>
              <div className="la-grid wide" style={{ gridTemplateColumns: '1fr' }}>
                <section className="la-card"><h3>By campaign</h3><p className="la-sub">Where the money went</p><MetricTable rows={byCampaign} columns={metaColumns('Campaign', metaTotals.spend)} name={`meta-by-campaign-${period}`} /></section>
                <section className="la-card"><h3>Migration by visa</h3><p className="la-sub">Where the migration money went</p><MetricTable rows={migrationByVisa} columns={metaColumns('Visa', migrationTotals.spend)} name={`meta-migration-by-visa-${period}`} /></section>
                <section className="la-card"><h3>By side</h3><p className="la-sub">Healthcare, migration and boosted posts</p><MetricTable rows={bySide} columns={metaColumns('Side', metaTotals.spend)} name={`meta-by-side-${period}`} />
                  <div className="aa-sub">Healthcare by role</div><MetricTable rows={byRole} columns={metaColumns('Role', metaTotals.spend)} name={`meta-healthcare-by-role-${period}`} /></section>
              </div>
            </>
          )}
        </>
      )}

      {section === 'email' && (
        <>
          <ErrorNote message={errors.mail} what="The email numbers" onRetry={refresh} />
          {!mail && !errors.mail && <div className="la-card"><p className="la-note" role="status">Loading the email log…</p></div>}
          {mail && mailKpis && (
            <>
              <SectionDownload name={`email-summary-${period}`} rows={[['Period', periodLabel], ['Emails sent', mailKpis.totalSent], ['First emails', mailKpis.freshSent], ['Follow-ups', mailKpis.totalFollowups], ['Delivered', mailKpis.totalDelivered],
                ['Bounced', mailKpis.totalBounced], ['Automatic replies', mailKpis.totalAutoReply], ['People who replied', mailKpis.totalResponses], ['Hot', mailKpis.totalHot], ['Warm', mailKpis.totalWarm], ['Cold', mailKpis.totalCold]]} />
              <div className="la-grid">
                <Tile label="Emails sent" value={mailKpis.totalSent}>{cmp && <Change cur={mailKpis.totalSent} prev={mailPrevKpis.totalSent} />}</Tile>
                <Tile label="First emails" value={mailKpis.freshSent}><span className="la-note">Today {mailToday.freshSent} of 100 allowed</span></Tile>
                <Tile label="Follow-ups" value={mailKpis.totalFollowups}><span className="la-note">1: {mailKpis.followup1Sent} · 2: {mailKpis.followup2Sent} · 3: {mailKpis.followup3Sent} · 4: {mailKpis.followup4Sent}</span></Tile>
                <Tile label="Delivered" value={mailKpis.totalDelivered}><span className="la-note">{mailKpis.deliveryRate}% of sent</span></Tile>
                <Tile label="Bounced" value={mailKpis.totalBounced}><span className="la-note">{mailKpis.bounceRate}% of sent</span></Tile>
                <Tile label="Automatic replies" value={mailKpis.totalAutoReply}><span className="la-note">Out-of-office and similar</span></Tile>
                <Tile label="People who replied" value={mailKpis.totalResponses}><span className="la-note">{mailKpis.responseRate}% of sent</span>{cmp && <div><Change cur={mailKpis.totalResponses} prev={mailPrevKpis.totalResponses} /></div>}</Tile>
                <Tile label="Hot · Warm · Cold" value={mailKpis.totalHot + mailKpis.totalWarm + mailKpis.totalCold}><span className="la-note">Hot {mailKpis.totalHot} · Warm {mailKpis.totalWarm} · Cold {mailKpis.totalCold}</span></Tile>
              </div>
              <section className="la-card" style={{ marginBottom: 12 }}>
                <h3>Emails sent per {buckets[0]?.from === buckets[0]?.to ? 'day' : 'week'}</h3><p className="la-sub">{periodLabel}</p>
                <ul className="la-legend">{Object.keys(MAIL_COLORS).map(g => <li key={g}><span className="la-sw" style={{ background: MAIL_COLORS[g] }} />{g}</li>)}</ul>
                <StackedBars series={mailChart} groups={Object.keys(MAIL_COLORS)} colors={MAIL_COLORS} name={`emails-sent-${period}`} />
              </section>
              <section className="la-card">
                <h3>Day by day</h3><p className="la-sub">Newest first</p>
                <MetricTable rows={mailDays.map(d => ({ ...d, key: d.summary_date }))} columns={[
                  { label: 'Date', left: true, cell: r => fullDay(r.key) }, { label: 'First', cell: r => r.fresh_sent }, { label: 'Follow-up 1', cell: r => r.fu1_sent }, { label: 'Follow-up 2', cell: r => r.fu2_sent },
                  { label: 'Follow-up 3', cell: r => r.fu3_sent }, { label: 'Follow-up 4', cell: r => r.fu4_sent }, { label: 'Total', cell: r => r.total_sent }, { label: 'Bounced', cell: r => r.bounced },
                  { label: 'Auto replies', cell: r => r.automated_reply }, { label: 'Replies', cell: r => r.replies }, { label: 'Hot', cell: r => r.hot }, { label: 'Warm', cell: r => r.warm }, { label: 'Cold', cell: r => r.cold }]} name={`emails-day-by-day-${period}`} />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
