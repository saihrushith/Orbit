import { describe, expect, it } from 'vitest';
import {
  applyAtsFilters, campaignOfLead, commentGroupOf, compareMetaToAts, costPerAtsLead, filterOptions, groupMeta, healthcareRole, isMetaLead, adCampaignOf, reconcileMetaToAts, unmatchedHealthcareForms, recruitmentRoleOfPosition, sideOfCampaign, summarizeAts, toAtsRecords, toMetaRecords, totalsOf
} from './atsInsights.js';

const ats = (over) => ({ Date: '29/10/2026', References: 'Marketing Leads', Position: 'Occupational Therapist', Region: 'VIC', Status: 'Sourced', ...over });

describe('Latest Comments groups', () => {
  it('matches the groups the Meta reports use', () => {
    expect(commentGroupOf('')).toBe('No comment');
    expect(commentGroupOf('Repeated lead')).toBe('Repeated lead');
    expect(commentGroupOf('wants work visa')).toBe('Wants work visa / PR (not relevant)');
    expect(commentGroupOf('Not interested')).toBe('Not interested');
    expect(commentGroupOf('Interested, call arranged')).toBe('Interested - call arranged / to arrange');
    expect(commentGroupOf('dead lead not responded')).toBe('Dead lead - not responded');
    expect(commentGroupOf('not responding')).toBe('Not responding');
    expect(commentGroupOf('texted him')).toBe('Waiting for reply');
    expect(commentGroupOf('asdf')).toBe('Other');
  });
});

describe('ATS records and filters', () => {
  const records = toAtsRecords([
    ats({}),
    ats({ Position: 'Toyota Technician' }),
    ats({ References: 'Migration Leads', Position: 'Visitor Visa', 'Qualified Lead': 'Yes' }),
    ats({ Region: '', 'Sales Qualified Lead': 'SQL' })
  ]);
  it('sorts leads into healthcare / migration / other', () => {
    expect(records.map(r => r.side)).toEqual(['Healthcare', 'Other', 'Migration', 'Healthcare']);
  });
  it('filters by several values and treats an empty list as everything', () => {
    expect(applyAtsFilters(records, {})).toHaveLength(4);
    expect(applyAtsFilters(records, { reference: ['Migration Leads'] })).toHaveLength(1);
    expect(applyAtsFilters(records, { region: ['VIC', '(Blanks)'] })).toHaveLength(4);
    expect(applyAtsFilters(records, { region: ['VIC'], ql: ['Yes'] })).toHaveLength(1);
  });
  it('offers options counted without the filter itself', () => {
    const rest = applyAtsFilters(records, { region: ['VIC'] }, 'region');
    expect(filterOptions(rest, 'region')[0]).toEqual({ value: 'VIC', count: 3 });
  });
  it('counts qualified and sales qualified leads', () => {
    expect(summarizeAts(records)).toMatchObject({ total: 4, healthcare: 2, migration: 1, qualified: 1, salesQualified: 1 });
  });
});

describe('Meta records', () => {
  const rows = [
    { day: '2026-10-28', campaign_name: 'AHPRA Registered Radiographer', adset_name: 'New Leads ad set', ad_name: 'x', spend: '100.5', impressions: 1000, reach: 800, clicks: 40, chats: 10, form_leads: 0 },
    { day: '2026-10-28', campaign_name: '417 Visa - Forms', adset_name: 's', ad_name: 'a', spend: '200', impressions: 500, reach: 400, clicks: 20, chats: 2, form_leads: 5 },
    { day: '2026-10-28', campaign_name: 'Boost Post 485', adset_name: 's', ad_name: 'a', spend: '50', impressions: 10, reach: 10, clicks: 1, chats: 0, form_leads: 0 }
  ];
  const meta = toMetaRecords(rows);
  it('classifies campaigns and roles', () => {
    expect(meta.map(r => r.side)).toEqual(['Healthcare', 'Migration', 'Boost / other']);
    expect(sideOfCampaign('AHC - AD Sets')).toBe('Healthcare');
    expect(healthcareRole({ campaign_name: 'AHC - AD Sets', adset_name: 'Speech Pathologist' })).toBe('Speech Pathologist');
    expect(healthcareRole({ campaign_name: 'AHC - AD Sets', adset_name: 'OT' })).toBe('OT');
    expect(meta[1].campaign).toBe('Working Holiday Visa (417)');
  });
  it('matches an ATS Position to a recruitment position exactly, like the ATS shows it', () => {
    expect(recruitmentRoleOfPosition('Sonographer')).toBe('Sonographer');
    expect(recruitmentRoleOfPosition(' Radiographer ')).toBe('Radiographer');
    expect(recruitmentRoleOfPosition('occupational_therapist')).toBe('OT');
    expect(recruitmentRoleOfPosition('Radiosonographer')).toBe('');
    expect(recruitmentRoleOfPosition('Radiographer And Sonographer')).toBe('');
    expect(recruitmentRoleOfPosition('Massage Therapist')).toBe('');
  });
  it('treats the Candidates campaigns as healthcare recruitment', () => {
    expect(sideOfCampaign('Candidates AL')).toBe('Healthcare');
    expect(sideOfCampaign('AUS - Visitor Visa')).toBe('Migration');
  });
  it('counts healthcare leads as chats and migration leads as form leads', () => {
    expect(meta.map(r => r.leads)).toEqual([10, 5, 0]);
  });
  it('totals, groups and costs', () => {
    const t = totalsOf(meta);
    expect(t.spend).toBeCloseTo(350.5);
    expect(t.cpl).toBeCloseTo(350.5 / 15);
    expect(groupMeta(meta, r => r.side)[0].key).toBe('Migration');
    const cost = costPerAtsLead(meta, toAtsRecords([ats({}), ats({}), ats({ References: 'Migration Leads', Position: 'Visitor Visa' })]));
    expect(cost.find(c => c.side === 'Healthcare')).toMatchObject({ leads: 2, spend: 100.5 });
    expect(cost.find(c => c.side === 'Healthcare').cost).toBeCloseTo(50.25);
    expect(cost.find(c => c.side === 'Migration').cost).toBeCloseTo(200);
  });
});

describe('Meta leads in the ATS', () => {
  const comments = (extra) => `Lead Source: Meta/WhatsApp Ads\nCampaign: ${extra}\nAI Qualification: Nurture`;
  it('knows a lead that came from a Meta ad or a Meta form', () => {
    expect(isMetaLead(comments('Chat with us'))).toBe(true);
    expect(isMetaLead('Source: Australia Visa 417 (Meta form)\nCountry: IN')).toBe(true);
    expect(isMetaLead('Lead Source: Facebook Lead Ad: New Leads ad')).toBe(true);
    expect(isMetaLead('Lead Source: Organic/Direct\nCampaign: ')).toBe(false);
    expect(isMetaLead('Source: Website contact form')).toBe(false);
    expect(isMetaLead('Source: AU University (contact sheet)')).toBe(false);
    expect(isMetaLead('')).toBe(false);
  });
  it('reads the campaign the way the ad numbers name it', () => {
    expect(campaignOfLead(comments('Chat with us'))).toBe('Chat with us');
    expect(campaignOfLead('Campaign: 417 Visa - LF')).toBe('Working Holiday Visa (417)');
    expect(campaignOfLead("Campaign: You don't have enough permission. Please refer to this help: https://www.facebook.com/business/help/766393076839635")).toBe('');
    expect(campaignOfLead('Campaign: Meta/WhatsApp Ads')).toBe('');
    expect(campaignOfLead('no campaign here')).toBe('');
  });
  it('marks every ATS record', () => {
    const [meta, web] = toAtsRecords([ats({ 'New Comments': comments('Chat with us') }), ats({ 'New Comments': 'Source: Website contact form' })]);
    expect(meta).toMatchObject({ fromMeta: true, campaign: 'Chat with us' });
    expect(web).toMatchObject({ fromMeta: false, campaign: '' });
  });
  it('sets the Meta leads next to the ATS leads of each campaign', () => {
    const metaList = [{ campaign: 'Chat with us', spend: 1000, leads: 20 }, { campaign: 'Chat with us', spend: 500, leads: 10 }, { campaign: 'Skilled Migration Visa', spend: 300, leads: 3 }];
    const rows = compareMetaToAts(metaList, [{ campaign: 'Chat with us' }, { campaign: 'Chat with us' }, { campaign: '' }, { campaign: 'Old campaign' }]);
    expect(rows.find(r => r.key === 'Chat with us')).toMatchObject({ spend: 1500, leads: 30, ats: 2, cpl: 50, costPerAts: 750 });
    expect(rows.find(r => r.key === 'Skilled Migration Visa')).toMatchObject({ ats: 0, costPerAts: null });
    expect(rows.find(r => r.key === 'Campaign not recorded').ats).toBe(1);
    expect(rows.find(r => r.key === 'Old campaign')).toMatchObject({ spend: 0, leads: 0, ats: 1, cpl: null });
    expect(rows[0].key).toBe('Chat with us'); // biggest spend first
  });
});

describe('Meta leads recognised from the raw-data campaign', () => {
  it('counts an ATS lead whose phone is in raw_data with a campaign, with that campaign', () => {
    const rows = [{ PhoneNumber: '+61 400 123 456', References: 'Marketing Leads', Date: '04/11/2026' }, { PhoneNumber: '+61400999999', References: 'Marketing Leads', Date: '04/11/2026' }];
    const [a, b] = toAtsRecords(rows, { raw: { '400123456': 'AHPRA Registered Radiographer' } });
    expect(a.fromMeta).toBe(true);
    expect(a.campaign).toBe('AHPRA Registered Radiographer');
    expect(b.fromMeta).toBe(false);
  });

  it('puts ad headlines and form names on the Meta campaign that paid for them, and tells the channel', () => {
    const rows = [
      { PhoneNumber: '+61400000001', 'New Comments': 'Lead Source: Meta/WhatsApp Ads', References: 'Migration Leads' },
      { PhoneNumber: '+61400000002', 'New Comments': 'Source: RN - EOI (Meta form)', References: 'Migration Leads' },
      { PhoneNumber: '+61400000003', 'New Comments': 'Registered: yes', References: 'Marketing Leads' }
    ];
    const [a, b, c] = toAtsRecords(rows, { raw: { '400000001': '50% OFF on Australia Visitor Visa Professional Fee' }, forms: { '400000003': 'Candidates AL' } });
    expect([a.campaign, a.channel]).toEqual(['Visitor Visa', 'whatsapp']);
    expect([b.campaign, b.channel]).toEqual(['RN - EOI - Forms', 'form']);
    expect([c.campaign, c.channel, c.fromMeta]).toEqual(['Candidates AL', 'form', true]);
    expect(adCampaignOf('Occupational Therapist Jobs in Australia')).toBe('AHC - AD Sets');
    expect(adCampaignOf('Build Your OT Career in Australia')).toBe('Build Your OT Career in Australia');
  });
});

describe('reconcileMetaToAts', () => {
  const meta = toMetaRecords([
    { day: '2026-11-04', campaign_name: 'AHC - AD Sets', chats: 100, form_leads: 30, spend: 10 },
    { day: '2026-11-04', campaign_name: 'AUS - Visitor Visa', chats: 80, form_leads: 0, spend: 10 },
    { day: '2026-11-04', campaign_name: 'RN - EOI - Forms', chats: 5, form_leads: 40, spend: 10 }
  ]);
  const ats = [
    ...Array.from({ length: 40 }, () => ({ campaign: 'AHC - AD Sets', channel: 'whatsapp' })),
    ...Array.from({ length: 50 }, () => ({ campaign: 'Visitor Visa', channel: 'whatsapp' })),
    ...Array.from({ length: 40 }, () => ({ campaign: 'RN - EOI - Forms', channel: 'form' })),
    ...Array.from({ length: 20 }, () => ({ campaign: 'Candidates AL', channel: 'form' })),
    { campaign: 'X', channel: '' }
  ];
  it('lines add up to the difference between Meta leads and ATS leads', () => {
    const r = reconcileMetaToAts(meta, ats);
    expect(r.gap).toBe(220 - 151);
    expect(r.lines.reduce((t, l) => t + l.count, 0)).toBe(r.gap);
    expect(r.lines.find(l => l.key === 'chats').count).toBe(180 - 90);   // 100 + 80 chats, 90 from WhatsApp ads
    expect(r.lines.find(l => l.key === 'healthForms').count).toBe(-20);
  });
  it('reports healthcare form leads Meta has no form record for', () => {
    expect(unmatchedHealthcareForms(meta, ats)).toEqual({ reported: 30, have: 20, missing: 10 });
  });
});

describe('which leads are Meta leads', () => {
  it('a lead with an ad campaign is Meta whatever its Reference or source says', () => {
    const rows = ['Marketing Leads', 'Sales team', 'Organic Leads Migration'].map((References, i) => ({ References, PhoneNumber: `+61400000${i}00`, 'New Comments': 'Lead Source: Organic/Direct' }));
    const raw = Object.fromEntries(rows.map((r, i) => [`400000${i}00`, 'Some ad']));
    expect(toAtsRecords(rows, { raw }).map(r => r.fromMeta)).toEqual([true, true, true]);
  });
  it('without a campaign, only the chosen References with a Meta source count; organic never does', () => {
    const rows = [
      { References: 'Migration Leads', 'New Comments': 'Source: RN - EOI (Meta form)' },
      { References: 'Sales team', 'New Comments': 'Source: RN - EOI (Meta form)' },
      { References: 'Migration Leads', 'New Comments': 'Lead Source: Organic/Direct' }
    ];
    expect(toAtsRecords(rows).map(r => r.fromMeta)).toEqual([true, false, false]);
  });
});

describe('leads that opened with the ad template', () => {
  it('counts a lead saved as Organic/Direct when its first message was the ad template, and says so', () => {
    const rows = [
      { References: 'Marketing Leads', PhoneNumber: '+639111111111', 'New Comments': 'Lead Source: Organic/Direct' },
      { References: 'Sales team', PhoneNumber: '+639222222222', 'New Comments': 'Lead Source: Organic/Direct' }
    ];
    const [a, b] = toAtsRecords(rows, { templates: { 111111111: true, 222222222: true } });
    expect([a.fromMeta, a.channel, a.adTemplateOnly]).toEqual([true, 'whatsapp', true]);
    expect(b.fromMeta).toBe(false);
    const r = reconcileMetaToAts(toMetaRecords([{ day: '2026-11-04', campaign_name: 'AHC - AD Sets', chats: 10, form_leads: 0, spend: 1 }]), [a]);
    expect(r.lines[0].reason).toContain('1 of them recognised only by the ad');
  });
});
