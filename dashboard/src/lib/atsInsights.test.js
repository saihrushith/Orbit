import { describe, expect, it } from 'vitest';
import {
  applyAtsFilters, spendSinceStart, commentGroupOf, costPerAtsLead, filterOptions, groupMeta, recruitmentRole, sideOfCampaign, summarizeAts, toAtsRecords, toMetaRecords, totalsOf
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
  it('sorts leads into recruitment / migration / other', () => {
    expect(records.map(r => r.side)).toEqual(['Recruitment', 'Recruitment', 'Migration', 'Recruitment']);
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
    expect(summarizeAts(records)).toMatchObject({ total: 4, recruitment: 3, migration: 1, qualified: 1, salesQualified: 1 });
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
    expect(meta.map(r => r.side)).toEqual(['Recruitment', 'Migration', 'Boost posts']);
    expect(sideOfCampaign('AHC - AD Sets')).toBe('Recruitment');
    expect(sideOfCampaign('Scania Whatsapp')).toBe('Recruitment');
    expect(sideOfCampaign('Toyota Technicians')).toBe('Recruitment');
    expect(sideOfCampaign('Candidates AL')).toBe('Recruitment');
    expect(sideOfCampaign('AUS - Visitor Visa')).toBe('Migration');
    expect(recruitmentRole({ campaign_name: 'AHC - AD Sets', adset_name: 'Speech Pathologist' })).toBe('Speech Pathologist');
    expect(recruitmentRole({ campaign_name: 'AHC - AD Sets', adset_name: 'OT' })).toBe('OT');
    expect(meta[1].campaign).toBe('Working Holiday Visa (417)');
  });
  it('counts recruitment leads as chats and migration leads as form leads', () => {
    expect(meta.map(r => r.leads)).toEqual([10, 5, 0]);
  });
  it('totals, groups and costs', () => {
    const t = totalsOf(meta);
    expect(t.spend).toBeCloseTo(350.5);
    expect(t.cpl).toBeCloseTo(350.5 / 15);
    expect(groupMeta(meta, r => r.side)[0].key).toBe('Migration');
    const cost = costPerAtsLead(meta, toAtsRecords([ats({}), ats({}), ats({ References: 'Migration Leads', Position: 'Visitor Visa' })]));
    expect(cost.find(c => c.side === 'Recruitment')).toMatchObject({ leads: 2, spend: 100.5 });
    expect(cost.find(c => c.side === 'Recruitment').cost).toBeCloseTo(50.25);
    expect(cost.find(c => c.side === 'Migration').cost).toBeCloseTo(200);
  });
});

describe('spend since the account started', () => {
  it('splits the total into recruitment, migration and boosted posts', () => {
    const meta = toMetaRecords([
      { day: '2026-08-28', campaign_name: 'Scania Whatsapp', spend: '200', chats: 1 },
      { day: '2026-09-02', campaign_name: 'Candidates AL', spend: '300', form_leads: 2 },
      { day: '2026-09-03', campaign_name: 'AUS - Visitor Visa', spend: '500', form_leads: 5 },
      { day: '2026-10-01', campaign_name: 'Boost Post 485', spend: '100' }
    ]);
    const out = spendSinceStart(meta);
    expect(out.total).toBe(1100);
    expect(out.firstDay).toBe('2026-08-28');
    expect(out.sides.map(x => [x.side, x.spend])).toEqual([['Recruitment', 500], ['Migration', 500], ['Boost posts', 100]]);
    expect(out.sides[0].campaigns.map(c => c.key)).toEqual(['Candidates AL', 'Scania Whatsapp']);
  });
});
