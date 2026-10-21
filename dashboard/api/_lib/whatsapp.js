import { ALLOWED_BUSINESS_PHONE_IDS } from '../../src/lib/branches.js';
import { HttpError } from './server.js';

const GRAPH_VERSION = 'v21.0';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Token: WHATSAPP_ACCESS_TOKEN env var if set, otherwise the value already saved in
// app_settings (Settings → WhatsApp API), so no Vercel configuration is required.
async function resolveAccessToken(db) {
  if (process.env.WHATSAPP_ACCESS_TOKEN) return process.env.WHATSAPP_ACCESS_TOKEN;
  const { data } = await db
    .from('app_settings')
    .select('value')
    .eq('key', 'whatsapp_access_token')
    .maybeSingle();
  return data?.value?.trim() || null;
}

/**
 * Sends a WhatsApp text through the Meta Cloud API and records the outcome in
 * `messages`. The row is stored with status 'failed' when Meta rejects the send,
 * and an HttpError is thrown so the caller can surface it.
 * @param db Supabase client acting as the caller (or the service-role client)
 */
export async function sendWhatsAppText(db, { conversationId, phone, body, businessPhoneNumberId, senderName, senderType = 'human' }) {
  const token = await resolveAccessToken(db);
  if (!token) throw new HttpError(503, 'No WhatsApp access token saved. An admin can add it under Settings → WhatsApp API.');

  const cleanPhone = String(phone || '').replace(/\D/g, '');
  if (cleanPhone.length < 8 || cleanPhone.length > 15) throw new HttpError(400, 'Invalid phone number');

  const text = typeof body === 'string' ? body.trim() : '';
  if (!text) throw new HttpError(400, 'Message body is required');
  if (text.length > 4096) throw new HttpError(400, 'Message is longer than WhatsApp allows (4096 characters)');

  const phoneId = businessPhoneNumberId || ALLOWED_BUSINESS_PHONE_IDS[0];
  if (!ALLOWED_BUSINESS_PHONE_IDS.includes(phoneId)) throw new HttpError(400, 'Unknown WhatsApp business number');

  let metaMessageId = null;
  let failure = null;
  try {
    const metaRes = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: cleanPhone,
        type: 'text',
        text: { body: text }
      })
    });
    const payload = await metaRes.json().catch(() => ({}));
    if (!metaRes.ok) {
      failure = payload?.error?.message || `Meta API returned HTTP ${metaRes.status}`;
    } else {
      metaMessageId = payload?.messages?.[0]?.id || null;
    }
  } catch (err) {
    failure = `Could not reach Meta API: ${err.message}`;
  }

  const supabase = db;
  let dbConvId = UUID_RE.test(conversationId || '') ? conversationId : null;
  if (!dbConvId) {
    const { data } = await supabase.from('conversations').select('id').eq('phone', cleanPhone).maybeSingle();
    dbConvId = data?.id || null;
  }

  const { data: row, error: insertErr } = await supabase
    .from('messages')
    .insert([{
      conversation_id: dbConvId,
      business_phone_number_id: phoneId,
      sender_phone: cleanPhone,
      sender_type: senderType,
      sender_name: senderName || 'Team Agent',
      body: text,
      message_id: metaMessageId,
      status: failure ? 'failed' : 'sent'
    }])
    .select()
    .single();
  if (insertErr) console.error('Failed to record WhatsApp message:', insertErr);

  if (failure) {
    const err = new HttpError(502, `WhatsApp message was not delivered: ${failure}`);
    err.message_row = row || null;
    throw err;
  }
  return row || { conversation_id: dbConvId, body: text, message_id: metaMessageId, status: 'sent', created_at: new Date().toISOString() };
}
