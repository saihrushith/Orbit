// Browser client for /api/ats (the ATS sheet). Every call carries the signed-in user's token.
import { getAccessToken } from './dbClient.js';
import { scopeRows } from './atsScope.js';

export class AtsError extends Error {
  constructor(message, { conflict = false, status = 0 } = {}) {
    super(message);
    this.conflict = conflict;
    this.status = status;
  }
}

async function callAts(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });

  let res;
  try {
    res = await fetch('/api/ats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive: body.action === 'update' // a cell saved while the tab is closing still goes through (keepalive bodies are limited to 64 KB, so not for pasted rows)
    });
  } catch (netErr) {
    throw new AtsError(`Could not reach the server. (${netErr.message})`);
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) {
    throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { conflict: Boolean(payload.conflict), status: res.status });
  }
  return payload;
}

// The sheets this person can open (Reports are never listed): [{ table_name, label, row_count, sheet_checked_at }].
export const listSheets = outreach => callAts({ action: 'tables', outreach });
// Website traffic from Google Analytics for the Migration dashboard: { totals, daily, sourceMedium, campaigns, landingPages, countries }.
// The automatic first-contact emails to Migration leads: status, queue and what was sent in the picked days; switch on/off; queue the failed ones again.
export const autoMailStats = (from, to) => callMail({ action: 'autoStats', from, to });
export const autoMailToday = () => callMail({ action: 'autoToday' });
export const autoMailOn = (on) => callMail({ action: 'autoOn', on });
export const autoMailRetry = () => callMail({ action: 'autoRetry' });
export const autoMailContacts = (status, q, limit) => callMail({ action: 'autoContacts', status, q, limit });
export const autoMailTemplates = () => callMail({ action: 'autoTemplates' });
export const autoMailSaveTemplates = (templates) => callMail({ action: 'autoSaveTemplates', templates });
export const autoMailSettings = (settings) => callMail({ action: 'autoSettings', ...settings });
export const webinarOverview = (key) => callMail({ action: 'webinar', key }); // registrations, numbers, send log and the emails (key = the email the numbers are about)
export const webinarSave = (config) => callMail({ action: 'webinarSave', config });
export const webinarTest = (to, key) => callMail({ action: 'webinarTest', to, key });
export const webinarNew = (from) => callMail({ action: 'webinarNew', from }); // a reminder copied from an email
export const webinarRemove = (key) => callMail({ action: 'webinarRemove', key }); // an email nobody was sent
export const webinarMail = (id) => callMail({ action: 'webinarMail', id }); // one sent email, exactly as it went out
export const webinarSend = (key) => callMail({ action: 'webinarSend', key }); // queue this email for every In Australia = Yes registration that has not had it
export const webinarPause = (paused) => callMail({ action: 'webinarPause', paused });
export const webinarRetry = () => callMail({ action: 'webinarRetry' });
export const getWebsiteTraffic = (from, to) => callAts({ action: 'analytics', from, to });
// The same by channel (Session primary channel group): { totals, channels: [{ name, sessions, engagedSessions, engagementRate, userEngagementDuration, eventsPerSession, eventCount, keyEvents, sessionKeyEventRate }] }.
export const getWebsiteChannels = (from, to) => callAts({ action: 'analytics', kind: 'channels', from, to });
// Phone-number copy tracking (api/phone-copy.js). logPhoneCopy: anyone; getCopyStatus: admins only.
async function callCopy(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/phone-copy', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body), keepalive: body.action === 'log' });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status });
  return payload;
}
export const logPhoneCopy = (table, id, phone) => callCopy({ action: 'log', table, id, phone });
export const getCopyStatus = (table) => callCopy({ action: 'status', table });
// Admins only: who updated this lead last ({ activity: { by, what, at } | null }).
export const getLeadActivity = (table, id) => callCopy({ action: 'row', table, id });
// Sales analytics (admins only): one IST day of events, and the daily counts.
async function callSales(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/sales-board', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status });
  return payload;
}
export const getSalesDay = (day, to = day, scope) => callSales({ action: 'day', day, to, scope });
export const getSalesDaily = (days = 30, scope) => callSales({ action: 'daily', days, scope });
// Content studio (admins only): the social post and blog sheets. `expect*` make a save fail when the row changed since it was loaded.
export const contentList = (which) => callSales({ action: 'content', op: 'list', which });
export const contentUpdate = (which, item, changes) => callSales({ action: 'content', op: 'update', which, row: item.row, expectTitle: item.Title, expectStatus: item.Status ?? '', changes });
export const contentCreate = (which, values) => callSales({ action: 'content', op: 'create', which, values });
export const contentImage = (fileId) => callSales({ action: 'content', op: 'image', fileId });
export const contentApprove = (row, postAt) => callSales({ action: 'content', op: 'approve', row, postAt });
export const contentReject = (row) => callSales({ action: 'content', op: 'reject', row });
export const contentIdeas = (kind) => callSales({ action: 'content', op: 'ideas', kind });
export const contentFromTitles = (titles, kinds, notes) => callSales({ action: 'content', op: 'fromTitles', titles, kinds, notes });
export const contentCaption = (title, content) => callSales({ action: 'content', op: 'caption', title, content });
// LinkedIn messages (admins only): what to send, and when to remind the person who sends it.
export const linkedin = (op, input = {}) => callSales({ ...input, action: 'linkedin', op });
// Sales tasks (api/tasks.js): Vivek, Deeksha and Harry work their leads; admins see everyone's and the numbers.
async function callTasks(body, signal) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status, conflict: res.status === 409 });
  return payload;
}
export const getMarketingLeads = signal => callTasks({ action: 'marketingList' }, signal);
export const getMarketingLead = (view, { rowId, ...params }, signal) =>
  callTasks({ action: view === 'profile' ? 'marketingProfile' : 'marketingHistory', leadId: rowId, ...params }, signal);
export const saveMarketingReview = (leadId, values) => callTasks({ action: 'marketingReview', leadId, ...values });
export const updateMarketingLeadStatus = (leadId, status, previous) => callTasks({ action: 'marketingStatus', leadId, status, previous });
export const searchTaskContacts = (person, nurses, query) => callTasks({ action: 'contactSearch', person, nurses, query });
export const loadTasks = (person, nurses) => callTasks({ action: 'load', person, nurses }); // nurses: also send the Nurses list rows
export const openTask = (leadId) => callTasks({ action: 'open', leadId });
export const saveTask = (leadId, kind, text, date, current) => callTasks({ action: 'save', leadId, kind, text, date, current });
export const assignTask = (leadId, to) => callTasks({ action: 'assign', leadId, to });
export const getCustomers = () => callTasks({ action: 'customers' }); // { rows, leadsByPerson, people, today }: the leads converted into customers
export const reopenTask = (leadId) => callTasks({ action: 'reopen', leadId }); // a closed lead (Positive, dead, closed, finished) becomes an open task again, due today
export const getLeaves = () => callTasks({ action: 'leaves', op: 'list' }); // { leaves: [{ id, person, from, to, by }] }
export const addLeave = (person, from, to) => callTasks({ action: 'leaves', op: 'add', person, from, to });
export const removeLeave = (id) => callTasks({ action: 'leaves', op: 'remove', id });
export const assignManyTasks = (leadIds, to, tab) => callTasks({ action: 'assignMany', leadIds, to, tab }); // many leads to one person (someone is on leave): { moved, skipped }
export const moreTasks = (person) => callTasks({ action: 'more', person }); // another batch of older leads once today's are done
export const setHoliday = (op, day, name) => callTasks({ action: 'holiday', op, day, name });
export const setTaskSettings = (settings) => callTasks({ action: 'settings', ...settings }); // { dripPerDay?, nursesVisible? }
export const getTasksSummary = (from, to, person) => callTasks({ action: 'summary', from, to, person }); // person: one person's numbers (an admin picks; everyone else gets their own)
export const getPersonLeads = (from, to, person) => callTasks({ action: 'personLeads', from, to, person }); // the new leads that came in the period, with first and latest comment
export const getLeadComments = (leadId) => callTasks({ action: 'leadComments', leadId }); // every comment saved on a lead (admin)
export const numberTask = (leadId, step) => callTasks({ action: 'number', leadId, step }); // step: 'preview' returns the phone number, 'copy' tracks the copy; both are tracked
export const getTracking = (from, to, person) => callTasks({ action: 'tracking', from, to, person }); // admin: one row per visit to a lead
export const getLeadRows = (person) => callTasks({ action: 'rows', person }); // the person's own leads with every ATS column (admins also get the tracking times)
export const editLeadCell = (leadId, column, value, expected) => callTasks({ action: 'edit', leadId, column, value, expected }); // written through the ATS service
export const getEmailInfo = (leadId) => callTasks({ action: 'emailInfo', leadId }); // the address, the template that fits and whether one was already sent
export const sendLeadEmail = (leadId) => callTasks({ action: 'emailSend', leadId }); // one click: sends the first-contact email of that lead
export const getSentEmails = (from, to, person) => callTasks({ action: 'emails', from, to, person });
export const getEmailSettings = () => callTasks({ action: 'emailSettings', op: 'get' }); // admin
export const saveEmailSettings = (settings) => callTasks({ action: 'emailSettings', op: 'save', ...settings }); // admin: { smtp?: { host, port, user, fromName, password? }, templates? }
// Email automation of one mailbox (api/mail.js): Deeksha and admins.
async function callMail(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/mail', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status });
  return payload;
}
export const mailOverview = () => callMail({ action: 'overview' });
export const mailContacts = (status, q, limit = 1000) => callMail({ action: 'contacts', status, q, limit });
export const mailAddContacts = (text) => callMail({ action: 'addContacts', text });
export const mailSetContact = (id, changes) => callMail({ action: 'setContact', id, ...changes });
export const mailTemplates = () => callMail({ action: 'templates' });
export const mailSaveTemplate = (step, subject, body, active) => callMail({ action: 'saveTemplate', step, subject, body, active });
export const mailInbox = (limit) => callMail({ action: 'inbox', limit });
export const mailSettings = (settings) => callMail({ action: 'settings', ...settings });
// Call tracking (admins only, api/track.js): devices of the salesperson phones / browsers, and the events they sent.
async function callTrack(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status });
  return payload;
}
export const registerTrackDevice = (name, kind) => callTrack({ action: 'register', name, kind });
export const listTrackDevices = () => callTrack({ action: 'devices' });
export const revokeTrackDevice = (id) => callTrack({ action: 'revoke', id });
export const getTrackReport = (from, to) => callTrack({ action: 'report', from, to });
// Every other call works on one sheet; table defaults to 'ats' on the server.
// scope ('marketing' | 'migration') narrows the ATS rows to one dashboard; without it every row comes back.
export async function loadAts(table, scope) {
  const payload = await callAts({ action: 'load', table });
  return scope && (table ?? 'ats') === 'ats' ? { ...payload, rows: scopeRows(payload.rows, scope) } : payload;
}
// { version, sheet_checked_at, server_time }: version changes whenever the data does.
export const getAtsVersion = (table) => callAts({ action: 'version', table });
export const updateAtsCell = (table, id, column, value, expected) => callAts({ action: 'update', table, id, column, value, expected });
// Adds rows to the bottom of the sheet, in batches so a large paste stays within request limits.
// Resolves to { added, merged, firstRow, lastRow }. merged = rows that matched an existing record and filled it in
// instead of adding a duplicate (two-way synced sheets). firstRow/lastRow are the Google Sheet rows used, known only
// for sheets written directly (synced sheets get their rows from the sync a minute later), else null.
// On failure the error says how many rows were already added.
export const APPEND_BATCH = 500;
export async function appendAtsRows(table, rows, onProgress) {
  let added = 0;
  let merged = 0;
  let firstRow = null;
  let lastRow = null;
  for (let i = 0; i < rows.length; i += APPEND_BATCH) {
    try {
      const res = await callAts({ action: 'append', table, rows: rows.slice(i, i + APPEND_BATCH) });
      added += res.added;
      merged += res.merged || 0;
      firstRow ??= res.firstRow ?? null;
      lastRow = res.lastRow ?? lastRow;
      onProgress?.(added + merged, rows.length);
    } catch (err) {
      const done = added + merged;
      if (done > 0) err.message = `${done} of ${rows.length} rows were saved${firstRow ? ` (sheet rows ${firstRow}–${lastRow})` : ''}, then: ${err.message}`;
      throw err;
    }
  }
  return { added, merged, firstRow, lastRow };
}
// Saves a lead's fields into the ATS table (the Google Sheet is only its backup). Same rule the old sheet webhook used:
// the newest ATS row with this phone gets every non-empty field that differs; with no such row a new one is added.
// The phone and the entry date of an existing row are never rewritten.
const ATS_TODAY = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date());
export async function pushLeadToAts(phone, rowData) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) throw new AtsError('This lead has no phone number, so it cannot be matched in the ATS.');
  const { columns, rows } = await loadAts('ats');
  const [pk, ...cols] = columns;
  const suffix = digits.length >= 8 ? digits.slice(-8) : digits;
  let row = null;
  for (let i = rows.length - 1; i >= 0 && !row; i--) {
    const cell = String(rows[i].PhoneNumber ?? '').replace(/\D/g, '');
    if (cell && (cell === digits || cell.slice(-8) === suffix || digits.endsWith(cell))) row = rows[i];
  }
  const known = new Map(cols.map(c => [c.trim().toLowerCase(), c]));
  const values = {};
  for (const [key, value] of Object.entries(rowData || {})) {
    const col = known.get(key.trim().toLowerCase());
    if (col && value !== undefined && value !== null && value !== '') values[col] = String(value);
  }
  if (!row) {
    if (known.has('date')) values[known.get('date')] = ATS_TODAY();
    await appendAtsRows('ats', [values]);
    return { action: 'added', changed: Object.keys(values).length };
  }
  let changed = 0;
  for (const [col, value] of Object.entries(values)) {
    if (['date', 'phonenumber'].includes(col.trim().toLowerCase())) continue;
    const current = String(row[col] ?? '');
    if (current === value) continue;
    await updateAtsCell('ats', row[pk], col, value, current);
    changed++;
  }
  return { action: 'updated', changed };
}
// Deletes whole rows (two-way synced sheets). The Google Sheet drops them on its next sync, leaving no empty rows.
// Batched; resolves to the number deleted. On failure the error says how many rows were already deleted.
export const DELETE_BATCH = 500;
export async function deleteAtsRows(table, ids, onProgress) {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += DELETE_BATCH) {
    try {
      const res = await callAts({ action: 'delete', table, ids: ids.slice(i, i + DELETE_BATCH) });
      deleted += res.deleted;
      onProgress?.(deleted, ids.length);
    } catch (err) {
      if (deleted > 0) err.message = `${deleted} of ${ids.length} rows were deleted, then: ${err.message}`;
      throw err;
    }
  }
  return deleted;
}
export const saveAtsView = (table, view) => callAts({ action: 'saveView', table, view });

// Saved filters (api/saved-filters.js): each person's own named filters per screen.
async function callFilters(body) {
  const token = await getAccessToken();
  if (!token) throw new AtsError('Your session has expired. Please sign in again.', { status: 401 });
  const res = await fetch('/api/saved-filters', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.success) throw new AtsError(payload.error || `Request failed (HTTP ${res.status}).`, { status: res.status });
  return payload;
}
export const listSavedFilters = async (scope) => (await callFilters({ action: 'list', scope })).filters;
export const saveSavedFilter = (scope, name, value) => callFilters({ action: 'save', scope, name, value });
export const removeSavedFilter = (scope, name) => callFilters({ action: 'remove', scope, name });

export const databaseRequest = (op, options = {}) => callAts({ ...options, action: 'database', op });
