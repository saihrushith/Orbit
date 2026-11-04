import { describe, expect, it } from 'vitest';
import {
  applyAtsFilters, commentGroupOf, costPerAtsLead, filterOptions, groupMeta, healthcareRole, recruitmentRoleOfPosition, sideOfCampaign, summarizeAts, toAtsRecords, toMetaRecords, totalsOf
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
