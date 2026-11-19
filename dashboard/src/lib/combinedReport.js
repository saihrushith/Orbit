import { buildMetaReport, buildMigrationReport } from './metaReport.js';
import { toMetaRecords } from './atsInsights.js';

// The "Combined" tab: the Marketing and Migration reports side by side for one date range, every Meta campaign, and the website traffic.
// Same layout shape as the other two reports (tiles, blocks, no ATS row lists), so the page and the Excel file draw it the same way.
const ratio = (a, b) => (b > 0 ? a / b : null);
const money = (v) => ({ money: v });
const SIDE_NAME = { Healthcare: 'Marketing' };

export function buildCombinedReport(args) {
  const { insights, from, to } = args;
  const mk = buildMetaReport(args);
  const mg = buildMigrationReport(args);
  const spendOf = (r) => r.spend.whatsapp + r.spend.form;
  const atsOf = (r) => r.cost.reduce((t, c) => t + c.ats, 0);
  const col = (m) => ({ mk: m(mk), mg: m(mg), all: m(mk) + m(mg) });
  const spend = col(spendOf);
  const metaLeads = col(r => r.top.metaLeads);
  const wa = col(r => r.top.whatsappLeads);
  const fm = col(r => r.top.formLeads);
  const ats = col(atsOf);
  const organic = col(r => r.top.organic);
  const social = col(r => r.top.social || 0);   // Social Selling leads belong to the Migration report
  const total = col(r => r.top.total);
  const imp = col(r => r.spend.impressions);
  const reach = col(r => r.spend.reach);
  const clicks = col(r => r.spend.clicks);
  const three = (label, v) => [label, v.mk, v.mg, v.all];
  const threeMoney = (label, v) => [label, money(v.mk), money(v.mg), money(v.all)];
  const perLead = (a, b) => ({ mk: ratio(a.mk, b.mk), mg: ratio(a.mg, b.mg), all: ratio(a.all, b.all) });

  // Every campaign Meta ran in the period, both teams, biggest spend first.
  const groups = new Map();
  for (const r of toMetaRecords(insights).filter(x => x.date >= from && x.date <= to)) {
    const key = `${r.side}|${r.campaign}`;
    if (!groups.has(key)) groups.set(key, { campaign: r.campaign, side: SIDE_NAME[r.side] || r.side, spend: 0, leads: 0, impressions: 0, clicks: 0 });
    const g = groups.get(key);
    g.spend += r.spend; g.leads += r.leads; g.impressions += r.impressions; g.clicks += r.clicks;
  }
  const campaigns = [...groups.values()].sort((a, b) => b.spend - a.spend || a.campaign.localeCompare(b.campaign));
  const campaignRows = campaigns.map(c => [c.campaign, c.side, money(c.spend), c.leads, money(ratio(c.spend, c.leads)), c.impressions, c.clicks]);
  const sum = campaigns.reduce((t, c) => ({ spend: t.spend + c.spend, leads: t.leads + c.leads, impressions: t.impressions + c.impressions, clicks: t.clicks + c.clicks }), { spend: 0, leads: 0, impressions: 0, clicks: 0 });

  // Website: Google Analytics visits next to the Migration leads of the same days.
  const g = mg.channels?.total;
  const visits = g?.sessions || 0;
  const websiteBlocks = visits > 0 ? [
    { title: 'Website traffic and leads (Google Analytics)', head: ['Measure', 'Value'], rows: [
      ['Visits', visits], ['Engaged visits', g.engagedSessions], ['Key events', g.keyEvents],
      ['Migration leads added in this period', mg.comments.added], ['Website leads (organic)', mg.top.organic],
      ['Migration leads per 100 visits', Math.round((mg.comments.added / visits) * 1000) / 10]],
      note: 'Visits are Google Analytics sessions on the website. Migration leads are ATS rows with the Reference "Migration Leads".' },
    ...mg.layout.blocks.filter(b => b.title.startsWith('Website traffic by channel'))
  ] : [];

  const layout = {
    title: 'Orbit AU | Combined Performance',
    fileName: `Orbit_Combined_Performance_${from}_to_${to}.xlsx`,
    tiles: [
      { label: 'Meta Leads', value: metaLeads.all, sub: `Marketing ${metaLeads.mk} · Migration ${metaLeads.mg}`, color: 'blue' },
      { label: 'Organic Leads', value: organic.all, sub: `Marketing ${organic.mk} · Migration (website) ${organic.mg}`, color: 'green' },
      { label: 'Total Leads', value: total.all, sub: 'Meta Leads + Organic Leads + Social Selling Leads, both teams', color: 'orange' }
    ],
    blocks: [
      { title: 'Marketing and Migration side by side', head: ['Metric', 'Marketing', 'Migration', 'Combined'], rows: [
        threeMoney('Meta ad spend (₹)', spend), three('Meta leads', metaLeads), three('Whatsapp leads', wa), three('Form leads', fm),
        threeMoney('Cost per Meta lead (₹)', perLead(spend, metaLeads)), three('ATS leads from Meta', ats), threeMoney('Cost per ATS lead (₹)', perLead(spend, ats)),
        three('Organic leads', organic), three('Social selling leads', social), three('Total leads', total), three('Impressions', imp), three('Reach (sum of ads)', reach), three('Clicks', clicks)],
        note: 'Marketing = the healthcare campaigns (AHC AD SETS, AHPRA Registered Radiographer, Candidates AL). Migration = every migration ad. Any other Meta campaign appears only in the campaign table.' },
      { title: 'Meta ads by campaign', head: ['Campaign', 'Team', 'Ad spend (₹)', 'Leads', 'Cost per lead (₹)', 'Impressions', 'Clicks'], rows: campaignRows,
        total: ['Total', '', money(sum.spend), sum.leads, money(ratio(sum.spend, sum.leads)), sum.impressions, sum.clicks],
        note: 'Leads are chats started for chat ads and form leads for form ads, as Meta reports them.' },
      ...websiteBlocks
    ],
    lists: [],
    listNote: '',
    notes: [
      'This is the Marketing performance and Migration performance reports added together; open those tabs for the ATS rows behind the numbers.',
      'All days are India time (IST).',
      ...mg.layout.notes.filter(n => n.startsWith('Website traffic'))
    ]
  };
  return { from, to, top: { metaLeads: metaLeads.all, organic: organic.all, total: total.all }, rowHeader: [], marketing: mk, migration: mg, layout };
}
