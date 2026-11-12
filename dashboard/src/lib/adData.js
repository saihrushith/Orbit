import { getDb } from './dbClient';
import { adCampaignOf } from './atsInsights';
import { addDays, todayInIst } from './leadAnalytics';
import { SHEET_FEEDS } from './sheetLeads';
import { TAB_FEEDS, tabRowsOf } from './tabLeads';

// What the Analytics tab and the Marketing performance report read from Orbit DB: Meta's daily ad numbers, and the phones of leads that
// came from a Meta ad (WhatsApp ad-click contacts, Meta form leads, chats that opened with the ad's ready-made message).
const PAGE = 1000;
const istDay = (ms) => new Date(ms + 19800000).toISOString().slice(0, 10);
const META_DAYS = 400;

export async function fetchMeta() {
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
      const { data, error } = await db.from('messages').select('sender_phone,created_at').eq('sender_type', 'candidate').ilike('body', pattern).order('id', { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data) {
        const d = String(r.sender_phone || '').replace(/\D/g, '');
        const t = Date.parse(r.created_at);
        if (!d || Number.isNaN(t)) continue;
        const day = istDay(t);
        const k = d.slice(-9);
        if (!map[k] || day < map[k]) map[k] = day;   // the day the person first opened with the ad message
      }
      if (data.length < PAGE) break;
    }
  }));
  return map;
}
async function readFormDays() {
  const db = getDb();
  const map = {};
  for (let from = 0; from < 40 * PAGE; from += PAGE) {
    const { data, error } = await db.from('meta_leads').select('phone_number,created_time').order('id', { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of data) {
      const d = String(r.phone_number || '').replace(/\D/g, '');
      const t = Date.parse(r.created_time);
      if (d && !Number.isNaN(t)) map[d.slice(-9)] = new Date(t + 19800000).toISOString().slice(0, 10);
    }
    if (data.length < PAGE) break;
  }
  return map;
}
export async function fetchAdContacts() {
  if (!getDb()) return { raw: {}, forms: {}, formDays: {}, templates: {} };
  const [raw, forms, templates, formDays] = await Promise.all([readPhoneMap('raw_data', 'Phone', 'Campaign'), readPhoneMap('meta_leads', 'phone_number', 'campaign_name', 'is_organic').catch(() => ({})), readTemplatePhones().catch(() => ({})), readFormDays().catch(() => ({}))]);
  return { raw, forms, formDays, templates };
}

// Every Meta lead row in the lead sheets: { phone9, day (IST), kind, campaign, table }.
export async function fetchSheetLeads() {
  const db = getDb();
  if (!db) return [];
  const rows = [];
  await Promise.all(SHEET_FEEDS.map(async (f) => {
    const cols = [f.phone, f.day, f.campaignColumn, f.organic].filter(Boolean).join(',');
    for (let from = 0; from < 40 * PAGE; from += PAGE) {
      const { data, error } = await db.from(f.table).select(cols).order('id', { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of data) {
        const digits = String(r[f.phone] || '').replace(/\D/g, '');
        const t = Date.parse(r[f.day]);
        const named = f.campaignColumn ? String(r[f.campaignColumn] || '').trim() : f.campaign;
        if (digits.length < 8 || Number.isNaN(t) || (f.needsCampaign && !named) || /^true$/i.test(String(r[f.organic] || ''))) continue;
        const okName = named && !/permission|facebook\.com\/business/i.test(named);
        rows.push({ phone9: digits.slice(-9), day: istDay(t), kind: f.kind, campaign: okName ? (f.campaignColumn ? adCampaignOf(named) : named) : '', table: f.table });
      }
      if (data.length < PAGE) break;
    }
  }));
  return rows;
}

// Every row of the lead tabs, reduced to day / side / kind / campaign (see tabLeads.js). A tab that cannot be read is reported in `failed`.
export async function fetchTabLeads() {
  const db = getDb();
  if (!db) return { rows: [], failed: [] };
  const rows = [];
  const failed = [];
  await Promise.all(TAB_FEEDS.map(async (f) => {
    const cols = ['id', f.day, f.campaign, f.source, f.organic, f.line].filter(Boolean).join(',');
    const part = [];
    try {
      for (let from = 0; from < 40 * PAGE; from += PAGE) {
        const { data, error } = await db.from(f.table).select(cols).order('id', { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw error;
        part.push(...data);
        if (data.length < PAGE) break;
      }
      rows.push(...tabRowsOf(f, part));
    } catch { failed.push(f.label); }
  }));
  return { rows, failed };
}
