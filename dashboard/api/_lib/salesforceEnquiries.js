import { HttpError } from './errors.js';
import { crmId, DEFAULT_FIELDS, fields, fieldOptions, followupParts, TIMES } from '../../src/lib/salesforceEnquiries.js';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const known = new Map(fields.map(field => [field.name, field]));

export function validateEnquiryRequest(body) {
  switch (body?.op) {
    case 'source':
      return { op: 'source' };
    case 'list':
      if (body.before != null && (!Number.isSafeInteger(body.before) || body.before <= 0)) throw new HttpError(400, 'Invalid page.');
      return { op: 'list', before: body.before ?? null };
    case 'report': {
      if (body.all === true) return { op: 'report', all: true };
      const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T00:00:00Z').toJSON()?.startsWith(value);
      if (!day(body.from) || !day(body.to) || body.to < body.from) throw new HttpError(400, 'Choose a valid date range.');
      return { op: 'report', from: body.from, to: body.to };
    }
    case 'opportunity': {
      const term = typeof body.term === 'string' ? body.term.trim() : '';
      if (term.length < 2 || term.length > 80) throw new HttpError(400, 'Enter between 2 and 80 characters.');
      return { op: 'opportunity', term };
    }
    case 'save': {
      const { id, revision, requestId } = body;
      if (!uuid(requestId) || (id != null && (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(revision) || revision < 1))) throw new HttpError(400, 'Invalid record.');
      const entries = Object.entries(body.values || {});
      if (!entries.length || entries.some(([key]) => !known.has(key))) throw new HttpError(400, 'Unknown enquiry field.');
      const values = { ...(id == null ? DEFAULT_FIELDS : {}) };
      for (const [key, value] of entries) {
        const field = known.get(key);
        if (value == null || value === '') {
          values[key] = null;
          continue;
        }
        if (typeof value !== 'string' || value.length > (field.length || 80)) throw new HttpError(400, 'Invalid ' + field.label + '.');
        if (field.type === 'reference' && !crmId(value)) throw new HttpError(400, 'Select an Opportunity.');
        if (field.type === 'email' && !/^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/.test(value)) throw new HttpError(400, 'Use a single email address in ' + field.label + '.');
        if (field.type === 'url' && !/^https?:\/\//i.test(value)) throw new HttpError(400, field.label + ' must start with http:// or https://.');
        if (field.type === 'datetime' && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(value) || !TIMES.includes(followupParts(value).time))) throw new HttpError(400, 'Choose a valid follow-up date and time.');
        values[key] = field.type === 'textarea' ? value : value.trim();
      }
      for (const field of fields) {
        if (field.required && !values[field.name]) throw new HttpError(400, 'Enter ' + field.label + '.');
        if (values[field.name] && field.options.length && !fieldOptions(field, values).some(option => option.value === values[field.name])) {
          throw new HttpError(400, 'Choose an active value for ' + field.label + '.');
        }
      }
      return { op: 'save', id: id ?? null, revision: revision ?? null, requestId, values };
    }
    default:
      throw new HttpError(400, 'Unknown Salesforce action.');
  }
}

export function handleSalesforceEnquiries(body) {
  return requestGateway(validateEnquiryRequest(body));
}

export async function verifySalesforceLogin(email, password) {
  return (await requestGateway({ op: 'verify_login', email, password })).member;
}

async function requestGateway(request) {
  const key = process.env.ORBIT_ATS_WEBHOOK_KEY?.trim();
  const url = process.env.ORBIT_SALESFORCE_ENQUIRIES_URL?.trim();
  if (!key || !url) throw new HttpError(503, 'Salesforce Data has not been connected on this deployment.');
  let response;
  try {
    response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(request.op === 'save' ? 35_000 : 20_000),
      headers: { 'Content-Type': 'application/json', 'X-Orbit-Key': key },
      body: JSON.stringify(request)
    });
  } catch {
    throw new HttpError(502, 'The enquiry request could not be confirmed. Refresh before retrying.');
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) {
    const code = payload?.status ?? response.status;
    throw new HttpError([400, 404, 409, 503].includes(code) ? code : 502, payload?.error || 'Salesforce Data could not confirm the request.');
  }
  return payload;
}
